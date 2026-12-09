"""Quote grounding: the anti-hallucination check.

A value extracted by Gemini counts only if its quote really appears in the user's own words.
Works for Latin, Devanagari and Gurmukhi text.
"""

import unicodedata

from rapidfuzz import fuzz

FUZZY_THRESHOLD = 92


def normalize(text: str) -> str:
    """NFKC, casefold, punctuation to spaces, collapse whitespace.

    Letters (L), numbers (N) and combining marks (M) are kept. Marks matter: Devanagari and
    Gurmukhi vowel signs and viramas are category M, and dropping them would change words.
    """
    text = unicodedata.normalize("NFKC", text).casefold()
    kept = (ch if unicodedata.category(ch)[0] in "LNM" else " " for ch in text)
    return " ".join("".join(kept).split())


def is_grounded(quote: str | None, source_text: str) -> bool:
    """True when the quote is a substring of the source, or a near-exact fuzzy match."""
    if not quote:
        return False
    q = normalize(quote)
    s = normalize(source_text)
    if not q or not s:
        return False
    if q in s:
        return True
    if len(q) < 4:  # too short for fuzzy matching to mean anything
        return False
    return fuzz.partial_ratio(q, s) >= FUZZY_THRESHOLD
