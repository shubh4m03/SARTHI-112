"""Cross-cutting guarantees: the call action, secrets hygiene, priority rules."""

import re
import subprocess
from pathlib import Path

import pytest

from app.rules.card import priority
from app.schemas import IncidentCard, Priority, RiskDecision, Status, VerificationCheck

ROOT = Path(__file__).resolve().parents[2]


def test_call_112_is_a_constant_of_every_decision_model():
    """No API model can carry a value that hides or changes the call action."""
    for model in (RiskDecision, IncidentCard):
        field = model.model_fields["call_112"]
        assert field.default == "tel:112"
        assert str(field.annotation) == "typing.Literal['tel:112']"


def test_error_responses_point_to_112(client):
    from app.security import limiter

    r = client.get("/api/nope")
    assert r.status_code == 404
    # Rate-limit and 500 messages tell the user to call 112 directly.
    import app.main as main_module

    src = Path(main_module.__file__).read_text(encoding="utf-8")
    assert src.count("Call 112 directly") >= 2
    assert limiter is not None


def _check(field: str, value: str, status: Status = Status.UNCONFIRMED, grounded: bool = True):
    return VerificationCheck(
        field=field,
        claim=value,
        status=status,
        reason="",
        evidence={"value": value, "grounded": grounded},
    )


@pytest.mark.parametrize(
    ("checks", "expected"),
    [
        ([_check("incident_type", "BUILDING_COLLAPSE")], Priority.CRITICAL),
        (
            [
                _check("incident_type", "MEDICAL"),
                _check("condition:NOT_BREATHING", "NOT_BREATHING"),
            ],
            Priority.CRITICAL,
        ),
        (
            [_check("incident_type", "OTHER"), _check("hazard:PERSON_IN_WATER", "PERSON_IN_WATER")],
            Priority.CRITICAL,
        ),
        ([_check("incident_type", "FIRE")], Priority.HIGH),
        ([_check("incident_type", "MEDICAL"), _check("condition:BURNS", "BURNS")], Priority.HIGH),
        ([_check("incident_type", "MEDICAL")], Priority.MEDIUM),
        (
            [
                _check("incident_type", "MEDICAL"),
                _check("condition:TRAPPED", "TRAPPED", grounded=False),
            ],
            Priority.MEDIUM,
        ),
        ([_check("incident_type", "FIRE", grounded=False)], Priority.MEDIUM),
        ([_check("incident_type", "FIRE", Status.USER_CONFIRMED, grounded=False)], Priority.HIGH),
    ],
)
def test_priority_table(checks, expected):
    assert priority(checks) is expected


SECRET_PATTERNS = re.compile(
    r"AIza[0-9A-Za-z_\-]{35}"  # Google API key
    r"|-----BEGIN (RSA |EC )?PRIVATE KEY-----"
    r"|\"private_key\":\s*\""
    r"|gh[pousr]_[0-9A-Za-z]{36}"
)


def test_no_secrets_in_tracked_files():
    try:
        out = subprocess.run(
            ["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True, timeout=20
        ).stdout
    except (OSError, subprocess.SubprocessError):
        pytest.skip("git not available")
    hits = []
    for rel in out.splitlines():
        path = ROOT / rel
        if path.suffix in {".png", ".jpg", ".woff2", ".ico"} or not path.is_file():
            continue
        if SECRET_PATTERNS.search(path.read_text(encoding="utf-8", errors="ignore")):
            hits.append(rel)
    assert hits == []
