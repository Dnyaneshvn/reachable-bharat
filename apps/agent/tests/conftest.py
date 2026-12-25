import os
from pathlib import Path

# Tests never use real credentials, even on a machine that has a .env (which doesn't override these).
os.environ.update(
    SARVAM_API_KEY="test",
    LIVEKIT_URL="wss://test.invalid",
    LIVEKIT_API_KEY="test",
    LIVEKIT_API_SECRET="t" * 32,
)

import pytest

from reachable.call.record import CallRecord
from reachable.runlog import RunLog


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def record(tmp_path: Path, clock: Clock) -> CallRecord:
    return CallRecord(RunLog("run_test", tmp_path), "call-1", "lead-1", clock=clock)
