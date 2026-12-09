"""CAP alert chains: derive the current truth of an alert from its message history.

A chain is the original `Alert` plus every `Update` and `Cancel` that references it.
Status is never stored. `derive_status` recomputes it from the messages and the clock, so an
UPDATE or CANCEL issued by the authority changes every card that points at the chain.
"""

from datetime import datetime

from app.schemas import AlertChain, CapMessage, ChainState, ChainStatus, HistoryEntry, MsgType


def in_force_at(msg: CapMessage) -> datetime:
    """When a message joins its chain: `effective_at` if pre-staged, else when it was sent."""
    return msg.effective_at or msg.sent


def _valid_messages(chain: AlertChain, now: datetime) -> tuple[list[CapMessage], set[str]]:
    """Walk messages in send order and keep only those that form a valid CAP chain.

    Rules: the first message must be an Alert; each later message must reference an earlier
    valid identifier; nothing is accepted after a Cancel; messages sent in the future, or not
    yet in force (`effective_at`), are ignored (clock skew or pre-staged messages).
    """
    ordered = sorted(chain.messages, key=in_force_at)
    valid: list[CapMessage] = []
    seen: set[str] = set()
    invalid: set[str] = set()
    for msg in ordered:
        if in_force_at(msg) > now:
            continue
        ok = (
            (not valid and msg.msg_type is MsgType.ALERT)
            or (
                bool(valid)
                and msg.msg_type is not MsgType.ALERT
                and msg.references in seen
                and valid[-1].msg_type is not MsgType.CANCEL
            )
        ) and msg.identifier not in seen
        if ok:
            valid.append(msg)
            seen.add(msg.identifier)
        else:
            invalid.add(msg.identifier)
    return valid, invalid


def derive_status(chain: AlertChain, now: datetime) -> ChainStatus | None:
    """Return what is officially true now, or None if the chain has no valid Alert yet."""
    valid, invalid = _valid_messages(chain, now)
    if not valid:
        return None
    latest = valid[-1]
    if latest.msg_type is MsgType.CANCEL:
        current = next(m for m in reversed(valid) if m.msg_type is not MsgType.CANCEL)
        state = ChainState.CANCELLED
    else:
        current = latest
        if now >= current.expires:
            state = ChainState.EXPIRED
        elif now < current.effective:
            state = ChainState.UPCOMING
        elif current.msg_type is MsgType.UPDATE:
            state = ChainState.UPDATED
        else:
            state = ChainState.ACTIVE
    changed_at = current.expires if state is ChainState.EXPIRED else in_force_at(latest)
    return ChainStatus(
        chain_id=chain.chain_id,
        state=state,
        current=current,
        cancel=latest if state is ChainState.CANCELLED else None,
        original=valid[0],
        version=len(valid),
        changed_at=changed_at,
        integrity_ok=not invalid,
        demo_sample=chain.demo_sample,
    )


def history(chain: AlertChain, now: datetime) -> list[HistoryEntry]:
    """Return the chain's messages in force by `now` as history entries."""
    valid, _ = _valid_messages(chain, now)
    valid_ids = {m.identifier for m in valid}
    return [
        HistoryEntry(
            identifier=m.identifier,
            msg_type=m.msg_type,
            sent=in_force_at(m),
            headline=m.headline,
            severity=m.severity,
            valid=m.identifier in valid_ids,
        )
        for m in sorted(chain.messages, key=in_force_at)
        if in_force_at(m) <= now
    ]
