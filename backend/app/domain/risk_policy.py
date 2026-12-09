"""risk_policy: the deterministic table that decides what the user is told to do.

Inputs are verified facts only (derived chain state, official severity, flags).
Gemini output never reaches this function directly. Reasons are codes; the UI translates them.
Every decision carries `call_112="tel:112"`: no state can remove the emergency call.
"""

from app.schemas import Action, ChainState, RiskDecision, Severity, Verdict

VERDICT_FOR_STATE = {
    ChainState.ACTIVE: Verdict.OFFICIAL_ACTIVE,
    ChainState.UPDATED: Verdict.OFFICIAL_UPDATED,
    ChainState.CANCELLED: Verdict.OFFICIAL_CANCELLED,
    ChainState.EXPIRED: Verdict.OFFICIAL_EXPIRED,
    ChainState.UPCOMING: Verdict.OFFICIAL_UPCOMING,
}

URGENT_SEVERITIES = {Severity.EXTREME, Severity.SEVERE}
LIVE_VERDICTS = {Verdict.OFFICIAL_ACTIVE, Verdict.OFFICIAL_UPDATED, Verdict.OFFICIAL_UPCOMING}


def risk_policy(
    verdict: Verdict,
    severity: Severity | None = None,
    *,
    forward_pressure: bool = False,
    suspicious: bool = False,
    contradicts_official: bool = False,
) -> RiskDecision:
    """`contradicts_official`: the forward says a live official alert is lifted or over."""
    reasons: list[str] = []
    if verdict in LIVE_VERDICTS:
        action = Action.FOLLOW_OFFICIAL
        tone = "urgent" if severity in URGENT_SEVERITIES else "caution"
        reasons.append(verdict.value.lower())
        # An updated alert means the forward may carry stale instructions: share the card.
        forward_ok = verdict is Verdict.OFFICIAL_ACTIVE
        if not forward_ok:
            reasons.append("share_card_not_forward")
    elif verdict in (Verdict.OFFICIAL_CANCELLED, Verdict.OFFICIAL_EXPIRED):
        action, tone, forward_ok = Action.STAND_DOWN, "calm", False
        reasons += [verdict.value.lower(), "share_card_not_forward"]
    elif verdict is Verdict.NO_OFFICIAL_MATCH:
        action, tone, forward_ok = Action.DO_NOT_FORWARD, "caution", False
        reasons.append("no_official_match")
    else:  # CANNOT_CHECK: fail closed
        action, tone, forward_ok = Action.CALL_112_IF_DANGER, "caution", False
        reasons.append("cannot_check")

    if contradicts_official and verdict in LIVE_VERDICTS:
        # The alert is real and still in force; the forward tells people to drop their guard.
        # That is the most dangerous kind of rumour: strongest warning.
        action, tone, forward_ok = Action.DO_NOT_FORWARD, "urgent", False
        reasons.append("contradicts_active_alert")

    if forward_pressure:
        reasons.append("forward_pressure")
    if suspicious:
        reasons.append("suspicious_text_ignored")
        forward_ok = False
    reasons.append("call_112_if_danger")
    return RiskDecision(action=action, tone=tone, share_ok=forward_ok, reasons=reasons)
