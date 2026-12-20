import datetime as dt
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer
from backup import digest
from operations import export_receipt, handler, monitor, prune_plan, validate_location

UTC = dt.timezone.utc
NOW = dt.datetime(2026, 12, 20, tzinfo=UTC)
STAGING = "https://vant-stg-web-vant-002-staging.up.railway.app"
SECRET = "synthetic-credential-not-secret-in-tests"

class OperationsTest(unittest.TestCase):
    def test_export_contract(self):
        with tempfile.TemporaryDirectory() as t:
            f = Path(t) / "export.age"
            f.write_bytes(b"age-encryption.org/v1\nfixture bytes, not a real archive")
            receipt = export_receipt(f, NOW, NOW)
            self.assertEqual(receipt["sha256"], digest(f))
            self.assertEqual(receipt["bytes"], f.stat().st_size)
            h = handler(f, receipt, SECRET, NOW + dt.timedelta(hours=1),
                        clock=lambda: NOW)
            with ThreadingHTTPServer(("127.0.0.1", 0), h) as s:
                loop = threading.Thread(target=s.serve_forever, daemon=True)
                loop.start()
                try:
                    base = "http://127.0.0.1:" + str(s.server_port)
                    for path, secret in (("/export", None), ("/other", SECRET)):
                        req = Request(base + path, headers={"Authorization": "Bearer " + secret} if secret else {})
                        with self.assertRaises(HTTPError) as e:
                            urlopen(req)
                        self.assertEqual(e.exception.code, 404)
                    with urlopen(Request(base + "/export", headers={"Authorization":"Bearer "+SECRET})) as response:
                        self.assertEqual(response.read(), f.read_bytes())
                        self.assertEqual(response.headers["X-Backup-Sha256"], receipt["sha256"])
                finally:
                    s.shutdown()
                    loop.join()
            f.write_bytes(b"plain text")
            with self.assertRaises(ValueError):
                export_receipt(f, NOW, NOW)

    def test_location_pins_staging_and_dedicated_drive_remote(self):
        self.assertEqual(validate_location(STAGING + "/api/ops/vant007/export", "vant007-qa:") ,
                         STAGING + "/api/ops/vant007/export")
        for url, remote in [(STAGING+".invalid/api/ops/vant007/export", "vant007-qa:"),
                            (STAGING+"/api/ops/vant007/export","personal:"),
                            (STAGING+"/api/ops/vant007/export?x=y","vant007-qa:")]:
            with self.assertRaises(ValueError):
                validate_location(url, remote)

    def test_monitor_uses_cut_and_requires_observed_object(self):
        obj="vant007-qa-20261219T060000Z-" + "a"*32 + ".tar.gz.age"
        r={"name":obj,"bytes":40,"cut":"2026-12-19T06:00:00+00:00",
           "verified":"2026-12-19T08:00:00+00:00","sha256":"a"*64}
        self.assertEqual(monitor([r], {obj:40}, NOW), "warning")
        self.assertEqual(monitor([r], {obj:40}, NOW + dt.timedelta(hours=6)), "critical")
        self.assertEqual(monitor([r], {obj:39}, NOW), "critical")

    def test_retention_preserves_two_distinct_cuts_and_missing_recent(self):
        def verified(days, bit):
            cut=NOW-dt.timedelta(days=days)
            obj="vant007-qa-"+cut.strftime("%Y%m%dT%H%M%SZ")+"-"+bit*32+".tar.gz.age"
            return {"name":obj,"cut":cut.isoformat(),"verified":cut.isoformat(),"bytes":50,"sha256":bit*64}
        latest=verified(0,"a"); duplicate=verified(0,"b"); prior=verified(1,"c")
        old=verified(8,"d")
        self.assertEqual(prune_plan([latest,duplicate,old], {x["name"]:50 for x in [latest,duplicate,old]}, NOW), [])
        rows=[latest,duplicate,prior,old]
        self.assertEqual(prune_plan(rows, {x["name"]:50 for x in rows}, NOW), [old["name"]])

if __name__ == "__main__":
    unittest.main()
