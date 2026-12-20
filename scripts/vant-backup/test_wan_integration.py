"""Synthetic-only transport integration; the server can bind only to loopback."""
import hashlib
import unittest

from wan_deadline import EXPIRED
from wan_loopback import Fixture


class WanTransportTest(unittest.TestCase):
    def test_retry_after_restart_and_budget_denial(self):
        first, last = b"fixture-a" * 4096, b"fixture-b" * 3072
        with Fixture(first, last, extra=len(first), seconds=20) as f:
            with f.worker() as port:
                self.assertEqual(f.get(port, 0, take=50), (200, first[:50]))
            with f.worker() as port:
                replies = [f.get(port, i) for i in (0, 1)]
                self.assertEqual([status for status, _ in replies], [200, 200])
                observed = b"".join(body for _, body in replies)
                self.assertEqual(hashlib.sha256(observed).digest(),
                                 hashlib.sha256(first + last).digest())
                self.assertEqual(f.get(port, 1), (429, b""))

    def test_no_listener_after_deadline_even_on_restart(self):
        with Fixture(b"a", b"b", extra=0, seconds=2) as f:
            with f.worker() as port:
                self.assertEqual(f.get(port, 0), (200, b"a"))
                self.assertEqual(f.process.wait(timeout=5), EXPIRED)
            with f.worker() as port:
                self.assertIsNone(port)
                self.assertEqual(f.process.wait(timeout=5), EXPIRED)

    def test_invalid_credentials_do_not_consume_budget(self):
        with Fixture(b"a", b"b", extra=0, seconds=20) as f:
            with f.worker() as port:
                self.assertEqual(f.get(port, 0, token="wrong"), (404, b""))
                self.assertEqual(f.get(port, 0), (200, b"a"))
                self.assertEqual(f.get(port, 1), (200, b"b"))
