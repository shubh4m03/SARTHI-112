"""The visible SIMULATED label for demo content.

Every seeded title, headline and instruction goes through `simulated()` so no demo item can
reach a screen looking like a real notice.
"""

PREFIX = "SIMULATED: "


def simulated(text: str) -> str:
    """Prefix `text` with "SIMULATED: ".

    Idempotent: an existing prefix (any case, with or without the colon spacing) is
    normalised, never doubled.
    """
    body = text.strip()
    head = body[: len("SIMULATED")]
    if head.upper() == "SIMULATED":
        rest = body[len("SIMULATED") :].lstrip()
        if rest.startswith(":"):
            rest = rest[1:].lstrip()
            return PREFIX + rest
    return PREFIX + body


def is_simulated(text: str) -> bool:
    """Return True if `text` already starts with the exact "SIMULATED: " prefix."""
    return text.startswith(PREFIX)
