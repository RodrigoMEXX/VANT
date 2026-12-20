"""Operator-only retention inventory. Never grant this access to the monitor."""
import json
import os
import re
import subprocess
from operations import NAME, TARGET, prune_plan, utcnow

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

if __name__=="__main__":
    try:
        receipts,objects,ids=inventory()
        print(json.dumps([{"object":name,"drive_id":ids[name]}
                          for name in prune_plan(receipts,objects,utcnow()) if name in ids]))
    except Exception:
        raise SystemExit("Drive unavailable; no deletion candidates") from None
