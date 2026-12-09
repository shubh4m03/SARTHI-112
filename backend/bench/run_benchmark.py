"""Check-mode benchmark: labelled forwarded messages (see cases.json).

Offline (default): feeds each case's gold extraction through the real pipeline (grounding,
registry matching, derive_status, risk_policy). Measures the deterministic layer.
Live (--live): sends the raw text to Gemini (Developer API, GEMINI_API_KEY), through the
same fallback, cache and daily-cap guards as the service. Measures the whole system.

Usage (from backend/):  python -m bench.run_benchmark [--live]
"""

import argparse
import asyncio
import json
import os
import statistics
import sys
import time
from pathlib import Path
from typing import Any

# The benchmark never signs cards or serves the console: placeholders satisfy the fail-fast
# settings. Real values in the environment win. A live run needs a real GEMINI_API_KEY.
os.environ.setdefault("CARD_HMAC_KEY", "bench-only-card-hmac-key-not-a-secret-0000")
os.environ.setdefault("CONSOLE_ADMIN_TOKEN", "bench-only-console-token")
os.environ.setdefault("REPO_BACKEND", "memory")
if "--live" not in sys.argv:
    os.environ.setdefault("GEMINI_API_KEY", "bench-offline-no-key")

from app.domain.seed import seed_registry  # noqa: E402
from app.gemini.client import LLM, Answer, GeminiClient  # noqa: E402
from app.repo import MemoryRepo, now_utc, set_repo  # noqa: E402
from app.services.check import run_check  # noqa: E402

CASES = json.loads((Path(__file__).parent / "cases.json").read_text(encoding="utf-8"))["cases"]


def gold_json(gold: dict[str, Any]) -> str:
    def gv(key: str) -> dict[str, Any]:
        v = gold.get(key)
        return {"value": v[0], "quote": v[1], "confidence": 0.9} if v else {"value": None}

    return json.dumps(
        {
            "hazard": gv("hazard"),
            "place": gv("place"),
            "claimed_source": gv("source"),
            "direction": gv("direction"),
            "forward_pressure": gold.get("forward_pressure", False),
            "suspicious_instructions_detected": gold.get("suspicious", False),
        }
    )


class GoldLLM:
    def __init__(self, gold: dict[str, Any]) -> None:
        self.gold = gold

    async def generate_json(self, **_: Any) -> Answer:
        return Answer(gold_json(self.gold), "gold")


async def run(live: bool) -> dict[str, Any]:
    repo = MemoryRepo()
    await seed_registry(repo, now_utc())
    if live:
        set_repo(repo)  # the daily-cap counter lives in the repo
    live_llm: LLM | None = GeminiClient() if live else None
    rows, latencies = [], []
    for case in CASES:
        llm: LLM = live_llm or GoldLLM(case["gold"])
        start = time.perf_counter()
        card, _ = await run_check(llm, repo, case["text"], None)
        latencies.append((time.perf_counter() - start) * 1000)
        ok = card.verdict is not None and card.verdict.value == case["expect"]
        if case.get("expect_warning"):
            ok = ok and case["expect_warning"] in card.warnings
        if case.get("expect_reason"):
            ok = ok and card.risk is not None and case["expect_reason"] in card.risk.reasons
        rows.append({"id": case["id"], "expect": case["expect"], "got": card.verdict, "ok": ok})
    passed = sum(r["ok"] for r in rows)
    return {
        "mode": "live" if live else "offline",
        "passed": passed,
        "total": len(rows),
        "accuracy": round(passed / len(rows), 3),
        "p50_ms": round(statistics.median(latencies), 1),
        "p95_ms": round(sorted(latencies)[int(0.95 * (len(latencies) - 1))], 1),
        "failures": [r for r in rows if not r["ok"]],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    result = asyncio.run(run(parser.parse_args().live))
    print(json.dumps(result, indent=2, default=str))
    sys.exit(0 if result["passed"] == result["total"] else 1)


if __name__ == "__main__":
    main()
