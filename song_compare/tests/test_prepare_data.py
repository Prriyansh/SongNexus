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
