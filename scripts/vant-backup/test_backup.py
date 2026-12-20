import datetime as dt
import json
import pathlib
import sqlite3
import subprocess
import tempfile
import unittest
from backup import digest, pack, restore, retention, freshness, receipt_status, reopen
from job import cycle

class BackupTest(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        self.root = pathlib.Path(self.t.name)
        self.src = self.root / "source"
        self.src.mkdir()
        self.key = self.root / "identity"
        subprocess.run(["age-keygen", "-o", str(self.key)], check=True, capture_output=True)
        self.recipient = subprocess.check_output(["age-keygen", "-y", str(self.key)], text=True).strip()
        (self.src / "db.json").write_text(json.dumps({"users":[{"email":"test@example.test","pw":{"h":"synthetic"}}]}))
        (self.src / "org.json").write_text('{"revoked":["test"]}')
        (self.src / "state-test.json").write_text('{"workouts":[{"id":"after-cut"}]}')
        (self.src / "uploads").mkdir()
        (self.src / "uploads" / "sample").write_bytes(b"synthetic")
        with sqlite3.connect(self.src / "healthsync.sqlite") as conn:
            conn.execute("create table fixture (sample integer)")
            conn.execute("insert into fixture values (42)")
        conn.close()
        self.archive = self.root / "test.tar.gz.age"

    def test_roundtrip(self):
        pack(self.src, self.archive, self.recipient)
        dst = self.root / "recovery"
        restore(self.archive, dst, self.key)
        for f in self.src.rglob("*"):
            if f.is_file():
                self.assertEqual(f.read_bytes(), (dst / "data" / f.relative_to(self.src)).read_bytes())
        self.assertTrue((dst / "QUARANTINE").is_file())
        with self.assertRaises(FileExistsError):
            restore(self.archive, dst, self.key)

    def test_truncation_leaves_no_destination(self):
        pack(self.src, self.archive, self.recipient)
        self.archive.write_bytes(self.archive.read_bytes()[:-16])
        dst = self.root / "recovery"
        with self.assertRaises(Exception):
            restore(self.archive, dst, self.key)
        self.assertFalse(dst.exists())

    def test_non_synthetic_or_active_files_rejected(self):
        (self.src / "healthsync.sqlite-wal").touch()
        with self.assertRaises(ValueError):
            pack(self.src, self.archive, self.recipient)
        self.assertFalse(self.archive.exists())
        (self.src / "healthsync.sqlite-wal").unlink()
        (self.src / "db.json").write_text('{"users":[{"email":"not-a-fixture@example.com"}]}')
        with self.assertRaises(ValueError):
            pack(self.src, self.archive, self.recipient)

    def test_job_only_commits_after_verified_readback(self):
        records=self.root/"receipts"; records.mkdir()
        now=dt.datetime.now(dt.timezone.utc)
        with self.assertRaises(ValueError):
            cycle(self.src,"vant007-qa:private/test",self.recipient,now,records,lambda *_: "mismatch")
        self.assertEqual(list(records.iterdir()),[])
        with self.assertRaises(RuntimeError):
            def dropped(*_): raise RuntimeError("transport failure")
            cycle(self.src,"vant007-qa:private/test",self.recipient,now,records,dropped)
        self.assertEqual(list(records.iterdir()),[])
        def readback(file, _remote):
            target=self.root/"mock-remote"
            target.write_bytes(file.read_bytes())
            return digest(target)
        record=cycle(self.src,"vant007-qa:private/test",self.recipient,now,records,readback)
        self.assertEqual(len(list(records.iterdir())),1)
        self.assertEqual(json.loads(record.read_text())["bytes"],(self.root/"mock-remote").stat().st_size)

    def test_policy(self):
        self.assertEqual(freshness(23.99), "alert")
        self.assertEqual(freshness(24.01), "breach")
        self.assertEqual(freshness(11), "ok")
        self.assertEqual(freshness(None), "breach")
        old = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
        new = old + dt.timedelta(days=9)
        self.assertEqual(retention([("old",old,True),("bad",new,False)],new), [])
        self.assertEqual(retention([("old",old,True),("a",new,True),("b",new,True)],new), [])
        middle=new-dt.timedelta(hours=12)
        self.assertEqual(retention([("old",old,True),("a",new,True),("b",new,True),("c",middle,True)],new), ["old"])
        self.assertEqual(receipt_status(new,new,new,"valid","mismatch"),"breach")
        self.assertEqual(receipt_status(new,new,new,"valid","valid"),"ok")
        self.assertEqual(receipt_status(new,new,new+dt.timedelta(hours=18),"a","a"),"alert")
        self.assertEqual(receipt_status(new,new,new+dt.timedelta(hours=24,seconds=1),"a","a"),"breach")
        self.assertFalse(reopen(False, {}))
        self.assertFalse(reopen(True, {"A":False}))
        self.assertTrue(reopen(True, {"A":True}))

if __name__ == "__main__":
    unittest.main()
