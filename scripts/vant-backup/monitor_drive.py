"""Independent QA monitor; invoke on a different scheduler. No scheduler installed."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from operations import NAME, TARGET, NoRedirect, monitor, prune_plan, utcnow

def inventory():
    read_env=os.environ["QA_DRIVE_FOLDER_ID"]
    if not re.fullmatch(r"[A-Za-z0-9_-]{12,160}",read_env):
        raise ValueError("invalid folder")
    def rc(*args):
        return subprocess.check_output(["rclone", *args],timeout=30,stderr=subprocess.DEVNULL)
    conf=json.loads(rc("config","dump")).get("vant007-qa",{})
    if conf.get("type")!="drive" or conf.get("scope")!="drive.readonly" or conf.get("root_folder_id")!=read_env or conf.get("team_drive"):
        raise ValueError("require separate read-only OAuth, pinned to QA folder")
    files=json.loads(rc("lsjson","--files-only","--max-depth","1",TARGET))
    names={}
    for f in files:
        names.setdefault(f["Name"],[]).append(f)
    objects={n:fs[0]["Size"] for n,fs in names.items() if NAME.fullmatch(n) and len(fs)==1}
    receipts=[]
    for n in sorted(objects, reverse=True):
        rows=names.get(n+".json",[])
        if len(rows)!=1 or not 0<rows[0]["Size"]<=1024:
            continue
        try:
            receipt=json.loads(rc("cat","--count","1025",TARGET+n+".json"))
            if receipt.get("name")==n:
                receipts.append(receipt)
        except (ValueError,AttributeError):
            continue
    by_id={n:names[n][0]["ID"] for n in objects if names[n][0].get("ID")}
    return receipts,objects,by_id

def alert(status, state):
    previous=state.read_text().strip() if state.is_file() else ""
    if previous==status:
        return
    if status!="ok" or previous in ("warning","critical","unavailable"):
        url=os.environ["QA_ALERT_WEBHOOK"]
        parsed=urlsplit(url)
        if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:
            raise ValueError("require a dedicated HTTPS alert webhook")
        message={"warning":"VANT QA: último respaldo verificado tiene 18 h o más.",
                 "critical":"VANT QA: 24 h sin respaldo verificado o no existe una copia válida.",
                 "unavailable":"VANT QA: el monitor no puede verificar Google Drive.",
                 "ok":"VANT QA: respaldo verificado nuevamente dentro del objetivo."}[status]
        req=Request(url,data=json.dumps({"text":message}).encode(),headers={"Content-Type":"application/json"})
        with build_opener(NoRedirect).open(req,timeout=10) as response:
            if not 200<=response.status<300:
                raise ValueError("alert not accepted")
    with tempfile.NamedTemporaryFile(mode="w",dir=state.parent,delete=False) as tmp:
        filename=tmp.name
        tmp.write(status+"\n")
    os.replace(filename,state)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=["check","retention-plan"])
    parser.add_argument("--state",type=Path)
    args=parser.parse_args()
    os.umask(0o077)
    if args.mode=="check" and not args.state:
        parser.error("persistent --state is required")
    try:
        receipts,objects,ids=inventory()
        now=utcnow()
        status=monitor(receipts,objects,now)
        if args.mode=="retention-plan":
            print(json.dumps([{"object":name,"drive_id":ids[name]}
                              for name in prune_plan(receipts,objects,now) if name in ids]))
            raise SystemExit(0)
    except Exception:
        if args.mode=="retention-plan":
            raise SystemExit("Drive unavailable; no deletion candidates") from None
        status="unavailable"
    try:
        alert(status,args.state)
    except Exception:
        raise SystemExit("Alert or state write failed; retry from independent scheduler") from None
    print(status)
