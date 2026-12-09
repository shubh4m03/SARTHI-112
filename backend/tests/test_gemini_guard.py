"""Free-tier guards: fallback model, response cache, daily cap, demo fixtures, AI metadata.

Everything runs against FakeLLM (the real GeminiClient with only the network attempt
replaced), so the production fallback, cache and cap code paths are the ones under test.
"""

import asyncio
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest
from google.genai import types

from app.config import get_settings
from app.gemini import guard
from app.gemini.client import GeminiError, build_config, set_llm
from app.gemini.prompts import PROMPT_VERSION
from app.gemini.samples import all_samples
from tests.fakes import FakeLLM, api_error, claim

PRIMARY = get_settings().gemini_model
FALLBACK = get_settings().gemini_fallback_model
FLOOD_MSG = (
    "Sutlej ka paani badh raha hai, Ludhiana mein flood aa gaya, turant ghar khali karo! "
    "Sabko forward karo"
)
FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "src" / "pages"


@pytest.fixture
def llm():
    fake = FakeLLM(extract_claims=[claim()])
    set_llm(fake)
    yield fake
    set_llm(None)


@pytest.fixture
def cap(monkeypatch):
    """A small daily cap (10) so tests can fill it quickly."""
    monkeypatch.setattr(get_settings(), "gemini_daily_call_cap", 10)
    return 10


def used(repo, day=None):
    return asyncio.run(repo.get_gemini_calls(day or guard.ist_day()))


def fill(repo, n, day=None):
    async def go():
        for _ in range(n):
            await repo.incr_gemini_calls(day or guard.ist_day())

    asyncio.run(go())


def post(client, text=FLOOD_MSG, **kw):
    return client.post("/api/check", json={"text": text, **kw})


def live_meta(model):
    return {"source": "live", "model": model, "prompt_version": PROMPT_VERSION, "busy": False}


# ---------------------------------------------------------------- generation config


@pytest.mark.parametrize("model", ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"])
def test_config_is_cheap_deterministic_json(model):
    schema = {"type": "object"}
    config = build_config(model, "system text", schema)
    assert config.thinking_config is not None
    assert config.thinking_config.thinking_level == types.ThinkingLevel.MINIMAL
    assert config.temperature == 0.2
    assert config.response_mime_type == "application/json"
    assert config.response_json_schema == schema
    assert config.system_instruction == "system text"


def test_models_come_from_config(llm):
    assert llm.models == [PRIMARY, FALLBACK]


# ---------------------------------------------------------------- fallback model


@pytest.mark.parametrize(
    "error",
    [
        api_error(429, "RESOURCE_EXHAUSTED", "Quota exceeded"),
        api_error(503, "UNAVAILABLE", "overloaded"),
        api_error(500, "INTERNAL"),
        TimeoutError(),
    ],
)
def test_primary_busy_falls_back_once(client, llm, repo, error):
    llm.scripts["extract_claims"] = [error, claim()]
    card = post(client).json()["card"]
    assert card["verdict"] == "OFFICIAL_ACTIVE"
    assert card["ai"] == live_meta(FALLBACK)
    assert [c["model"] for c in llm.calls] == [PRIMARY, FALLBACK]
    assert used(repo) == 2  # every model attempt counts toward the cap


def test_both_models_busy_fails_closed_as_busy(client, llm, repo):
    llm.scripts["extract_claims"] = [api_error(429, "RESOURCE_EXHAUSTED"), api_error(503)]
    r = post(client)
    assert r.status_code == 200
    card = r.json()["card"]
    assert card["verdict"] == "CANNOT_CHECK"
    assert card["ai"] == {
        "source": "unavailable",
        "model": None,
        "prompt_version": PROMPT_VERSION,
        "busy": True,
    }
    assert card["call_112"] == "tel:112"
    assert card["risk"]["call_112"] == "tel:112"
    assert card["risk"]["action"] == "CALL_112_IF_DANGER"
    assert len(llm.calls) == 2  # no same-model retry


def test_non_retryable_400_does_not_fall_back(client, llm):
    llm.scripts["extract_claims"] = [api_error(400, "INVALID_ARGUMENT"), claim()]
    card = post(client).json()["card"]
    assert card["verdict"] == "CANNOT_CHECK"
    assert card["ai"]["busy"] is False
    assert card["ai"]["source"] == "unavailable"
    assert [c["model"] for c in llm.calls] == [PRIMARY]


def test_quota_message_on_4xx_is_retryable(client, llm):
    llm.scripts["extract_claims"] = [api_error(403, "", "Quota exceeded for this project"), claim()]
    assert post(client).json()["card"]["ai"]["model"] == FALLBACK


def test_404_model_not_found_falls_back_once(client, llm):
    llm.scripts["extract_claims"] = [api_error(404, "NOT_FOUND"), claim()]
    card = post(client).json()["card"]
    assert card["ai"]["model"] == FALLBACK
    assert [c["model"] for c in llm.calls] == [PRIMARY, FALLBACK]


def test_gemini_2_models_turn_thinking_off_with_budget():
    config = build_config("gemini-2.5-flash", "system text", {"type": "object"})
    assert config.thinking_config is not None
    assert config.thinking_config.thinking_budget == 0


def test_client_uses_v1beta_api():
    """google-genai 3.x defaults to v1, where the models 404 and response schemas are missing."""
    from app.config import get_settings
    from app.gemini.client import GeminiClient

    assert get_settings().gemini_api_version == "v1beta"
    http = GeminiClient().client._api_client._http_options
    assert http.api_version == "v1beta"
    assert http.base_url.startswith("https://generativelanguage.googleapis.com")


def test_healthz_reports_model_and_api_version(client):
    body = client.get("/api/healthz").json()
    assert body["api_version"] == "v1beta"
    assert body["model"] == "gemini-3.1-flash-lite"


def test_invalid_answer_retry_counts_and_is_not_cached(client, llm, repo):
    llm.scripts["extract_claims"] = ["not json", claim()]
    card = post(client).json()["card"]
    assert card["verdict"] == "OFFICIAL_ACTIVE"
    assert card["ai"] == live_meta(PRIMARY)
    assert used(repo) == 2
    # The invalid first answer was not cached: the same request asks again.
    post(client)
    assert len(llm.calls) == 3


# ---------------------------------------------------------------- cache


def test_cache_hit_makes_no_call_and_is_labelled(client, llm, repo):
    first = post(client).json()["card"]
    second = post(client).json()["card"]
    assert len(llm.calls) == 1
    assert first["ai"] == live_meta(PRIMARY)
    assert second["ai"] == {
        "source": "cache",
        "model": PRIMARY,
        "prompt_version": PROMPT_VERSION,
        "busy": False,
    }
    assert second["verdict"] == first["verdict"]
    assert used(repo) == 1  # a cache hit does not count toward the cap


def test_cache_finds_fallback_answers(client, llm, repo):
    llm.scripts["extract_claims"] = [api_error(429), claim()]
    post(client)
    again = post(client).json()["card"]
    assert again["ai"]["source"] == "cache"
    assert again["ai"]["model"] == FALLBACK
    assert len(llm.calls) == 2


def test_cache_miss_on_different_input(client, llm):
    post(client)
    post(client, FLOOD_MSG + " jaldi")
    assert len(llm.calls) == 2


def test_cache_miss_on_new_prompt_version(client, llm, monkeypatch):
    post(client)
    monkeypatch.setattr(guard, "PROMPT_VERSION", PROMPT_VERSION + "-next")
    post(client)
    assert len(llm.calls) == 2


def test_cache_key_covers_every_input():
    base = {"model": "m", "system": "s", "schema": {"a": 1}, "parts": ["x", b"\x00"]}
    key = guard.cache_key(**base)
    assert key == guard.cache_key(**base)
    for change in (
        {"model": "m2"},
        {"system": "s2"},
        {"schema": {"a": 2}},
        {"parts": ["x", b"\x01"]},
        {"parts": ["x"]},
        {"parts": ["x\x00"]},
    ):
        assert guard.cache_key(**{**base, **change}) != key
    assert guard.cache_key(**base, version="other") != key
    assert guard.cache_key(**{**base, "parts": [object()]}) is None


def test_cache_key_hashes_inline_image_bytes_and_mime():
    from google.genai import types

    def key(data, mime):
        return guard.cache_key(
            model="m",
            system="s",
            schema={},
            parts=[types.Part.from_bytes(data=data, mime_type=mime)],
        )

    assert key(b"a", "image/jpeg") != key(b"b", "image/jpeg")
    assert key(b"a", "image/jpeg") != key(b"a", "audio/flac")


def test_cache_ttl_and_lru(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(guard.time, "monotonic", lambda: clock[0])
    c = guard.ResponseCache(ttl_s=600, max_entries=2)
    c.put("a", "1")
    c.put("b", "2")
    assert c.get("a") == "1"  # a is now most recent
    c.put("c", "3")  # evicts b, the least recently used
    assert c.get("b") is None
    assert (c.get("a"), c.get("c")) == ("1", "3")
    clock[0] += 601
    assert c.get("a") is None
    assert len(c) == 1


# ---------------------------------------------------------------- daily cap


def test_cap_reached_fails_closed_without_calling(client, llm, repo, cap):
    fill(repo, cap)
    r = post(client)
    assert r.status_code == 200
    card = r.json()["card"]
    assert card["verdict"] == "CANNOT_CHECK"
    assert card["ai"]["busy"] is True
    assert card["call_112"] == "tel:112"
    assert card["risk"]["call_112"] == "tel:112"
    assert llm.calls == []
    assert used(repo) == cap  # a refused call is never counted


def test_cap_stops_fallback_too(client, llm, repo, cap):
    fill(repo, cap - 1)
    llm.scripts["extract_claims"] = [api_error(429), claim()]
    card = post(client).json()["card"]
    assert card["ai"]["busy"] is True
    assert [c["model"] for c in llm.calls] == [PRIMARY]


def test_cache_still_serves_when_cap_reached(client, llm, repo, cap):
    post(client)
    fill(repo, cap)
    card = post(client).json()["card"]
    assert card["ai"]["source"] == "cache"
    assert card["verdict"] == "OFFICIAL_ACTIVE"


def test_sample_uses_fixture_at_90_percent(client, llm, repo, cap):
    fill(repo, 9)
    r = post(client, "whatever the client sends", sample_id="check-flood")
    card = r.json()["card"]
    assert card["ai"] == {
        "source": "sample",
        "model": None,
        "prompt_version": PROMPT_VERSION,
        "busy": False,
    }
    assert card["verdict"] == "OFFICIAL_ACTIVE"
    assert llm.calls == []
    assert used(repo) == 9


def test_sample_below_90_percent_goes_live_on_canonical_text(client, llm, repo, cap):
    fill(repo, 8)
    card = post(client, "client text is ignored", sample_id="check-flood").json()["card"]
    assert card["ai"] == live_meta(PRIMARY)
    sent = llm.calls[0]["parts"][0]
    assert FLOOD_MSG in sent
    assert "client text is ignored" not in sent


def test_sample_needs_no_client_text(client, llm, monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_fixtures", True)
    r = client.post("/api/check", json={"sample_id": "check-rain"})
    assert r.status_code == 200
    assert r.json()["card"]["verdict"] == "OFFICIAL_UPDATED"


def test_usage_ratio(repo, cap):
    fill(repo, 4)
    assert asyncio.run(guard.usage_ratio(repo)) == pytest.approx(0.4)


def test_ist_day_boundary():
    assert guard.ist_day(datetime(2026, 12, 9, 18, 29, tzinfo=UTC)) == "2026-12-09"
    assert guard.ist_day(datetime(2026, 12, 9, 18, 31, tzinfo=UTC)) == "2026-12-10"


def test_counter_rolls_over_at_ist_midnight(client, llm, repo, cap, monkeypatch):
    monkeypatch.setattr(guard, "now_utc", lambda: datetime(2026, 12, 9, 18, 29, tzinfo=UTC))
    fill(repo, cap)
    assert post(client).json()["card"]["ai"]["busy"] is True
    monkeypatch.setattr(guard, "now_utc", lambda: datetime(2026, 12, 9, 18, 31, tzinfo=UTC))
    card = post(client).json()["card"]
    assert card["ai"] == live_meta(PRIMARY)
    assert used(repo, "2026-12-09") == cap
    assert used(repo, "2026-12-10") == 1


# ---------------------------------------------------------------- demo fixtures


@pytest.mark.parametrize(
    ("sample_id", "verdict"),
    [
        ("check-flood", "OFFICIAL_ACTIVE"),
        ("check-dam", "OFFICIAL_CANCELLED"),
        ("check-rain", "OFFICIAL_UPDATED"),
    ],
)
def test_demo_fixtures_run_the_real_pipeline(client, llm, monkeypatch, sample_id, verdict):
    monkeypatch.setattr(get_settings(), "demo_fixtures", True)
    body = post(client, "ignored", sample_id=sample_id).json()
    card = body["card"]
    assert card["verdict"] == verdict
    assert card["ai"]["source"] == "sample"
    assert llm.calls == []
    # Every recorded quote is a verbatim part of the canonical text: grounding keeps it.
    for f in card["claim_fields"]:
        assert f["evidence"].get("grounded", True) is True, f
    # The shared link shows the same AI metadata.
    shared = client.get(f"/api/cards/{card['id']}").json()
    assert shared["ai"] == card["ai"]


@pytest.mark.parametrize(
    "body",
    [
        {"text": "x", "sample_id": "check-unknown"},
        {"text": "x", "sample_id": "witness-1"},  # a Witness sample on the Check endpoint
        {"text": "x", "sample_id": "Check-Flood"},
        {"text": "x", "sample_id": "a" * 41},
        {"sample_id": None},
    ],
)
def test_bad_sample_ids_are_422(client, llm, body):
    assert client.post("/api/check", json=body).status_code == 422
    assert llm.calls == []


def test_fixture_texts_match_frontend_samples():
    samples = all_samples()
    check_tsx = FRONTEND / "Check.tsx"
    witness_tsx = FRONTEND / "Witness.tsx"
    if not check_tsx.exists() or not witness_tsx.exists():
        pytest.skip("frontend sources not present")
    check_src = check_tsx.read_text(encoding="utf-8")
    pairs = re.findall(r"id:\s*'([a-z0-9-]+)',\s*text:\s*'([^']*)'", check_src)
    assert {i for i, _ in pairs} == {"check-flood", "check-dam", "check-rain"}
    for sample_id, text in pairs:
        assert samples[sample_id].text == text
    # The sample may live in the page or (after the redesign) in its witness helpers module.
    witness_helpers = FRONTEND.parent / "components" / "witness" / "helpers.ts"
    sources = [witness_tsx] + ([witness_helpers] if witness_helpers.exists() else [])
    witness_src = "\n".join(p.read_text(encoding="utf-8") for p in sources)
    report = re.search(r"SAMPLE_REPORT\s*=\s*'([^']*)'", witness_src)
    assert report is not None
    assert samples["witness-1"].text == report.group(1)


# ---------------------------------------------------------------- witness


def analyze(client, text="Truck hit a bike", **form):
    return client.post("/api/witness/analyze", data={"text": text, **form})


def test_witness_sample_fixture_through_clarify_and_share(client, llm, monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_fixtures", True)
    body = analyze(client, "ignored", sample_id="witness-1").json()
    card = body["card"]
    assert card["incident_type"] == "ROAD_CRASH"
    assert card["ai"]["source"] == "sample"
    assert body["extraction"]["people_involved"]["value"] == 2
    assert llm.calls == []
    q = card["clarifying_question"]
    r = client.post(
        "/api/witness/clarify",
        json={"analysis_token": body["analysis_token"], "question_id": q["id"], "answer": "yes"},
    ).json()
    assert r["card"]["ai"] == card["ai"]
    card_id = client.post(
        "/api/witness/share", json={"analysis_token": r["analysis_token"]}
    ).json()["card_id"]
    shared = client.get(f"/api/cards/{card_id}").json()
    assert shared["witness"]["ai"] == card["ai"]
    assert shared["ai"] == card["ai"]


def test_witness_live_records_model(client, monkeypatch):
    from tests.test_witness import extraction

    fake = FakeLLM(extract_incident=[api_error(429), extraction()])
    set_llm(fake)
    try:
        card = analyze(client, "x", sample_id="witness-1").json()["card"]
    finally:
        set_llm(None)
    assert card["ai"] == live_meta(FALLBACK)
    assert card["incident_type"] == "ROAD_CRASH"


def test_witness_busy_at_cap_fails_closed(client, llm, repo, cap):
    fill(repo, cap)
    r = analyze(client, "Truck hit a bike near LPU main gate")
    assert r.status_code == 200
    card = r.json()["card"]
    assert card["incident_type"] == "UNKNOWN"
    assert all(f["status"] == "MISSING" for f in card["fields"])
    assert card["ai"]["busy"] is True
    assert card["ai"]["source"] == "unavailable"
    assert card["call_112"] == "tel:112"
    assert llm.calls == []


def test_witness_unknown_sample_is_422(client, llm):
    assert analyze(client, "x", sample_id="check-flood").status_code == 422
    assert analyze(client, "x", sample_id="nope").status_code == 422
    assert analyze(client, "x", sample_id="BAD ID").status_code == 422


def test_transcribe_failure_is_still_502(client, llm, monkeypatch):
    async def fake_flac(data):
        return b"fLaC"

    monkeypatch.setattr("app.gemini.tasks.to_flac", fake_flac)
    llm.scripts["transcribe"] = [api_error(429), api_error(429)]
    webm = b"\x1aE\xdf\xa3" + b"0" * 100
    r = client.post("/api/transcribe", files={"audio": ("a.webm", webm, "audio/webm")})
    assert r.status_code == 502
    assert len(llm.calls) == 2


def test_gemini_error_from_send_is_not_retried(client, llm):
    llm.scripts["extract_claims"] = [GeminiError("empty answer"), claim()]
    assert post(client).json()["card"]["verdict"] == "CANNOT_CHECK"
    assert len(llm.calls) == 1
