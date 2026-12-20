"""Read timestamps from an isolated repository with a read-only deploy key."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import shlex
import subprocess
import tempfile

REPO="ssh://git@ssh.github.com/RodrigoMEXX/vant-qa-receipts.git"
UTC=dt.timezone.utc

def assess(row, now):
    if (set(row)!={"schema","scope","cut","verified"} or row["schema"]!=1
            or row["scope"]!="qa"):
        raise ValueError("unexpected QA receipt")
    if row["cut"] is None and row["verified"] is None:
        return "critical"
    cut=dt.datetime.fromisoformat(row["cut"])
    verified=dt.datetime.fromisoformat(row["verified"])
    if any(t.utcoffset() is None for t in [cut,verified,now]) or not cut<=verified<=now:
        raise ValueError("invalid receipt clocks")
    hours=(now-cut).total_seconds()/3600
    return "critical" if hours>=24 else "warning" if hours>=18 else "ok"

def fetch(key, known_hosts):
    ssh=shlex.join(["ssh","-F","/dev/null","-p","443","-i",str(key.resolve()),
        "-o","BatchMode=yes","-o","IdentitiesOnly=yes","-o","IdentityAgent=none",
        "-o","UserKnownHostsFile="+str(known_hosts.resolve()),
        "-o","GlobalKnownHostsFile=/dev/null","-o","StrictHostKeyChecking=yes",
        "-o","ConnectTimeout=8"])
    env={"PATH":os.defpath,"GIT_SSH_COMMAND":ssh,"GIT_CONFIG_NOSYSTEM":"1",
         "GIT_CONFIG_GLOBAL":"/dev/null","GIT_TERMINAL_PROMPT":"0"}
    def git(*parts):
        return subprocess.check_output(["git",*parts],env=env,timeout=25,stderr=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(prefix="vant007-meta-") as tmp:
        git("init","--bare",tmp)
        p=("--git-dir",tmp)
        git(*p,"fetch","--depth=1","--no-tags",REPO,"refs/heads/main")
        mode=git(*p,"ls-tree","FETCH_HEAD","latest.json").split(b" ",1)[0]
        if mode!=b"100644" or int(git(*p,"cat-file","-s","FETCH_HEAD:latest.json"))>512:
            raise ValueError("unexpected receipt file")
        return json.loads(git(*p,"show","FETCH_HEAD:latest.json"))

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--key",required=True,type=Path)
    p.add_argument("--known-hosts",required=True,type=Path)
    a=p.parse_args()
    try:
        state=assess(fetch(a.key,a.known_hosts),dt.datetime.now(UTC))
    except Exception:
        state="unavailable"
    print(state)
    raise SystemExit({"ok":0,"warning":1,"critical":2,"unavailable":3}[state])
