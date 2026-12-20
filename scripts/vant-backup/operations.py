"""VANT-007: delivery of pre-sealed synthetic exports only, never a live volume."""
import argparse
import datetime as dt
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from urllib.request import Request, build_opener, HTTPRedirectHandler
from uuid import uuid4
from backup import digest, pack, retention

UTC = dt.timezone.utc
HOST = "https://vant-stg-web-vant-002-staging.up.railway.app"
TARGET = "vant007-qa:"
LIMIT = 25_000_000
HEADER = b"age-encryption.org/v1\n"
NAME = re.compile(r"vant007-qa-(\d{8}T\d{6}Z)-[0-9a-f]{32}\.tar\.gz\.age")
HASH = re.compile(r"[0-9a-f]{64}")

def utcnow():
    return dt.datetime.now(UTC)

def export_receipt(blob, cut, now):
    if not cut.tzinfo or not now.tzinfo or cut > now or now-cut >= dt.timedelta(hours=24):
        raise ValueError("invalid cut")
    if blob.is_symlink() or not blob.is_file() or not len(HEADER) < blob.stat().st_size <= LIMIT:
        raise ValueError("expected bounded sealed export")
    with blob.open("rb") as f:
        if f.read(len(HEADER)) != HEADER:
            raise ValueError("expected age format")
    return {"cut":cut.astimezone(UTC).isoformat(),"bytes":blob.stat().st_size,"sha256":digest(blob)}

def handler(blob, receipt, token, expires, clock=utcnow):
    if not re.fullmatch(r"[A-Za-z0-9_-]{24,128}", token) or not expires.tzinfo:
        raise ValueError("configure a dedicated expiring credential")
    auth = ("Bearer " + token).encode("ascii")
    class Export(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass  # platform may log requests, but application never logs headers
        def do_GET(self):
            if (self.path != "/export" or clock() >= expires
                    or not hmac.compare_digest(self.headers.get("Authorization","").encode(),auth)):
                self.send_error(404)
                return
            with blob.open("rb") as stream:
                self.send_response(200)
                for k,v in {"Content-Type":"application/octet-stream","Content-Length":str(receipt["bytes"]),
                            "Cache-Control":"no-store","X-Backup-Sha256":receipt["sha256"],
                            "X-Backup-Cut":receipt["cut"],"X-VANT-Backup-Scope":"synthetic"}.items():
                    self.send_header(k,v)
                self.end_headers()
                shutil.copyfileobj(stream,self.wfile)
    return Export

def validate_location(url, remote):
    if url != HOST + "/api/ops/vant007/export" or remote != TARGET:
        raise ValueError("only approved Staging route and isolated QA remote")
    return url

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def consume(url, token, staging_folder):
    if not re.fullmatch(r"[A-Za-z0-9_-]{12,160}", staging_folder):
        raise ValueError("expected isolated Drive folder ID")
    if not re.fullmatch(r"[A-Za-z0-9_-]{24,128}", token):
        raise ValueError("invalid export credential")
    validate_location(url, TARGET)
    # rclone uses an ephemeral config injected by the caller. Override Drive backend
    # settings rather than trust an unscoped OAuth remote.
    config = json.loads(subprocess.check_output(["rclone","config","dump"], stderr=subprocess.DEVNULL))
    remote = config.get("vant007-qa",{})
    if remote.get("type") != "drive" or remote.get("scope") != "drive.file" or remote.get("root_folder_id") != staging_folder or remote.get("team_drive"):
        raise ValueError("refusing non-QA or broad Drive remote")
    def rc(*args, **kwargs):
        return subprocess.run(["rclone",*args],check=True,timeout=180,stderr=subprocess.DEVNULL,**kwargs)
    with tempfile.TemporaryDirectory(prefix="vant007-ops-") as temp:
        tmp=Path(temp)
        blob=tmp/"package.age"
        req=Request(url,headers={"Authorization":"Bearer "+token})
        with build_opener(NoRedirect).open(req,timeout=30) as response:
            expected=response.headers["X-Backup-Sha256"]
            cut=dt.datetime.fromisoformat(response.headers["X-Backup-Cut"])
            size=int(response.headers["Content-Length"])
            if response.headers.get("X-VANT-Backup-Scope")!="synthetic" or not HASH.fullmatch(expected) or not 0<size<=LIMIT:
                raise ValueError("unexpected export")
            left=size
            with blob.open("xb") as out:
                while left:
                    block=response.read(min(left,1024*1024))
                    if not block:
                        raise ValueError("incomplete export")
                    out.write(block)
                    left-=len(block)
        meta=export_receipt(blob,cut,utcnow())
        if meta["sha256"]!=expected:
            raise ValueError("download hash mismatch")
        name="vant007-qa-"+cut.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")+"-"+uuid4().hex+".tar.gz.age"
        rc("copyto","--immutable","--retries","1",str(blob),TARGET+name,stdout=subprocess.DEVNULL)
        check=tmp/"readback.age"
        rc("copyto","--max-transfer",str(LIMIT),"--cutoff-mode","hard","--retries","1",TARGET+name,str(check),stdout=subprocess.DEVNULL)
        if check.stat().st_size!=size or digest(check)!=expected:
            raise ValueError("readback mismatch; no receipt")
        receipt=tmp/"receipt.json"
        receipt.write_text(json.dumps(dict(meta,name=name,verified=utcnow().isoformat())))
        rc("copyto","--immutable","--retries","1",str(receipt),TARGET+name+".json",stdout=subprocess.DEVNULL)
        return meta["bytes"]

def valid_rows(receipts, objects, now):
    rows = {}
    duplicates = set()
    for r in receipts:
        try:
            name=r["name"]
            match=NAME.fullmatch(name)
            cut=dt.datetime.fromisoformat(r["cut"])
            verified=dt.datetime.fromisoformat(r["verified"])
            size=r["bytes"]
            if (not match or not HASH.fullmatch(r["sha256"]) or type(size) is not int
                    or not 0<size<=LIMIT or objects.get(name)!=size or not cut <= verified <= now
                    or cut.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")!=match[1]):
                continue
            if name in rows:
                duplicates.add(name)
            rows[name]=cut
        except (ValueError, TypeError, KeyError, AttributeError):
            continue
    return {name:cut for name,cut in rows.items() if name not in duplicates}

def monitor(receipts, objects, now):
    rows=valid_rows(receipts,objects,now)
    hours=(now-max(rows.values())).total_seconds()/3600 if rows else 24
    return "critical" if hours>=24 else "warning" if hours>=18 else "ok"

def prune_plan(receipts, objects, now):
    rows=valid_rows(receipts,objects,now)
    if not rows or now-max(rows.values())>=dt.timedelta(hours=18):
        return []
    return retention([(name,cut,True) for name,cut in rows.items()], now)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    s=p.add_subparsers(dest="operation",required=True)
    serve=s.add_parser("serve")
    serve.add_argument("snapshot",type=Path,help="isolated, offline synthetic fixture copy only")
    serve.add_argument("--recipient",required=True,help="public age recipient for QA")
    serve.add_argument("--cut",type=dt.datetime.fromisoformat,required=True)
    serve.add_argument("--expires",type=dt.datetime.fromisoformat,required=True)
    serve.add_argument("--port",type=int,default=8765)
    s.add_parser("run")
    for action in ("status","retention"):
        s.add_parser(action).add_argument("inventory",type=Path)
    args=p.parse_args()
    os.umask(0o077)
    if args.operation=="serve":
        # Seal once, then serve only the immutable ciphertext. The API volume
        # is never a source or mount for this process.
        with tempfile.TemporaryDirectory(prefix="vant007-sealed-") as tmp:
            sealed=Path(tmp)/"copy.age"
            pack(args.snapshot,sealed,args.recipient,args.cut)
            meta=export_receipt(sealed,args.cut,utcnow())
            with ThreadingHTTPServer(("127.0.0.1",args.port),
                                    handler(sealed,meta,os.environ["QA_EXPORT_TOKEN"],args.expires)) as server:
                server.serve_forever()
    elif args.operation=="run":
        try:
            size=consume(os.environ["QA_EXPORT_URL"],os.environ["QA_EXPORT_TOKEN"],os.environ["QA_DRIVE_FOLDER_ID"])
        except Exception:
            raise SystemExit("Synthetic backup failed; no verified receipt was intentionally issued") from None
        print(f"Synthetic readback verified: {size} bytes")
    else:
        data=json.loads(args.inventory.read_text())
        print(json.dumps((monitor if args.operation=="status" else prune_plan)
                         (data["receipts"],data["objects"],utcnow())))

if __name__=="__main__":
    main()
