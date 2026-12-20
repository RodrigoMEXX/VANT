"""Local VANT-007 QA prototype. Not wired to a server or billing meter."""

import os
import sqlite3
import time
from contextlib import closing

MAX_EGRESS_BYTES = 2_250_000_000


class BudgetDenied(RuntimeError):
    """Do not start sending a response when its reservation is denied."""


def initialize(path, cut_id, limit, expires_at):
    """Provision once, separately from the worker; never call on restart."""
    if (not cut_id or type(limit) is not int or not 0 < limit <= MAX_EGRESS_BYTES
            or type(expires_at) is not int or expires_at <= 0):
        raise ValueError("Invalid QA budget")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(fd)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("""CREATE TABLE budget (
            singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
            cut_id TEXT NOT NULL, cap INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            used INTEGER NOT NULL CHECK (used BETWEEN 0 AND cap)
        )""")
        db.execute("INSERT INTO budget VALUES (1, ?, ?, ?, 0)",
                   (cut_id, limit, expires_at))


def reserve(path, cut_id, response_bytes, *, clock=time.time):
    """Charge before sending; retries and partial writes are never refunded."""
    if type(response_bytes) is not int or not 0 < response_bytes <= MAX_EGRESS_BYTES:
        raise BudgetDenied("Invalid response size")
    try:
        # mode=rw denies missing state rather than silently opening a new ledger.
        with closing(sqlite3.connect(path.absolute().as_uri() + "?mode=rw", uri=True,
                                     timeout=0.5)) as db, db:
            db.execute("PRAGMA synchronous=FULL")
            db.execute("BEGIN IMMEDIATE")
            now = clock()  # after waiting for the writer lock
            row = db.execute("""SELECT cap, expires_at, used FROM budget
                                WHERE singleton=1 AND cut_id=?""", (cut_id,)).fetchone()
            if (row is None or not all(type(x) is int for x in row)
                    or not 0 <= row[2] <= row[0] <= MAX_EGRESS_BYTES
                    or not now < row[1] or response_bytes > row[0] - row[2]):
                raise BudgetDenied("QA budget unavailable, expired or exhausted")
            used = row[2] + response_bytes
            db.execute("UPDATE budget SET used=? WHERE singleton=1", (used,))
        # The transaction committed successfully before exposure to the caller.
        return used
    except sqlite3.Error as exc:
        raise BudgetDenied("QA budget ledger unavailable") from exc
