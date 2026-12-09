import pytest

from app.verify.grounding import is_grounded, normalize

REPORT = (
    "Truck hit a bike near LPU main gate, do log ghayal hain, ek aadmi road pe pada hai, "
    "khoon nikal raha hai, gaadiyan abhi bhi chal rahi hain"
)


@pytest.mark.parametrize(
    "quote",
    ["near LPU main gate", "DO LOG GHAYAL HAIN", "khoon nikal raha hai!", "khoon nikl raha hai"],
)
def test_grounded_exact_case_punct_fuzzy(quote):
    assert is_grounded(quote, REPORT)


@pytest.mark.parametrize("quote", ["three people injured", "fire spreading", None, "", "teen log"])
def test_not_grounded(quote):
    assert not is_grounded(quote, REPORT)


def test_devanagari():
    text = "लुधियाना में सतलुज का पानी बढ़ रहा है, दो लोग फँसे हैं।"
    assert is_grounded("दो लोग फँसे हैं", text)
    assert is_grounded("सतलुज का पानी", text)
    assert not is_grounded("तीन लोग", text)


def test_gurmukhi():
    text = "ਲੁਧਿਆਣਾ ਵਿੱਚ ਹੜ੍ਹ ਆ ਗਿਆ ਹੈ, ਦੋ ਲੋਕ ਜ਼ਖਮੀ ਹਨ"
    assert is_grounded("ਦੋ ਲੋਕ ਜ਼ਖਮੀ", text)
    assert not is_grounded("ਤਿੰਨ ਲੋਕ", text)


def test_normalize_keeps_matras():
    assert normalize("फँसे!") == "फँसे"
    assert normalize("  Hello,   WORLD ") == "hello world"
