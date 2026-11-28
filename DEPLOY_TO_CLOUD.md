# ZeroInk — Free Cloud HTTPS Deploy Guide (iPhone + 4G/5G Ready)

Deploy **ZeroInk** once to get a permanent **`https://...`** URL that works on any iPhone, Android, or laptop on 4G/5G — even when your Mac is turned off!

## Option A: Free Deploy on Render.com (Recommended — 2 Minutes)
1. Create a free repository on **GitHub.com** and upload all files from this folder (note: `data/` is safely ignored by `.gitignore` so private photos stay local).
2. Go to **[render.com](https://render.com)** → Sign in with GitHub → click **New +** → **Blueprint** (or **Web Service**).
3. Select your ZeroInk GitHub repository.
   - `render.yaml` automatically configures:
     - **Runtime:** Python 3
     - **Build Command:** `python3 -m py_compile server.py db.py validators.py sheet_parser.py export_zip.py`
     - **Start Command:** `python3 server.py`
     - **Health Check:** `/api/health`
     - **Plan:** Free
4. Click **Apply / Create Web Service** and wait ~1 minute until status turns **Live**.
5. Render gives you a permanent HTTPS link like **`https://zeroink-studio.onrender.com`**.

## Install on iPhone (App Icon on Home Screen)
1. Open **`https://zeroink-studio.onrender.com`** in **iPhone Safari**.
2. Tap the **Share (⬆️)** button → **Add to Home Screen** → **Add**.
3. Open **ZeroInk** directly from your iPhone Home Screen!
   - Full **Live Camera** works cleanly over HTTPS!
   - Share Form Links (`https://zeroink-studio.onrender.com/form/...`) work on anyone's phone over 4G/5G!
   - Export full studio backups anytime via **Settings (`⚙️`) → Export Studio Backup (.json)**.

## Option B: Railway / Fly.io / Any Cloud Host
- `Procfile` (`web: python3 server.py`) and `Dockerfile` (with `ZEROINK_DATA_DIR=/app/data`) are also included so you can deploy to Railway, Fly.io, Koyeb, or Google Cloud Run with zero code changes.
