import datetime as dt
import unittest
from monitor_receipt import assess
UTC=dt.timezone.utc
now=dt.datetime(2026,12,20,tzinfo=UTC)

class MonitorReceiptTest(unittest.TestCase):
    def test_only_minimal_verified_timestamp_receipt(self):
        for age,state in ((17,"ok"),(18,"warning"),(24,"critical")):
            cut=now-dt.timedelta(hours=age)
            receipt={"schema":1,"scope":"qa","cut":cut.isoformat(),
                     "verified":(cut+dt.timedelta(minutes=1)).isoformat()}
            self.assertEqual(assess(receipt,now),state)
            with self.assertRaises(ValueError):
                assess(dict(receipt,archive_url="unexpected"),now)
        self.assertEqual(assess({"schema":1,"scope":"qa","cut":None,"verified":None},now),"critical")
