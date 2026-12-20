import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from wan_budget import BudgetDenied, initialize, reserve


class WanBudgetTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "budget.db"
        initialize(self.db, "qa-fixture", 128, 200)

    def charge(self, size, now=100):
        return reserve(self.db, "qa-fixture", size, clock=lambda: now)

    def test_retry_counts_even_without_completion(self):
        self.assertEqual(self.charge(64), 64)
        self.assertEqual(self.charge(64), 128)
        with self.assertRaises(BudgetDenied):
            self.charge(1)

    def test_process_restart_does_not_reset(self):
        subprocess.run(
            [sys.executable, "-B", "-c",
             "import os,sys; from pathlib import Path; from wan_budget import reserve;"
             "reserve(Path(sys.argv[1]), 'qa-fixture', 100, clock=lambda:100);os._exit(0)",
             str(self.db)], check=True
        )
        with self.assertRaises(BudgetDenied):
            self.charge(29)
        self.assertEqual(self.charge(28), 128)

    def test_concurrent_requests_cannot_oversubscribe(self):
        def attempt(_):
            try:
                self.charge(16)
                return 1
            except BudgetDenied:
                return 0

        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sum(pool.map(attempt, range(24))), 8)

    def test_fixed_deadline(self):
        self.assertEqual(self.charge(1, now=199), 1)
        with self.assertRaises(BudgetDenied):
            self.charge(1, now=200)

    def test_absent_ledger_fails_without_creating_state(self):
        self.db.unlink()
        with self.assertRaises(BudgetDenied):
            self.charge(1)
        self.assertFalse(self.db.exists())

    def test_invalid_or_mismatched_request(self):
        for size in (-1, 0, True, 1.2):
            with self.subTest(size=size), self.assertRaises(BudgetDenied):
                self.charge(size)
        with self.assertRaises(BudgetDenied):
            reserve(self.db, "wrong-cut", 1, clock=lambda: 100)

    def test_recreation_is_refused(self):
        self.charge(100)
        with self.assertRaises(FileExistsError):
            initialize(self.db, "qa-fixture", 128, 200)
        with self.assertRaises(BudgetDenied):
            self.charge(29)
