"""The offline benchmark runs in CI: the deterministic layer must score 25/25."""

import asyncio

from bench.run_benchmark import CASES, run


def test_offline_benchmark_is_perfect():
    assert len(CASES) == 25
    result = asyncio.run(run(live=False))
    assert result["failures"] == []
    assert result["accuracy"] == 1.0
