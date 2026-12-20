"""Only for synthetic runs; invoke via an external scheduler (not installed here)."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import uuid
from backup import digest, pack, receipt_status

UTC = dt.timezone.utc

def transfer(archive, target):
    """Write an immutable cloud object, then hash the actual readback."""
    subprocess.run(["rclone","copyto","--immutable","--retries","2","--timeout","45s",
                    str(archive),target],check=True,timeout=180)
    with tempfile.TemporaryDirectory(prefix="vant007-readback-") as tmp:
        copy=Path(tmp)/"readback.age"
        fd=os.open(copy,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"wb") as out:
            subprocess.run(["rclone","cat","--timeout","45s",target],stdout=out,
                           check=True,timeout=180)
        return digest(copy)

def cycle(source, destination, recipient, cut, receipt_dir, uploader=transfer):
    # Only a dedicated, explicitly configured synthetic rclone remote/folder.
    if not re.fullmatch(r"vant007-qa:[A-Za-z0-9_ /.-]+",destination) or any(
        p in ("",".","..") for p in destination.split(":",1)[1].split("/")
    ):
        raise ValueError("explicit dedicated test remote/folder required")
    name="vant007-qa-"+cut.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")+"-"+uuid.uuid4().hex+".tar.gz.age"
    with tempfile.TemporaryDirectory(prefix="vant007-qa-") as scratch:
        a=Path(scratch)/name
        pack(source,a,recipient,cut)
        local=digest(a); remote=uploader(a,destination+"/"+name)
        verified=dt.datetime.now(UTC)
        if not remote or local!=remote:
            raise ValueError("remote readback did not match; no receipt")
        r=receipt_dir/(name+".json")
        fd=os.open(r,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as out:
            json.dump({"object":name,"cut":cut.isoformat(),"verified":verified.isoformat(),
                       "bytes":a.stat().st_size,"local_digest":local,"remote_digest":remote},out)
        return r

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    sp=p.add_subparsers(dest="action",required=True)
    run=sp.add_parser("run"); check=sp.add_parser("check")
    for arg in ("source","receipt_dir"): run.add_argument(arg,type=Path)
    for arg in ("destination","recipient"): run.add_argument(arg)
    run.add_argument("--cut",required=True,type=dt.datetime.fromisoformat)
    check.add_argument("receipt_dir",type=Path)
    a=p.parse_args()
    if a.action=="run":
        print(cycle(a.source,a.destination,a.recipient,a.cut,a.receipt_dir).name)
    else:
        values=[]
        for f in a.receipt_dir.glob("vant007-qa-*.tar.gz.age.json"):
            try:
                r=json.loads(f.read_text())
                cut=dt.datetime.fromisoformat(r["cut"]); verified=dt.datetime.fromisoformat(r["verified"])
                state=receipt_status(cut,verified,dt.datetime.now(UTC),r["local_digest"],r["remote_digest"])
                if state!="breach": values.append((cut,state))
            except (ValueError, TypeError, KeyError, OSError):
                continue
        result=max(values)[1] if values else "breach"
        print(result)
        raise SystemExit({"ok":0,"alert":1,"breach":2}[result])
