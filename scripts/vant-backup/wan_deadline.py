"""Local deadline prototype for one foreground QA worker, not a Railway teardown."""

import math
import subprocess
import time

EXPIRED = 124


def run_until(expires_at, argv, *, pass_fds=()):
    """Use the same absolute deadline across invocations; never restart the worker."""
    remaining = expires_at - time.time()
    if not math.isfinite(remaining) or remaining <= 0:
        return EXPIRED
    stop_at = time.monotonic() + remaining
    with subprocess.Popen(argv, pass_fds=pass_fds) as worker:
        try:
            return worker.wait(timeout=max(0, stop_at - time.monotonic()))
        except subprocess.TimeoutExpired:
            worker.kill()
            worker.wait()
            return EXPIRED
