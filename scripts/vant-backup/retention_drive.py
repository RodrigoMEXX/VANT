"""Explicit QA-only application of retention: trash one revalidated Drive ID."""
import argparse
import json
import os
import re
from urllib.request import Request, build_opener
from monitor_drive import inventory
from operations import NoRedirect, prune_plan, utcnow

def may_trash(metadata, oid, name, folder):
    return (metadata.get("id")==oid and metadata.get("name")==name
            and metadata.get("parents")==[folder] and metadata.get("trashed") is False
            and isinstance(metadata.get("mimeType"),str)
            and not metadata["mimeType"].startswith("application/vnd.google-apps."))

def trash(oid):
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,160}",oid):
        raise ValueError("invalid object ID")
    folder=os.environ["QA_DRIVE_FOLDER_ID"]
    token=os.environ["QA_TRIM_ACCESS_TOKEN"]
    if not token or "\r" in token or "\n" in token:
        raise ValueError("invalid short-lived token")
    receipts,objects,ids=inventory()
    names=[name for name in prune_plan(receipts,objects,utcnow()) if ids.get(name)==oid]
    if len(names)!=1:
        raise ValueError("not a current verified retention candidate")
    opener=build_opener(NoRedirect)
    headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"}
    api="https://www.googleapis.com/drive/v3/files/"+oid
    with opener.open(Request(api+"?fields=id,name,parents,trashed,mimeType",headers=headers),timeout=20) as res:
        meta=json.load(res)
        etag=res.headers.get("ETag")
    if not may_trash(meta,oid,names[0],folder):
        raise ValueError("Drive object does not match the approved QA candidate")
    # False freshness is worse than space pressure. Without a conditional update,
    # leave it untouched and let the operator inspect the exact ID in Drive.
    if not etag:
        raise ValueError("no conditional update available")
    headers["If-Match"]=etag
    with opener.open(Request(api+"?fields=id,trashed",data=b'{"trashed":true}',
                             headers=headers,method="PATCH"),timeout=20) as res:
        result=json.load(res)
    if result.get("id")!=oid or result.get("trashed") is not True:
        raise ValueError("unexpected Drive confirmation")

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--trash-id",required=True)
    p.add_argument("--confirm",required=True,choices=["VANT007_QA_TRASH_ONE"])
    args=p.parse_args()
    try:
        trash(args.trash_id)
    except Exception:
        raise SystemExit("Not confirmed; inspect the exact QA object in Drive before retrying") from None
    print("One QA object moved to trash")
