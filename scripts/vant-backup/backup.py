"""VANT-007 synthetic proof only. Never run against a production volume."""
import argparse
import datetime as dt
import hashlib
import io
import json
import math
import os
from pathlib import Path, PurePosixPath
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile

def digest(file):
    with file.open("rb") as stream:
        result = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
        return result.hexdigest()

def inventory(data):
    if not data.is_dir() or data.is_symlink():
        raise ValueError("expected an offline data directory")
    result = {}
    for f in sorted(data.rglob("*")):
        if f.is_symlink() or (not f.is_file() and not f.is_dir()):
            raise ValueError("snapshot must contain ordinary files and directories")
        if f.is_dir():
            continue
        if f.name.endswith(("-wal", "-shm", "-journal")):
            raise ValueError("SQLite has sidecars; stop writers and make a consistent copy")
        result[f.relative_to(data).as_posix()] = [f.stat().st_size, digest(f)]
    return result

def validate_fixture(data):
    users = json.loads((data / "db.json").read_text())["users"]
    if not users or any(not u.get("email", "").lower().endswith("@example.test") for u in users):
        raise ValueError("only synthetic @example.test fixtures are allowed")
    json.loads((data / "org.json").read_text())
    sql = data / "healthsync.sqlite"
    if sql.exists():
        conn = sqlite3.connect(sql.as_uri() + "?mode=ro&immutable=1", uri=True)
        try:
            if conn.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError("SQLite integrity failed")
        finally:
            conn.close()

def pack(source, output, recipient, cut=None):
    data, output = source.absolute(), output.absolute()
    if output.resolve().is_relative_to(data.resolve()):
        raise ValueError("archive must be outside the source")
    files = inventory(data)
    validate_fixture(data)
    packaged = dt.datetime.now(dt.timezone.utc)
    cut = packaged if cut is None else cut
    if cut.tzinfo is None or cut > packaged:
        raise ValueError("cut must be a valid observed UTC timestamp")
    manifest = json.dumps({"schema":1,"synthetic":True,
      "cut":cut.astimezone(dt.timezone.utc).isoformat(),"packaged_at":packaged.isoformat(),
      "files":files},sort_keys=True).encode()
    with tempfile.TemporaryDirectory(prefix=".vant-pack-",dir=output.parent) as tmp:
        partial = Path(tmp) / "archive.age"
        with subprocess.Popen(["age","-r",recipient,"-o",str(partial)],stdin=subprocess.PIPE) as age:
            with tarfile.open(mode="w|gz",fileobj=age.stdin) as tar:
                info = tarfile.TarInfo("manifest.json")
                info.size = len(manifest)
                tar.addfile(info,io.BytesIO(manifest))
                for name in files:
                    tar.add(data / name,arcname="data/" + name,recursive=False)
            age.stdin.close()
            if age.wait() != 0:
                raise ValueError("encryption failed")
        if inventory(data) != files:
            raise ValueError("source changed while reading")
        os.link(partial,output)  # Prevent replacing a previous archive atomically.

def restore(archive, dest, identity):
    dest = dest.absolute()
    if dest.exists() or dest.is_symlink():
        raise FileExistsError(str(dest))
    with tempfile.TemporaryDirectory(prefix=".vant-verify-",dir=dest.parent) as tmp:
        stage=Path(tmp)/"verified"
        stage.mkdir(mode=0o700)
        bundle=Path(tmp)/"verified.tar.gz"
        # Do not interpret archive members until age has authenticated the entire stream.
        with bundle.open("wb") as out:
            subprocess.run(["age","-d","-i",str(identity),str(archive)],stdout=out,check=True)
        seen=set()
        with tarfile.open(bundle,"r:gz") as tar:
            for member in tar:
                p=PurePosixPath(member.name)
                if not member.isfile() or p.is_absolute() or ".." in p.parts or member.name in seen or member.name!=p.as_posix():
                    raise ValueError("unexpected member")
                if member.name!="manifest.json" and (len(p.parts)<2 or p.parts[0]!="data"):
                    raise ValueError("unexpected archive root")
                seen.add(member.name)
                f=stage.joinpath(*p.parts)
                f.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
                with open(f,"xb",opener=lambda path,flags:os.open(path,flags,0o600)) as target:
                    shutil.copyfileobj(tar.extractfile(member),target)
        m=json.loads((stage/"manifest.json").read_text())
        if m.get("schema")!=1 or m.get("synthetic") is not True or inventory(stage/"data")!=m["files"]:
            raise ValueError("manifest mismatch")
        validate_fixture(stage/"data")
        (stage/"QUARANTINE").write_text("Never expose this snapshot until post-cut state is reconciled.\n")
        dest.mkdir(mode=0o700,exist_ok=False)
        stage.rename(dest)
        return m

def freshness(hours):
    if hours is None or not math.isfinite(hours) or hours < 0 or hours > 24: return "breach"
    return "alert" if hours >= 18 else "ok"

def receipt_status(cut, verified_at, now, local_digest, drive_digest):
    """Check a remote readback before counting it as a successful cut."""
    if cut is None or verified_at is None or not local_digest or local_digest != drive_digest:
        return "breach"
    if any(t.tzinfo is None for t in (cut, verified_at, now)) or not cut <= verified_at <= now:
        return "breach"
    return freshness((now - cut).total_seconds() / 3600)

def retention(rows, now):
    """Dry-run only; rows are (immutable object ID, UTC cut, verified bool)."""
    if len({r[0] for r in rows})!=len(rows):
        raise ValueError("duplicate object IDs")
    good=sorted((r for r in rows if r[2] and r[1]<=now),key=lambda r:r[1],reverse=True)
    cuts=list(dict.fromkeys(r[1] for r in good))
    if len(cuts)<2 or freshness((now-cuts[0]).total_seconds()/3600)=="breach":
        return []
    protected=set(cuts[:2])
    return [oid for oid,cut,_ in good if cut not in protected and now-cut>dt.timedelta(days=7)]

def reopen(postcut_coverage, checks):
    """Simulation of release decision only; this does not expose any service."""
    return postcut_coverage is True and bool(checks) and all(x is True for x in checks.values())

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    p=parser.add_subparsers(dest="op",required=True)
    for action,names in [("pack",["source","output","recipient"]),("restore",["archive","destination","identity"])]:
        command=p.add_parser(action)
        for name in names: command.add_argument(name, type=str if name=="recipient" else Path)
    p.choices["pack"].add_argument("--cut", required=True, type=dt.datetime.fromisoformat)
    a=parser.parse_args()
    if a.op=="pack": pack(a.source,a.output,a.recipient,a.cut)
    else:
        manifest=restore(a.archive,a.destination,a.identity)
        print(json.dumps({"cut":manifest["cut"],"files":len(manifest["files"]),"quarantine":True}))
