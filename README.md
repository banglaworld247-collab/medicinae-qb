# Medicinae QB — Offline MBBS Question Bank PWA

**Medicinae QB** is a lightweight, installable Progressive Web App (PWA) built with **Vanilla HTML5, CSS3, and JavaScript** for reading MBBS **Pharmacology** and **Forensic Medicine** question banks offline.

## Quick Start (Lightweight Local Server)

Run any static HTTP server from this folder:

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/` in Chrome or Edge.

- **One-Click Demo Login:** Click **Demo Student Login (One-Click)** or sign in with `demo@medicinaeqb.bd` / `demo1234`.
- **Offline Testing:**
  1. Sign in while online and wait for the Service Worker to activate (`Settings` shows `Active (App Shell Cached)`).
  2. Open **Pharmacology** or **Forensic Medicine** (or **My Downloads**) and explicitly download chapters/subjects into **IndexedDB**.
  3. Enable Offline / Airplane mode (e.g. Chrome DevTools → Network → Offline), reload the page, search downloaded questions, open bookmarks, and read downloaded chapters without internet.

## Project Structure

- `index.html` — Semantic SPA shell and dialogs
- `manifest.json` — Installable PWA manifest
- `service-worker.js` — App-shell caching only (excludes `/data/*.json` so PWA install never auto-downloads question banks)
- `css/style.css`, `css/reader.css` — Responsive navy/medical-blue design system & reader styles
- `js/app.js` — Router, dashboard, subject view, downloads view, purchase placeholder, settings
- `js/auth.js` — Demo authentication (separated from production Supabase Auth)
- `js/database.js` — IndexedDB persistence (`subjects`, `chapters`, `bookmarks`, `preferences`)
- `js/offline.js` — Explicit chapter/subject download manager & progress tracking
- `js/reader.js` — Chapter reader, expand/collapse answers, font size, line spacing, watermark
- `js/search.js` — Offline IndexedDB search with safe DOM highlighting
- `js/bookmarks.js` — Persistent IndexedDB bookmarks
- `js/crypto-guard.js` — Web Crypto API (`AES-GCM`) & device ID helpers (no hardcoded keys)
- `js/supabase-client.js` — Integration-ready Supabase adapter stub
- `data/pharmacology.json`, `data/forensic.json` — Structured MBBS sample question banks
- `supabase/schema.sql`, `docs/SECURITY_AND_BACKEND.md` — Planned backend schema, RLS, and security architecture
