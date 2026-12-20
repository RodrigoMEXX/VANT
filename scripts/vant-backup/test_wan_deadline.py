import socket
import sys
import time
import unittest

from wan_deadline import EXPIRED, run_until


class DeadlineTest(unittest.TestCase):
    def test_expired_run_does_not_spawn_worker(self):
        self.assertEqual(run_until(time.time() - 1, ["/no-such-worker"]), EXPIRED)

    def test_normal_exit_is_preserved(self):
        self.assertEqual(run_until(time.time() + 4, [sys.executable, "-c",
                                                    "raise SystemExit(7)"]), 7)

    def test_expiry_closes_a_live_blocked_connection(self):
        peer, worker = socket.socketpair()
        with peer, worker:
            peer.settimeout(2)
            code = ("import socket,sys; s=socket.socket(fileno=int(sys.argv[1]));"
                    "s.sendall(b'piece-start'); s.recv(1)")
            start = time.monotonic()
            status = run_until(time.time() + 1.5,
                               [sys.executable, "-c", code, str(worker.fileno())],
                               pass_fds=(worker.fileno(),))
            worker.close()
            with peer.makefile("rb") as data:
                self.assertEqual(data.read(), b"piece-start")
            self.assertEqual(status, EXPIRED)
            self.assertLess(time.monotonic() - start, 4)
