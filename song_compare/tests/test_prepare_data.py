import json

import pandas as pd

import prepare_data as prep


def test_norm_text_strips_features_versions_and_accents():
    assert prep.norm_text("Unholy (feat. Kim Petras)") == "unholy"
    assert prep.norm_text("Time - Remastered 2011") == "time"
    assert prep.norm_text("Tití Me Preguntó") == "titi me pregunto"
    assert prep.norm_text(None) == ""


def test_norm_text_keeps_letters_in_every_script():
    # Non-Latin titles keep their letters, so two different ones never look the same.
    assert prep.norm_text("봄날") == "봄날"
    assert prep.norm_text("夜に駆ける (feat. X)") == "夜に駆ける"
    assert prep.norm_text("夜に駆ける") != prep.norm_text("群青")
    # Accents go only from Latin letters; marks that are part of a letter elsewhere stay.
    assert prep.norm_text("がんばれ") == "がんばれ"
    assert prep.norm_text("Ça_va!") == "ca va"
    assert prep.norm_text("?!") == ""


def test_load_spotify_keeps_different_songs_whose_titles_are_all_punctuation(tmp_path):
    cols = prep.AUDIO_COLS
    rows = [
        {"track_id": tid, "artists": artist, "album_name": "A", "track_name": title, "popularity": pop, **{c: 0.5 for c in cols}}
        for tid, artist, title, pop in [
            ("a", "BTS", "봄날", 80), ("b", "BTS", "작은 것들을 위한 시", 70),
            ("c", "X", "?", 10), ("d", "Y", "!", 5), ("e", "BTS", "봄날", 1),
        ]
    ]
    path = tmp_path / "spotify.csv"
    pd.DataFrame(rows).to_csv(path, index=False)
    df = prep.load_spotify(path)
    # The two Hangul songs stay apart, the punctuation titles too, and only the true copy goes.
    assert sorted(df.track_id) == ["a", "b", "c", "d"]


def test_artist_variants_split_joint_credits():
    assert set(prep.artist_variants("Sam Smith & Kim Petras")) == {"sam smith kim petras", "sam smith", "kim petras"}
    assert prep.artist_variants(None) == []


def test_match_lyrics_matches_title_and_any_credited_artist():
    spotify = pd.DataFrame({"title_n": ["unholy", "other song"], "match_key": ["unholy|sam smith", "other song|someone"]})
    genius = pd.DataFrame({
        "title": ["Unholy", "Unholy", "Nope"],
        "artist": ["Sam Smith & Kim Petras", "Sam Smith", "Someone"],
        "lyrics": ["short", "a longer version of the lyrics", "x"],
    })
    found = prep.match_lyrics(spotify, iter([genius]))
    assert list(found) == [0]
    assert found[0][0] == "a longer version of the lyrics"  # keeps the longest copy


def test_prepare_writes_parquet_and_json_not_pickle(demo_dir):
    names = {p.name for p in demo_dir.iterdir()}
    assert {"tracks.parquet", "audio_bounds.json", "match_report.json", "tfidf.npz", "lsa.npy"} <= names
    assert not any(n.endswith((".pkl", ".joblib")) for n in names)
    report = json.loads((demo_dir / "match_report.json").read_text())
    assert 0 < report["match_rate"] <= 1
    assert report["matched_with_lyrics"] <= report["spotify_unique_songs"]


def test_prepare_never_stores_lyric_text(demo_dir):
    tracks = pd.read_parquet(demo_dir / "tracks.parquet")
    assert "lyrics" not in tracks.columns
    stored = " ".join(tracks["lyrics_analysis"].dropna())
    assert "whole world slows" not in stored  # a line from the demo lyrics


# New change: tests for the normalisation and fuzzy matching rules
def test_norm_text_drops_apostrophes_and_trailing_version_words():
    assert prep.norm_text("God's Plan") == prep.norm_text("Gods Plan") == "gods plan"
    assert prep.norm_text("Old Town Road Remix") == prep.norm_text("Old Town Road - Remix") == "old town road"
    assert prep.norm_text("Version") == "version"            # a title that is only the word stays
    assert prep.norm_artist("The Beatles") == prep.norm_artist("Beatles") == "beatles"


def test_fuzzy_rules_accept_small_typos_but_not_different_numbers():
    assert prep.titles_close("midnight hearts", "midnight heats")
    assert not prep.titles_close("midnight", "midnight hearts forever")   # lengths too different
    assert not prep.titles_close("song part 1", "song part 2")
    assert not prep.titles_close("love", "dove")             # first letter differs
    assert prep.artists_close("beyonc", "beyonce")
    assert not prep.artists_close("lil baby", "lil wayne")


def test_match_lyrics_uses_fuzzy_passes_and_prefers_exact_matches():
    spotify = pd.DataFrame({"title_n": ["drunk in love", "midnight hearts"],
                            "match_key": ["drunk in love|beyonce", "midnight hearts|mira vale"]})
    genius = pd.DataFrame({
        "title": ["Drunk in Love", "Midnight Heats", "Midnight Hearts"],
        "artist": ["Beyonc", "Mira Vale", "Mira Vale"],
        "lyrics": ["lost accent artist", "typo in the title, and longer than the exact one", "exact"],
    })
    extra = pd.DataFrame({"title": ["Drunk in Love", "Brand New Song", "Paper Skyline"],
                          "artist": ["Someone Else", "Nobody Known", "Mira Vale"],
                          "lyrics": ["same title, other artist", "unknown artist", "known artist, other title"]})
    genius = pd.concat([genius, extra], ignore_index=True)       # rows that must not match anything
    found = prep.match_lyrics(spotify, iter([genius]))
    assert set(found) == {0, 1}
    assert found[0][3] == "fuzzy_artist"
    assert found[1][0] == "exact" and found[1][3] == "exact"   # exact wins even though the fuzzy copy is longer
    assert list(prep.match_lyrics(spotify, iter([genius]), fuzzy=False)) == [1]


def test_report_counts_fuzzy_matches_and_tests_skip_embeddings(demo_dir):
    report = json.loads((demo_dir / "match_report.json").read_text())
    assert report["matched_exact"] + report["matched_fuzzy"] >= report["matched_with_lyrics"]
    assert report["matched_fuzzy"] > 0                         # the demo data has spelling differences
    assert report["semantic_method"] == "lsa" and not (demo_dir / "emb.npy").exists()


def test_embed_lyrics_falls_back_without_the_package(monkeypatch):
    import sys
    monkeypatch.setitem(sys.modules, "sentence_transformers", None)   # makes the import fail
    assert prep.embed_lyrics(["some words"]) is None


# New change: the scoring uses rapidfuzz when it is installed and difflib otherwise
def test_similarity_ratio_uses_rapidfuzz_or_difflib(monkeypatch):
    import sys
    import types
    fake = types.ModuleType("rapidfuzz")
    fake.fuzz = types.SimpleNamespace(ratio=lambda a, b: 50.0)
    monkeypatch.setitem(sys.modules, "rapidfuzz", fake)
    assert prep.similarity_ratio("abc", "abd") == 0.5
    monkeypatch.setitem(sys.modules, "rapidfuzz", None)              # makes the import fail
    assert prep.similarity_ratio("abcd", "abcd") == 1.0


# New change: with a sentence model available, prepare() writes one embedding per song with lyrics
def test_prepare_builds_embeddings_with_a_sentence_model(tmp_path, monkeypatch):
    import sys
    import types

    import numpy as np

    from catalog import Catalog
    from make_demo_data import write_demo

    class FakeModel:                     # stands in for SentenceTransformer, so nothing is downloaded
        def __init__(self, name):
            self.name = name

        def encode(self, texts, **kwargs):
            vecs = np.array([[len(t) % 7 + 1, t.count("love") + 1, 1.0] for t in texts], dtype="float32")
            return vecs / np.linalg.norm(vecs, axis=1, keepdims=True)

    fake = types.ModuleType("sentence_transformers")
    fake.SentenceTransformer = FakeModel
    monkeypatch.setitem(sys.modules, "sentence_transformers", fake)
    spotify_csv, genius_csv = write_demo(tmp_path / "raw")
    out = tmp_path / "processed"
    report = prep.prepare(spotify_csv, genius_csv, out=out, embed_model="fake-model")
    emb = np.load(out / "emb.npy")
    assert report["semantic_method"] == "embeddings"
    assert emb.shape == (report["matched_with_lyrics"], 3)
    assert np.allclose(np.linalg.norm(emb, axis=1), 1.0)
    assert Catalog(out).semantic_method == "embeddings"
