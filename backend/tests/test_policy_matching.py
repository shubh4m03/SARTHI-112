import pytest

from app.domain.matching import hazard_score, match_chain, place_matches
from app.domain.risk_policy import risk_policy
from app.domain.seed import load_seed
from app.schemas import Action, GeoPoint, Hazard, Severity, Verdict
from tests.conftest import NOW

# ---------------------------------------------------------------- risk_policy


@pytest.mark.parametrize(
    ("verdict", "severity", "action", "tone", "share_ok"),
    [
        (Verdict.OFFICIAL_ACTIVE, Severity.SEVERE, Action.FOLLOW_OFFICIAL, "urgent", True),
        (Verdict.OFFICIAL_ACTIVE, Severity.MODERATE, Action.FOLLOW_OFFICIAL, "caution", True),
        (Verdict.OFFICIAL_UPDATED, Severity.EXTREME, Action.FOLLOW_OFFICIAL, "urgent", False),
        (Verdict.OFFICIAL_UPCOMING, Severity.MINOR, Action.FOLLOW_OFFICIAL, "caution", False),
        (Verdict.OFFICIAL_CANCELLED, Severity.SEVERE, Action.STAND_DOWN, "calm", False),
        (Verdict.OFFICIAL_EXPIRED, Severity.SEVERE, Action.STAND_DOWN, "calm", False),
        (Verdict.NO_OFFICIAL_MATCH, None, Action.DO_NOT_FORWARD, "caution", False),
        (Verdict.CANNOT_CHECK, None, Action.CALL_112_IF_DANGER, "caution", False),
    ],
)
def test_policy_table(verdict, severity, action, tone, share_ok):
    d = risk_policy(verdict, severity)
    assert (d.action, d.tone, d.share_ok) == (action, tone, share_ok)


@pytest.mark.parametrize("verdict", list(Verdict))
def test_call_112_is_always_present(verdict):
    d = risk_policy(verdict, None, forward_pressure=True, suspicious=True)
    assert d.call_112 == "tel:112"
    assert d.reasons[-1] == "call_112_if_danger"


def test_suspicious_blocks_forwarding_even_if_official():
    d = risk_policy(Verdict.OFFICIAL_ACTIVE, Severity.SEVERE, suspicious=True)
    assert d.share_ok is False
    assert "suspicious_text_ignored" in d.reasons


def test_forward_pressure_reason():
    assert (
        "forward_pressure" in risk_policy(Verdict.NO_OFFICIAL_MATCH, forward_pressure=True).reasons
    )


# ---------------------------------------------------------------- matching


def test_hazard_scores():
    assert hazard_score(Hazard.FLOOD, Hazard.FLOOD) == 3
    assert hazard_score(Hazard.DAM_RELEASE, Hazard.FLOOD) == 2
    assert hazard_score(Hazard.FIRE, Hazard.FLOOD) == -1
    assert hazard_score(None, Hazard.FLOOD) == 0
    assert hazard_score(Hazard.UNKNOWN, Hazard.FLOOD) == 0


@pytest.mark.parametrize(
    "place", ["Ludhiana", "near ludhiana city", "लुधियाना में", "ਲੁਧਿਆਣਾ", "Ludhiyana"]
)
def test_place_matches_scripts_and_spellings(place):
    assert place_matches(place, ["Ludhiana", "लुधियाना", "ਲੁਧਿਆਣਾ"]) is not None


def test_place_no_false_match():
    assert place_matches("Mumbai", ["Ludhiana", "लुधियाना"]) is None
    assert place_matches("", ["Ludhiana"]) is None


CHAINS = load_seed(NOW)


def test_match_by_place():
    m = match_chain(CHAINS, Hazard.FLOOD, "Ludhiana", None)
    assert m and m.chain.chain_id == "pb-flood-ludhiana"
    assert "hazard_match" in m.reasons


def test_dam_rumour_matches_cancelled_chain():
    m = match_chain(CHAINS, Hazard.DAM_RELEASE, "Bhakra dam", None)
    assert m and m.chain.chain_id == "pb-bhakra-release"


def test_match_by_gps_only():
    m = match_chain(CHAINS, Hazard.HEAVY_RAIN, None, GeoPoint(lat=31.2536, lng=75.7037))
    assert m and m.chain.chain_id == "pb-rain-jalandhar"
    assert any(r.startswith("gps_inside") for r in m.reasons)


def test_wrong_hazard_no_match():
    assert match_chain(CHAINS, Hazard.EARTHQUAKE, "Ludhiana", None) is None


def test_no_place_no_match():
    assert match_chain(CHAINS, Hazard.FLOOD, None, None) is None
    assert match_chain(CHAINS, Hazard.FLOOD, "Chennai", GeoPoint(lat=13.08, lng=80.27)) is None
