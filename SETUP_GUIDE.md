# CREO AI OS — Self-Host, GitHub, Own Firebase, Offline AI & Termux Setup Guide

This guide shows how to run **CREO AI OS** with your own **GitHub repository**, your own **Firebase Auth project**, your own **API keys & PostgreSQL database**, **Termux localhost phone control**, and a **free offline local AI model** on Android when you have no mobile data.

---

## 1. Sync / Push to Your GitHub Repository

1. In AI Studio, use the **GitHub** action button in chat (or workspace header) to connect and push this project to your own GitHub repo.
2. Clone it locally (or on a server/Render/Railway/VPS/Termux):
   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   cd <your-repo>
   npm install
   ```

---

## 2. Set Up Your Own Firebase Project (Google Sign-In + Workspace APIs)

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project.
2. Open **Build → Authentication → Sign-in method** and enable **Google**.
3. Open **Authentication → Settings → Authorized domains** and add:
   - `localhost`
   - `127.0.0.1`
   - Your deployed app domain (e.g., `your-creo.onrender.com`)
4. Register a **Web App** in **Project Settings → General**, then update your local copy of `src/lib/firebase.ts` (or wire `VITE_FIREBASE_*` env vars) with **your own** client `firebaseConfig`.
   - Do **not** commit server secrets or service account JSON files to GitHub.
5. *(Optional — for Gmail Manager, Drive, Calendar, Docs, Sheets)*:
   - In [Google Cloud Console](https://console.cloud.google.com/) for the same Firebase project, enable **Gmail API**, **Google Drive API**, **Google Sheets API**, **Google Docs API**, **Google Calendar API**, and **Google Tasks API**.
   - Configure the **OAuth consent screen** and add your Google email as a test user while in testing mode.

---

## 3. Configure Your Own API Keys & Database (`.env`)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your own server-side credentials in `.env` (never expose API keys in frontend `VITE_*` variables):
   - `GEMINI_API_KEY`: Your own key from Google AI Studio (`aistudio.google.com/apikey`).
   - `OPENROUTER_API_KEY`, `GITHUB_TOKEN`, `HF_TOKEN`, etc.: Optional — only add keys for integrations you want to use.
   - `APP_URL`: Your hosted app URL (e.g., `http://localhost:3000` or your HTTPS domain).
   - PostgreSQL connection (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, or `DATABASE_URL` per your host).
3. Build and run:
   ```bash
   npm run build
   npm start
   ```
   For development on Termux/laptop:
   ```bash
   npm run dev
   ```

> **Tip:** Never commit `.env` to GitHub — keep `.env` in `.gitignore`.

---

## 4. Control Your Android Phone via Localhost (`Termux`)

1. Install **Termux** and **Termux:API** from **F-Droid** (do not use the outdated Play Store build).
2. Inside Termux, install Python and Termux API bindings:
   ```bash
   pkg update && pkg install -y python termux-api
   ```
3. Copy `scripts/termux_bridge.py` onto your phone (or tap **Download Bridge Script** inside **CREO AI OS → Settings → Mobile & Offline**).
4. Generate a strong secret token and start the localhost bridge:
   ```bash
   export CREO_BRIDGE_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(24))')"
   echo "Token: $CREO_BRIDGE_TOKEN"

   # Required ONLY if opening CREO from your hosted HTTPS domain instead of localhost
   export CREO_ALLOWED_ORIGIN="https://your-creo-domain"

   python termux_bridge.py
   ```
5. Open **CREO AI OS → Settings → Mobile & Offline → Phone Control**:
   - Keep **Bridge URL** as `http://127.0.0.1:8787` (localhost only).
   - Paste your `CREO_BRIDGE_TOKEN` (kept in memory only).
   - Tap **Connect** to view battery level/Wi-Fi info and use quick controls.

### Security Built Into `termux_bridge.py`
- Binds strictly to `127.0.0.1:8787` (never `0.0.0.0`, unreachable from Wi-Fi/internet).
- Requires `CREO_BRIDGE_TOKEN` Bearer auth verified with constant-time `hmac.compare_digest`.
- Strict action allowlist with `subprocess.run(..., shell=False)` — zero arbitrary shell execution.
- CORS restricted to `localhost`, `127.0.0.1`, and your optional `CREO_ALLOWED_ORIGIN`.

### About Wi-Fi & Mobile Data Toggles on Android
- Modern **unrooted Android** blocks background apps from silently switching Mobile Data or Wi-Fi on/off.
- The bridge tries `svc wifi` / `svc data` first (works if your phone has **Root** or **Shizuku** privileges), and otherwise cleanly opens the native Android **Wi-Fi** or **Data Usage** Settings panel with one tap.
- Flashlight, Vibration, Volume, Brightness, TTS Speech, Notifications, Open App, Battery Status, and Dialer (after confirmation) work directly via `Termux:API`.

---

## 5. Free Local Offline AI Model in Termux (Zero Data Needed)

### Option A — Ollama (Recommended, Easiest)
```bash
pkg install -y ollama
OLLAMA_ORIGINS="*" ollama serve &
ollama pull qwen2.5:1.5b
```
Recommended free models (choose based on your phone RAM):
- **4 GB RAM:** `llama3.2:1b` (~1.3 GB) or `qwen2.5:1.5b` (~1.0 GB)
- **6–8 GB RAM:** `gemma2:2b` (~1.6 GB)
- **8+ GB RAM:** `phi3:mini` (~2.2 GB)

In **CREO AI OS → Settings → Mobile & Offline → Offline Local AI**:
- Endpoint URL: `http://127.0.0.1:11434/v1/chat/completions`
- Model: `qwen2.5:1.5b` (or whichever model you pulled)
- Tap **Test Local AI**, then chat directly from your phone even in Airplane Mode!

### Option B — `llama.cpp` Server (Lightweight Alternative)
```bash
./llama-server -m /sdcard/Download/your-model.gguf --host 127.0.0.1 --port 8080 --cors
```
Set Endpoint URL in CREO AI OS to `http://127.0.0.1:8080/v1/chat/completions`.

*(Note: Android Chrome allows HTTP calls to `http://127.0.0.1` from HTTPS pages as a secure loopback exception in most browsers. If your browser blocks mixed content, open CREO AI OS from `http://localhost:3000` running locally in Termux.)*

---

## 6. Running CREO AI OS 100% Offline on Mobile

1. **Once while online:** Open CREO AI OS in Chrome/Brave/Safari on your phone and tap **Install Mobile App** (or **Add to Home Screen**).
   - The service worker caches the app shell, icons, and `termux_bridge.py`.
   - Your last synced profile, workspaces, and agent roster are cached safely in `localStorage` (no OAuth tokens or secrets are stored).
2. **When mobile data is OFF:**
   - Launch the installed **CREO AI** app from your home screen — it opens immediately with an **Offline mode** banner.
   - Start `OLLAMA_ORIGINS="*" ollama serve` and `python termux_bridge.py` in Termux.
   - Use **Offline Local AI** to chat with zero internet, and **Phone Control** to launch apps, toggle flashlight, speak TTS, check battery, and open system panels.
3. **Optional — Run the entire CREO web app locally in Termux (zero cloud dependency):**
   ```bash
   cd ~/creo-ai-os
   npm run build && npm start
   ```
   Open `http://127.0.0.1:3000` on your phone browser.
