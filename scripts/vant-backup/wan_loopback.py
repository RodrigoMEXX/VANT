"""Local-only VANT-007 integration fixture. Never deploy this test harness."""

from contextlib import contextmanager
import hmac
import http.client
from http.server import BaseHTTPRequestHandler, HTTPServer
import math
from pathlib import Path
import secrets
import selectors
import subprocess
import sys
import tempfile
import time

from wan_budget import BudgetDenied, initialize, reserve
from wan_deadline import EXPIRED, run_until

HOST = "127.0.0.1"
CUT = "synthetic-loopback-cut"


def serve(root, token, deadline):
    pieces = {f"/{i}": (root / f"fixture-{i}").read_bytes() for i in range(2)}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            payload = b""
            supplied = self.headers.get("Authorization", "").encode("utf-8")
            if not hmac.compare_digest(supplied, ("Bearer " + token).encode("ascii")):
                status = 404
            elif self.path == "/finish":
                self.server.finished = True
                status = 204
            elif self.path in pieces:
                try:
                    reserve(root / "ledger.db", CUT, len(pieces[self.path]))
                except BudgetDenied:
                    status = 429
                else:
                    status, payload = 200, pieces[self.path]
            else:
                status = 404
            self.send_response(status)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    if time.time() >= deadline:
        return EXPIRED
    with HTTPServer((HOST, 0), Handler) as server:
        server.finished = False
        print(server.server_port, flush=True)
        while not server.finished:
            server.handle_request()
    return 0


class Fixture:
    def __init__(self, first, last, extra, seconds):
        self.pieces = (first, last)
        self.extra = extra
        self.seconds = seconds

    def __enter__(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.deadline = math.ceil(time.time() + self.seconds)
        self.token = secrets.token_hex(24)
        for i, piece in enumerate(self.pieces):
            (self.root / f"fixture-{i}").write_bytes(piece)
        initialize(self.root / "ledger.db", CUT,
                   sum(map(len, self.pieces)) + self.extra, self.deadline)
        return self

    def __exit__(self, *args):
        self.tmp.cleanup()

    @contextmanager
    def worker(self):
        argv = [sys.executable, "-B", __file__, str(self.root), self.token, str(self.deadline)]
        with subprocess.Popen(argv, stdout=subprocess.PIPE, text=True) as self.process:
            port = None
            try:
                with selectors.DefaultSelector() as selector:
                    selector.register(self.process.stdout, selectors.EVENT_READ)
                    if not selector.select(timeout=5):
                        raise TimeoutError("Local fixture did not start")
                    line = self.process.stdout.readline()
                port = int(line) if line else None
                yield port
            finally:
                if port is not None and self.process.poll() is None:
                    try:
                        self.get(port, "finish")
                    except OSError:
                        pass
                # The bounded wrapper remains responsible for killing the worker.
                self.process.wait(timeout=self.seconds + 3)

    def get(self, port, piece, *, take=None, token=None):
        conn = http.client.HTTPConnection(HOST, port, timeout=3)
        try:
            conn.request("GET", f"/{piece}",
                         headers={"Authorization": "Bearer " + (token or self.token)})
            response = conn.getresponse()
            with response:
                return response.status, response.read() if take is None else response.read(take)
        finally:
            conn.close()


if __name__ == "__main__":
    root, token, deadline, *child = sys.argv[1:]
    deadline = int(deadline)
    if child:
        sys.exit(serve(Path(root), token, deadline))
    sys.exit(run_until(deadline, [sys.executable, "-B", __file__, root, token,
                                   str(deadline), "child"]))
