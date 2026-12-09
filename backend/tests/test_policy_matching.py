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
    m = match_chain(CHAINS, Hazard.FLOOD, "Ludhiana", None, NOW)
    assert m and m.chain.chain_id == "pb-flood-ludhiana"
    assert "hazard_match" in m.reasons


def test_dam_rumour_matches_cancelled_chain():
    m = match_chain(CHAINS, Hazard.DAM_RELEASE, "Bhakra dam", None, NOW)
    assert m and m.chain.chain_id == "pb-bhakra-release"


def test_match_by_gps_only():
    m = match_chain(CHAINS, Hazard.HEAVY_RAIN, None, GeoPoint(lat=31.2536, lng=75.7037), NOW)
    assert m and m.chain.chain_id == "pb-rain-jalandhar"
    assert any(r.startswith("gps_inside") for r in m.reasons)


def test_wrong_hazard_no_match():
    assert match_chain(CHAINS, Hazard.EARTHQUAKE, "Ludhiana", None, NOW) is None


def test_no_place_no_match():
    assert match_chain(CHAINS, Hazard.FLOOD, None, None, NOW) is None
    assert match_chain(CHAINS, Hazard.FLOOD, "Chennai", GeoPoint(lat=13.08, lng=80.27), NOW) is None


# ---------------------------------------------------------------- review regressions


@pytest.mark.parametrize(
    ("place", "kw"),
    [
        ("Anand", ["Anandpur"]),
        ("Malpura", ["LPU"]),
        ("Bilpur", ["LPU"]),
        ("NH-44 near Nagpur", ["NH 4"]),
    ],
)
def test_no_partial_word_matches(place, kw):
    assert place_matches(place, kw) is None


def test_multiword_keyword_and_whole_word():
    assert place_matches("Anandpur Sahib ke paas", ["Anandpur"]) == "Anandpur"
    assert place_matches("near LPU main gate", ["LPU"]) == "LPU"
    assert place_matches("New Delhi station", ["New Delhi"]) == "New Delhi"


def test_named_other_place_beats_gps_inside():
    """GPS inside the cancelled Bhakra circle must not attach a forward about Mukerian."""
    nangal = GeoPoint(lat=31.39, lng=76.37)
    assert match_chain(CHAINS, Hazard.DAM_RELEASE, "Mukerian", nangal, NOW) is None


def test_live_chain_beats_cancelled_one():
    from datetime import timedelta

    from app.schemas import AlertChain, MsgType

    dam = next(c for c in CHAINS if c.chain_id == "pb-bhakra-release")
    first = dam.messages[0].model_copy(
        update={
            "identifier": "NEW-1",
            "sent": NOW - timedelta(hours=2),
            "expires": NOW + timedelta(hours=5),
        }
    )
    active = AlertChain(chain_id="new-dam", messages=[first])
    assert first.msg_type is MsgType.ALERT
    m = match_chain(
        [dam, active], Hazard.DAM_RELEASE, "Nangal", GeoPoint(lat=31.25, lng=76.45), NOW
    )
    assert m and m.chain.chain_id == "new-dam" and m.live
