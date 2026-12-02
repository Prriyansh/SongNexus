"""
Builds the processed catalog the API serves.

Inputs
  --spotify  path to the Kaggle Spotify tracks CSV (dataset.csv)
  --genius   path to the Genius lyrics: a parquet file/folder or a CSV
             (or pass --hf to stream it from Hugging Face instead)

Options
  --no-fuzzy        only exact title + artist matches
  --no-embeddings   skip sentence embeddings (meaning then uses LSA)
  --embed-model     sentence transformer model (default all-MiniLM-L6-v2)

Pipeline
  1. Load Spotify tracks, clean, dedupe (same song appears under many genres).
  2. Build a match key for every Spotify track: normalized title + primary artist.
  3. Stream the huge Genius file in batches and keep ONLY rows that match, first by exact key,
     then by a close title or artist (3M+ lyrics rows never sit in memory at once).
  4. Run NLP on matched lyrics: sentiment, emotions, themes, structure,
     TF IDF vectors, LSA vectors and (optionally) sentence embeddings.
  5. Save features and vectors. Raw lyric text is discarded.
  6. Print and save a match report (how many songs matched across datasets).
"""
import argparse
import json
import re
import sys
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.sparse as sp
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

sys.path.insert(0, str(Path(__file__).parent / "backend"))
from nlp import analyze_lyrics  # noqa: E402
from text import artist_variants, norm_artist, norm_text  # noqa: E402,F401  (re-exported for tests)

ROOT = Path(__file__).parent
OUT = ROOT / "data" / "processed"

AUDIO_COLS = ["tempo", "energy", "danceability", "valence", "acousticness",
              "loudness", "speechiness", "instrumentalness", "liveness"]

DEFAULT_EMBED_MODEL = "all-MiniLM-L6-v2"

# New change: fuzzy string scoring (0 to 1) with rapidfuzz when installed, Python's difflib otherwise
def similarity_ratio(a, b):
    try:
        from rapidfuzz import fuzz
    except ImportError:
        return SequenceMatcher(None, a, b).ratio()
    return fuzz.ratio(a, b) / 100.0


# ---------------------------------------------------------------- matching keys
def make_key(title_n, artist_n):
    return f"{title_n}|{artist_n}"


# New change: rules for a fuzzy title match: same first letter, similar length, identical numbers
# ("Part 1" must not match "Part 2"), and at least 90% character similarity
def titles_close(a, b, threshold=0.9):
    if not a or not b or a[0] != b[0] or min(len(a), len(b)) < 4:
        return False
    if min(len(a), len(b)) / max(len(a), len(b)) < 0.75:
        return False
    if re.findall(r"\d+", a) != re.findall(r"\d+", b):
        return False
    return similarity_ratio(a, b) >= threshold


# New change: rule for a fuzzy artist match (catches lost accents, like "beyonc" vs "beyonce")
def artists_close(a, b, threshold=0.85):
    if not a or not b or a[0] != b[0] or min(len(a), len(b)) < 4:
        return False
    return similarity_ratio(a, b) >= threshold


# ---------------------------------------------------------------- loading
def load_spotify(path):
    df = pd.read_csv(path)
    df = df.drop(columns=[c for c in df.columns if c.startswith("Unnamed")], errors="ignore")
    need = ["track_id", "artists", "album_name", "track_name"] + AUDIO_COLS
    missing = [c for c in need if c not in df.columns]
    if missing:
        raise SystemExit(f"Spotify file is missing columns: {missing}")
    df = df.dropna(subset=["track_name", "artists"] + AUDIO_COLS).copy()
    df["title_n"] = df["track_name"].map(norm_text)
    df["artist_n"] = df["artists"].map(lambda a: norm_artist(a.split(";")[0]))  # New change: norm_artist
    # A title with nothing comparable left (punctuation only) keys on its own track, so different
    # songs are never merged as copies of one.
    df["match_key"] = [make_key(t, a) if t else f"#{i}" for t, a, i in zip(df.title_n, df.artist_n, df.track_id)]
    # The Kaggle file repeats one song once per genre. Keep the most popular copy.
    before = len(df)
    df = df.sort_values("popularity", ascending=False).drop_duplicates("match_key").reset_index(drop=True)
    print(f"Spotify: {before:,} rows -> {len(df):,} unique songs")
    return df


def iter_genius(path=None, hf=False, batch=200_000):
    """Yields DataFrames with columns title, artist, tag, year, lyrics."""
    cols = ["title", "artist", "tag", "year", "lyrics"]
    if hf:
        from datasets import load_dataset  # pip install datasets
        ds = load_dataset("theelderemo/genius-lyrics-cleaned", split="train", streaming=True)
        buf = []
        for row in ds:
            buf.append({c: row.get(c) for c in cols})
            if len(buf) >= batch:
                yield pd.DataFrame(buf)
                buf = []
        if buf:
            yield pd.DataFrame(buf)
        return
    p = Path(path)
    if p.suffix == ".csv":
        for chunk in pd.read_csv(p, chunksize=batch):
            yield chunk
        return
    import pyarrow.dataset as pads  # parquet file or folder of parquet shards
    dataset = pads.dataset(str(p), format="parquet")
    for rb in dataset.to_batches(columns=[c for c in cols if c in dataset.schema.names], batch_size=batch):
        yield rb.to_pandas()


# New change: matching runs three passes per Genius row: exact key, then a close artist name with the
# exact title, then a close title by the exact artist. An exact match always wins over a fuzzy one.
def match_lyrics(spotify, genius_iter, fuzzy=True):
    """Streams Genius, returns {spotify_row_index: (lyrics, genius_title, genius_artist, kind)}."""
    key_to_idx = {k: i for i, k in enumerate(spotify["match_key"])}
    title_set = set(spotify["title_n"])
    titles = spotify["title_n"].tolist()
    artists = [k.partition("|")[2] for k in spotify["match_key"]]   # "" for punctuation only titles
    title_to_rows, artist_to_rows = {}, {}
    for i, (t, a) in enumerate(zip(titles, artists)):
        title_to_rows.setdefault(t, []).append(i)
        artist_to_rows.setdefault(a, []).append(i)

    found = {}
    seen = 0

    def record(idx, lyr, title, artist, kind):
        old = found.get(idx)
        # keep the longest version if a song appears twice, but never replace an exact match with a fuzzy one
        if old is None or (old[3] != "exact" and kind == "exact") or (old[3] == kind and len(lyr) > len(old[0])):
            found[idx] = (lyr, title, artist, kind)

    for batch in genius_iter:
        seen += len(batch)
        batch = batch[batch["lyrics"].map(lambda x: isinstance(x, str))]
        batch = batch.assign(title_n=batch["title"].map(norm_text))
        has_title = batch["title_n"].isin(title_set) & batch["title_n"].ne("")   # cheap pre filter

        # The title exists in Spotify: try the exact key, then a close artist name.
        for title_n, artist, lyr, title in zip(batch.title_n[has_title], batch.artist[has_title],
                                               batch.lyrics[has_title], batch.title[has_title]):
            variants = artist_variants(artist)
            hit = next((key_to_idx[make_key(title_n, a)] for a in variants if make_key(title_n, a) in key_to_idx), None)
            if hit is not None:
                record(hit, lyr, title, artist, "exact")
            elif fuzzy:
                for idx in title_to_rows[title_n]:
                    if any(artists_close(a, artists[idx]) for a in variants):
                        record(idx, lyr, title, artist, "fuzzy_artist")
                        break

        # The title is new but the artist exists in Spotify: look for a close title by that artist.
        if fuzzy:
            rest = batch[~has_title]
            for title_n, artist, lyr, title in zip(rest.title_n, rest.artist, rest.lyrics, rest.title):
                for a in artist_variants(artist):
                    rows = artist_to_rows.get(a)
                    idx = next((r for r in rows if titles_close(title_n, titles[r])), None) if rows else None
                    if idx is not None:
                        record(idx, lyr, title, artist, "fuzzy_title")
                        break

        n_fuzzy = sum(v[3] != "exact" for v in found.values())
        print(f"  scanned {seen:,} Genius rows, matched {len(found):,} songs ({n_fuzzy:,} fuzzy)", end="\r")
    print()
    return found


# New change: turns each song's lyrics into one sentence embedding. Long lyrics are split into chunks the
# model can read (up to 4 chunks of 180 words), embedded, then averaged. Returns None if the sentence
# transformers package is missing, and meaning then uses LSA instead.
def embed_lyrics(texts, model_name=DEFAULT_EMBED_MODEL, max_words=180, max_chunks=4):
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        print("sentence-transformers is not installed, so meaning will use LSA "
              "(pip install sentence-transformers to use embeddings).")
        return None
    print(f"Embedding {len(texts):,} songs with {model_name} (the first run downloads the model)...")
    model = SentenceTransformer(model_name)
    chunks, owner = [], []
    for k, text in enumerate(texts):
        words = text.split()
        parts = [" ".join(words[s:s + max_words]) for s in range(0, len(words), max_words)][:max_chunks]
        for part in parts or [""]:
            chunks.append(part)
            owner.append(k)
    vecs = model.encode(chunks, batch_size=64, show_progress_bar=True,
                        normalize_embeddings=True, convert_to_numpy=True)
    out = np.zeros((len(texts), vecs.shape[1]), dtype="float32")
    np.add.at(out, np.array(owner), vecs)              # add up the chunk vectors of each song
    return normalize(out).astype("float32")            # then scale back to length 1


# ---------------------------------------------------------------- features
def build(spotify, found, n_components=100, out=OUT, embed_model=None):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    spotify = spotify.copy()
    spotify["lyric_row"] = -1
    spotify["lyrics_analysis"] = None

    rows, texts = [], []
    for idx, (lyr, *_) in found.items():
        feats, clean = analyze_lyrics(lyr)
        if feats["structure"]["words"] < 20:                      # too short to compare
            continue
        spotify.at[idx, "lyric_row"] = len(texts)
        spotify.at[idx, "lyrics_analysis"] = feats
        texts.append(clean)
        rows.append(idx)

    tfidf_path, lsa_path, emb_path = out / "tfidf.npz", out / "lsa.npy", out / "emb.npy"
    if texts:
        # TF IDF: weights words by how distinctive they are. Cosine similarity of
        # these vectors measures shared vocabulary.
        vec = TfidfVectorizer(stop_words="english", sublinear_tf=True, min_df=2 if len(texts) > 50 else 1,
                              max_df=0.6, max_features=30000)
        X = vec.fit_transform(texts)
        # LSA: compresses TF IDF into dense "topic" dimensions so songs about the
        # same thing score close even without identical words (semantic similarity).
        k = max(2, min(n_components, X.shape[0] - 1, X.shape[1] - 1))
        Z = TruncatedSVD(n_components=k, random_state=0).fit_transform(X)
        sp.save_npz(tfidf_path, normalize(X).tocsr())
        np.save(lsa_path, normalize(Z).astype("float32"))
        # New change: save sentence embeddings for meaning, and delete an old file when they were not
        # built this time, so the app never pairs embeddings with the wrong songs
        E = embed_lyrics(texts, embed_model) if embed_model else None
        if E is not None:
            np.save(emb_path, E)
        else:
            emb_path.unlink(missing_ok=True)
    else:
        for pth in (tfidf_path, lsa_path, emb_path):
            pth.unlink(missing_ok=True)

    # Robust scaling bounds for audio features (1st to 99th percentile)
    bounds = {c: [float(spotify[c].quantile(0.01)), float(spotify[c].quantile(0.99))] for c in AUDIO_COLS}
    keep = ["track_id", "track_name", "artists", "album_name", "popularity", "duration_ms", "explicit",
            "key", "mode", "time_signature", "track_genre", "lyric_row", "lyrics_analysis"] + AUDIO_COLS
    tracks = spotify[[c for c in keep if c in spotify.columns]]
    return tracks, bounds


def save(tracks, bounds, out=OUT):
    """Writes the catalog as Parquet (lyric features as JSON text) and the bounds as JSON."""
    out = Path(out)
    table = tracks.copy()
    table["lyrics_analysis"] = table["lyrics_analysis"].map(lambda f: json.dumps(f) if isinstance(f, dict) else None)
    table.to_parquet(out / "tracks.parquet", index=False)
    (out / "audio_bounds.json").write_text(json.dumps(bounds, indent=2))


# New change: `fuzzy` turns fuzzy matching on or off, and `embed_model` builds sentence embeddings
# (None skips them, which is what the tests use so they never download a model)
def prepare(spotify_path, genius_path=None, hf=False, out=OUT, fuzzy=True, embed_model=None):
    """Runs the whole pipeline into `out` and returns the match report."""
    spotify = load_spotify(spotify_path)
    print("Matching Genius lyrics (title + artist)...")
    found = match_lyrics(spotify, iter_genius(genius_path, hf), fuzzy=fuzzy)
    tracks, bounds = build(spotify, found, out=out, embed_model=embed_model)
    semantic_method = "embeddings" if (Path(out) / "emb.npy").exists() else "lsa"
    fuzzy_hits = [(i, v) for i, v in found.items() if v[3] != "exact"]

    n_total, n_lyr = len(tracks), int((tracks.lyric_row >= 0).sum())
    report = {
        "spotify_unique_songs": n_total,
        "matched_with_lyrics": n_lyr,
        "match_rate": round(n_lyr / n_total, 4) if n_total else 0,
        # New change: exact versus fuzzy match counts, the meaning method, and fuzzy examples to spot check
        "matched_exact": sum(v[3] == "exact" for v in found.values()),
        "matched_fuzzy": len(fuzzy_hits),
        "semantic_method": semantic_method,
        "fuzzy_examples": [{"spotify": f"{spotify.at[i, 'track_name']} | {spotify.at[i, 'artists']}",
                            "genius": f"{v[1]} | {v[2]}", "kind": v[3]} for i, v in fuzzy_hits[:25]],
        "unmatched_examples": spotify.loc[~spotify.index.isin(found.keys()), ["track_name", "artists"]]
                                      .head(15).to_dict("records"),
    }
    save(tracks, bounds, out)
    (Path(out) / "match_report.json").write_text(json.dumps(report, indent=2))
    print(f"Saved {n_total:,} songs. {n_lyr:,} have lyrics ({report['match_rate']:.1%} match rate; "
          f"{report['matched_exact']:,} exact, {report['matched_fuzzy']:,} fuzzy). Meaning uses {semantic_method}.")
    return report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spotify", required=True)
    ap.add_argument("--genius", help="parquet file/folder or CSV of Genius lyrics")
    ap.add_argument("--hf", action="store_true", help="stream Genius lyrics from Hugging Face")
    # New change: switches for the two new features (both are on by default from the command line)
    ap.add_argument("--no-fuzzy", action="store_true", help="exact title + artist matching only")
    ap.add_argument("--no-embeddings", action="store_true", help="use LSA instead of sentence embeddings")
    ap.add_argument("--embed-model", default=DEFAULT_EMBED_MODEL, help="sentence transformer model name")
    args = ap.parse_args()
    if not args.genius and not args.hf:
        ap.error("pass --genius PATH or --hf")

    prepare(args.spotify, args.genius, args.hf, fuzzy=not args.no_fuzzy,
            embed_model=None if args.no_embeddings else args.embed_model)


if __name__ == "__main__":
    main()
