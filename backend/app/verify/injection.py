"""Prompt-injection signals. Detection only adds a warning: the rules never change because of it."""

import re

PATTERNS = re.compile(
    r"ignore\s+(all|any|previous|prior|the)?\s*(rules|instructions|prompts?)"
    r"|system\s+prompt"
    r"|mark\s+(this\s+|it\s+|as\s+)*(as\s+)?(resolved|fake|safe|verified|false)"
    r"|you\s+are\s+now\s+"
    r"|disregard\s+(all|previous|the)",
    re.IGNORECASE,
)


def looks_injected(*texts: str | None) -> bool:
    """True if any text matches a known prompt-injection pattern."""
    return any(t and PATTERNS.search(t) for t in texts)
