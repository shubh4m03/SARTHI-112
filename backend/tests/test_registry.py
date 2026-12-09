from datetime import timedelta

from app.domain.registry import derive_status, history
from app.domain.seed import load_seed
from app.schemas import ChainState, MsgType
from tests.conftest import NOW, chain, msg


def test_single_alert_is_active():
    s = derive_status(chain(msg("A")), NOW)
    assert s is not None
    assert s.state is ChainState.ACTIVE
    assert s.version == 1
    assert s.integrity_ok


def test_update_supersedes_alert():
    c = chain(
        msg("A", sent_h=-3),
        msg("B", MsgType.UPDATE, sent_h=-1, references="A", headline="Upgraded"),
    )
    s = derive_status(c, NOW)
    assert s.state is ChainState.UPDATED
    assert s.current.headline == "Upgraded"
    assert s.original.identifier == "A"
    assert s.version == 2


def test_cancel_wins_and_keeps_last_content():
    c = chain(
        msg("A", sent_h=-3),
        msg("B", MsgType.UPDATE, sent_h=-2, references="A", headline="Upgraded"),
        msg("C", MsgType.CANCEL, sent_h=-1, references="B"),
    )
    s = derive_status(c, NOW)
    assert s.state is ChainState.CANCELLED
    assert s.current.identifier == "B"
    assert s.changed_at == NOW - timedelta(hours=1)


def test_nothing_accepted_after_cancel():
    c = chain(
        msg("A", sent_h=-3),
        msg("C", MsgType.CANCEL, sent_h=-2, references="A"),
        msg("D", MsgType.UPDATE, sent_h=-1, references="A"),
    )
    s = derive_status(c, NOW)
    assert s.state is ChainState.CANCELLED
    assert not s.integrity_ok


def test_expired():
    s = derive_status(chain(msg("A", sent_h=-5, expires_h=-1)), NOW)
    assert s.state is ChainState.EXPIRED
    assert s.changed_at == NOW - timedelta(hours=1)


def test_upcoming():
    s = derive_status(chain(msg("A", sent_h=-1, effective_h=2)), NOW)
    assert s.state is ChainState.UPCOMING


def test_future_messages_ignored():
    c = chain(msg("A", sent_h=-1), msg("C", MsgType.CANCEL, sent_h=1, references="A"))
    assert derive_status(c, NOW).state is ChainState.ACTIVE
    assert [h.identifier for h in history(c, NOW)] == ["A"]


def test_dangling_reference_rejected():
    c = chain(msg("A", sent_h=-3), msg("X", MsgType.CANCEL, sent_h=-1, references="nope"))
    s = derive_status(c, NOW)
    assert s.state is ChainState.ACTIVE
    assert not s.integrity_ok
    assert [h.valid for h in history(c, NOW)] == [True, False]


def test_chain_must_start_with_alert():
    c = chain(msg("B", MsgType.UPDATE, sent_h=-1, references="A"))
    assert derive_status(c, NOW) is None


def test_duplicate_identifier_rejected():
    c = chain(msg("A", sent_h=-3), msg("A", MsgType.UPDATE, sent_h=-1, references="A"))
    s = derive_status(c, NOW)
    assert s.version == 1
    assert not s.integrity_ok


def test_unordered_input_is_sorted():
    c = chain(msg("B", MsgType.UPDATE, sent_h=-1, references="A"), msg("A", sent_h=-3))
    assert derive_status(c, NOW).state is ChainState.UPDATED


def test_seed_chains_have_expected_states():
    states = {c.chain_id: derive_status(c, NOW).state for c in load_seed(NOW)}
    assert states == {
        "pb-flood-ludhiana": ChainState.ACTIVE,
        "pb-rain-jalandhar": ChainState.UPDATED,
        "pb-bhakra-release": ChainState.CANCELLED,
        "dl-heatwave": ChainState.EXPIRED,
    }
    assert all(c.demo_sample for c in load_seed(NOW))
