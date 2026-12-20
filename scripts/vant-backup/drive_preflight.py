"""Run only with the dedicated QA rclone config. Never print credentials."""
import argparse
import json
import re
import subprocess
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, build_opener
from operations import NoRedirect, TARGET

SCOPE="https://www.googleapis.com/auth/drive.file"
FOLDER="VANT-007-QA-SINTETICO"

def run(root, control, owner):
    if root==control or any(not re.fullmatch(r"[A-Za-z0-9_-]{12,160}",x) for x in (root,control)):
        raise ValueError("expected distinct QA IDs")
    def rclone(*args):
        return subprocess.check_output(["rclone",*args],timeout=30,stderr=subprocess.DEVNULL)
    def conf():
        c=json.loads(rclone("config","dump"))[TARGET[:-1]]
        if (c.get("type")!="drive" or c.get("scope")!="drive.file"
                or c.get("root_folder_id")!=root or c.get("team_drive")
                or c.get("service_account_file") or c.get("impersonate") or not c.get("client_id")):
            raise ValueError("unexpected remote configuration")
        return c
    conf()
    rclone("lsf",TARGET,"--max-depth","1")  # refresh if required
    c=conf()
    token=json.loads(c["token"])["access_token"]
    opener=build_opener(NoRedirect)
    def request(url,headers=None):
        with opener.open(Request(url,headers=headers or {}),timeout=15) as res:
            return json.load(res)
    scope=request("https://oauth2.googleapis.com/tokeninfo?"+urlencode({"access_token":token}))
    if set(scope.get("scope","").split())!={SCOPE} or (scope.get("aud") or scope.get("audience"))!=c["client_id"]:
        raise ValueError("unexpected granted OAuth scope or audience")
    headers={"Authorization":"Bearer "+token}
    api="https://www.googleapis.com/drive/v3/files/"
    fields=urlencode({"fields":"id,name,mimeType,trashed,shared,owners(emailAddress),permissions(type,role,emailAddress)"})
    info=request(api+root+"?"+fields,headers)
    perm=info.get("permissions",[])
    if (info.get("id")!=root or info.get("name")!=FOLDER or info.get("shared") is not False
            or info.get("trashed") is not False or info.get("mimeType")!="application/vnd.google-apps.folder"
            or [x.get("emailAddress") for x in info.get("owners",[])]!=[owner]
            or len(perm)!=1 or perm[0].get("role")!="owner" or perm[0].get("emailAddress")!=owner):
        raise ValueError("QA folder not private and owner-only")
    try:
        request(api+control+"?fields=id",headers)
    except HTTPError as e:
        if e.code==404:
            return
        reasons={x.get("reason") for x in json.load(e).get("error",{}).get("errors",[])}
        if e.code==403 and reasons & {"insufficientFilePermissions","appNotAuthorizedToFile"}:
            return
        raise
    raise ValueError("outside synthetic control is accessible")

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder",required=True)
    p.add_argument("--outside-synthetic-id",required=True)
    p.add_argument("--owner",required=True)
    a=p.parse_args()
    try:
        run(a.folder,a.outside_synthetic_id,a.owner)
    except Exception:
        raise SystemExit("Drive QA preflight failed; no backup transferred.") from None
    print("Drive QA: exact scope, dedicated client, owner-only folder and outside-control denial.")
