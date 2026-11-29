"""Title and artist normalisation, shared by data preparation and the catalog's song lookup."""
import re
import unicodedata

# Letters below this are Latin (with IPA), where an accent can go: é → e, ñ → n. Marks on other
# scripts (Japanese dakuten, Devanagari vowel signs) are part of the letter and stay.
_LATIN_END = "ɐ"


def _without_accents(s):
    out = []
    for c in unicodedata.normalize("NFKD", s):
        if unicodedata.combining(c) and out and out[-1] < _LATIN_END:
            continue
        out.append(c)
    return unicodedata.normalize("NFC", "".join(out))


def norm_text(s):
    """lowercase, strip accents, drop (feat...), [..], 'remastered' tails and punctuation.

    Letters in every script are kept, so "봄날" and "夜に駆ける" stay themselves rather than
    becoming "" (which would make every such title look the same).
    """
    if not isinstance(s, str):
        return ""
    s = _without_accents(s).lower()
    s = re.sub(r"[\(\[].*?[\)\]]", " ", s)                       # (feat. X), [Live]
    s = re.sub(r"\s[-]\s(remaster|live|mono|stereo|single|radio|version|edit|remix).*$", " ", s)
    s = re.sub(r"\b(feat|ft|featuring)\.?\b.*$", " ", s)
    s = re.sub(r"[^\w ]|_", " ", s)
    return re.sub(r"\s+", " ", s).strip()


_SPLIT = re.compile(r"\s*(?:;|,|&|\band\b|\bx\b|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*", re.I)


def artist_variants(artist):
    """All artist names a credit string could refer to: whole string + each part."""
    if not isinstance(artist, str):
        return []
    parts = [p for p in _SPLIT.split(artist) if p]
    out = {norm_text(artist)} | {norm_text(p) for p in parts}
    return [a for a in out if a]
