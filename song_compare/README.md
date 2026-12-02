# Song Compare (sound & lyrics)

Compares two songs on how they sound (Spotify audio features), their structure, shared credits
and their lyrics (sentiment, themes, meaning), and finds more songs that sound alike. A Python
(Flask) API built by Ishita. Its analysis is the main part of the two-song comparison in
the main app (how alike the songs are, sound profile, structure, lyrics, similar songs), and
the song pickers search its library. It also serves a separate **Sound & Lyrics** page at
<http://localhost:5050> with its original song pickers and comparison layout. The main app's
sidebar links here; this page's sidebar links back to About Me and Compare. Set `NEXUS_URL`
on the Flask service to change the main app address (default `http://localhost:3000`).

## Run it

Needs Python 3.12. The processed catalog (79,420 songs, 21,305 with lyric analysis) is in
`data/processed/`, so no downloads are needed to run it.

```bash
cd song_compare
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python backend/app.py
```

`requirements.txt` is what the API needs to run. To rebuild the data, install
`requirements-prepare.txt`; for the tests, `requirements-dev.txt`.

It listens on <http://localhost:5050> (port 5000 is avoided because macOS uses it for AirPlay;
set `PORT` to use another). Then run the main app (`npm run dev` at the repository root) and
compare two songs in Compare. The main app finds this service at `SONG_COMPARE_URL`, which
defaults to `http://localhost:5050` in development. Without it, Compare says
the sound analysis isn't available.

## Deploy on Vercel

It runs as its own Vercel project from this repository: create a project with **Root Directory**
`song_compare`. Vercel detects Flask, installs `requirements.txt` (runtime packages only, about
364 MB) and serves `index.py` with the committed catalog (26 MB), under the 500 MB function
limit. Then set `SONG_COMPARE_URL` in the main Song Nexus project to this project's URL.

## API

| Route | Returns |
| --- | --- |
| `GET /api/stats` | catalog size and lyric match rate |
| `GET /api/search?q=&limit=` | songs by title or artist (`limit` 1–25) |
| `GET /api/match?title=&artist=` | the dataset's version of a named song (how Compare maps MusicBrainz songs) |
| `GET /api/compare?a=&b=&w_audio=` | full comparison; `w_audio` (0–1) weights sound vs lyrics |
| `GET /api/similar/<id>?k=` | songs that sound most alike (`k` 1–30) |

Bad parameters get a JSON 400; unknown ids a 404; missing data a 503.

## Rebuild the data (optional)

1. Spotify tracks (BSD licence): download `dataset.csv` from
   [Hugging Face](https://huggingface.co/datasets/maharshipandya/spotify-tracks-dataset) or
   [Kaggle](https://www.kaggle.com/datasets/maharshipandya/-spotify-tracks-dataset) into
   `data/raw/` (that folder is git-ignored; don't commit datasets).
2. Lyrics: [Genius lyrics on Hugging Face](https://huggingface.co/datasets/theelderemo/genius-lyrics-cleaned).
   Either download the parquet files into `data/raw/genius/`, or stream them with `--hf`
   (`pip install datasets` first).
3. Install `pip install -r requirements-prepare.txt`, then build:

```bash
python prepare_data.py --spotify data/raw/dataset.csv --genius data/raw/genius
# or: python prepare_data.py --spotify data/raw/dataset.csv --hf
```

It writes `tracks.parquet`, `audio_bounds.json`, `tfidf.npz`, `lsa.npy`, `emb.npy` and
`match_report.json` to `data/processed/`.

**Fuzzy matching.** After the exact title and artist match, a song also matches when the title or
the artist is spelled slightly differently ("God's Plan" vs "Gods Plan", "Beyoncé" vs "Beyonc",
a missing letter). An exact match always wins. `match_report.json` lists `matched_exact`,
`matched_fuzzy` and `fuzzy_examples` to spot check. `--no-fuzzy` turns it off.

**Sentence embeddings.** The meaning part of the lyric score uses a pretrained sentence
transformer (`all-MiniLM-L6-v2`) instead of LSA when `emb.npy` exists. Building it needs
`pip install sentence-transformers` (it installs PyTorch and downloads the model, about 90 MB, on
the first run) and takes a few extra minutes. Without it, or with `--no-embeddings`, meaning uses
LSA as before. Serving only loads `emb.npy` with NumPy, so the runtime requirements don't change
(the file adds about 33 MB to the deployed bundle).

**No data?** `python make_demo_data.py` writes a small made-up dataset to `data/raw/`; build it
with `python prepare_data.py --spotify data/raw/demo_spotify.csv --genius data/raw/demo_genius.csv`.

## Lyrics and copyright

Lyric text is only held in memory while `prepare_data.py` runs. What's saved and served is
derived numbers (sentiment, themes, structure, vectors); the text is never stored or shown.
Lyrics remain copyrighted by their owners.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest --cov   # fails below 100% coverage
```

The tests build a small catalog from the demo data, so they need no downloads. CI runs them on
every push and pull request.
