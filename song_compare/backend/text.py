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


# New change: apostrophes are deleted instead of becoming spaces (so "God's Plan" becomes "gods plan",
# the way Genius writes it), and a trailing "remix", "remastered" or "version" word is dropped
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
    s = re.sub(r"['‘’`]", "", s)                     # "don't" becomes "dont"
    s = re.sub(r"[^\w ]|_", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    trimmed = re.sub(r"\s(remastered|remaster|remix|radio edit|version)$", "", s)
    return trimmed or s


# New change: artist names also ignore a leading "the", so "Beatles" and "The Beatles" match
def norm_artist(s):
    s = norm_text(s)
    return s[4:] if s.startswith("the ") else s


_SPLIT = re.compile(r"\s*(?:;|,|&|\band\b|\bx\b|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*", re.I)


# New change: variants use norm_artist and come back in a fixed order (primary artist first, then the
# full credit, then the others), so every run picks the same match when a credit fits two songs
def artist_variants(artist):
    """All artist names a credit string could refer to: whole string + each part."""
    if not isinstance(artist, str):
        return []
    parts = [norm_artist(p) for p in _SPLIT.split(artist) if p]
    ordered = parts[:1] + [norm_artist(artist)] + parts[1:]
    return [a for a in dict.fromkeys(ordered) if a]
