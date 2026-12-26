# CREO AI OS — Using Another Gmail & Google Workspace Setup Guide

This guide covers **both ways** to use another Gmail account (e.g., `mukilkarkimail@gmail.com` or any second Google account) and its **Google Workspace** (Gmail, Drive, Docs, Sheets, Calendar, Meet, Tasks) with **CREO AI OS**.

---

## Option 1 — Quickest: Use Another Gmail Inside the Existing App

Every Gmail account that signs in automatically gets its **own isolated** Personal & Business workspaces, 17 AI agents, chats, memories, tasks, and Gmail Manager settings.

### Step 1 — Allow the Other Gmail in Google Cloud (if in Testing Mode)
If Google blocks the second account with *"Access blocked: app has not completed the Google verification process"*:
1. Sign in to [Google Cloud Console](https://console.cloud.google.com/auth/audience?project=gen-lang-client-0785006870) using the **owner account** of your Firebase project (`gen-lang-client-0785006870`).
2. Go to **Google Auth Platform → Audience** (or **APIs & Services → OAuth consent screen**).
3. Scroll to **Test users** and click **+ ADD USERS**.
4. Enter the other Gmail address (e.g., `mukilkarkimail@gmail.com`) and click **Save**.

### Step 2 — Sign In & Connect Google Workspace on the Other Account
1. Open **CREO AI OS** (if signed into your old account, go to **Settings → Sign out**).
2. Click **Continue with Google** and pick the **other Gmail account**.
   - *(Basic sign-in only asks for profile/email so login always succeeds smoothly.)*
3. Once inside the app, open **Integrations** (or **Automations → Gmail Manager**).
4. Click **Connect Google Workspace**.
5. Pick that **same other Gmail account**, review the permissions, and click **Continue / Allow**.
   - *(If you see "Google hasn't verified this app", click **Advanced → Go to CREO AI OS (unsafe)** — normal for personal Testing-mode apps.)*
6. Your other Gmail's **Gmail, Calendar, Drive, Docs, Sheets, Meet, and Tasks** are now live in that account's session!

> **Note:** Google Workspace access tokens are kept **in memory only** for security — after refreshing the page or signing back in, click **Connect Google Workspace** once to re-authorize.

---

## Option 2 — Full Setup: Use the Other Gmail's OWN Firebase & Google Cloud Project (Recommended for Render / GitHub)

Use this option when you want that second Gmail account to **completely own** its own Firebase Auth, OAuth client, and Google Workspace APIs (for example when deploying from GitHub to Render).

> **Important:** Every field in `firebase-applet-config.json` **must come from the SAME Firebase/Google Cloud project**. Mixing `projectId` from one project with a cached token or `oAuthClientId` from another causes `incorrect "aud"` / `auth/argument-error`.

### Step 1 — Create the Firebase Project Under the Other Gmail
1. Open [Firebase Console](https://console.firebase.google.com/) signed in as the **other Gmail account**.
2. Click **Add project**, name it (e.g., `creo-ai-os-alt`), and finish creation.
3. Go to **Build → Authentication → Get started → Sign-in method**.
4. Enable **Google**, select a support email (that other Gmail), and click **Save**.
5. Go to **Authentication → Settings → Authorized domains** and add **every domain** where you open the app (no `https://` and no trailing slash):
   - `localhost`
   - `127.0.0.1`
   - Your Render domain (e.g., `your-creo-app.onrender.com`)

### Step 2 — Enable All Google Workspace APIs
1. Open [Google Cloud Console](https://console.cloud.google.com/) using that **same other Gmail** and select the **exact same Firebase project** you created in Step 1.
2. Go to **APIs & Services → Library** and **Enable** all of these APIs:
   - **Gmail API**
   - **Google Drive API**
   - **Google Sheets API**
   - **Google Docs API**
   - **Google Calendar API**
   - **Google Tasks API**
   - **Google Meet REST API** *(for creating/listing Meet spaces)*

### Step 3 — Configure the OAuth Consent Screen & Scopes
1. In Google Cloud Console, go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform**).
2. Choose **External** (for personal `@gmail.com` accounts).
3. Fill in:
   - **App name:** `CREO AI OS`
   - **User support email:** your other Gmail
   - **Developer contact email:** your other Gmail
4. Under **Data Access / Scopes**, add these **exact 9 scopes** used by `src/lib/firebase.ts`:
   ```text
   https://www.googleapis.com/auth/gmail.readonly
   https://www.googleapis.com/auth/gmail.send
   https://www.googleapis.com/auth/calendar.events
   https://www.googleapis.com/auth/drive.readonly
   https://www.googleapis.com/auth/drive.file
   https://www.googleapis.com/auth/meetings.space.created
   https://www.googleapis.com/auth/meetings.space.readonly
   https://www.googleapis.com/auth/tasks
   https://www.googleapis.com/auth/tasks.readonly
   ```
5. Under **Audience / Test users**, click **+ ADD USERS** and add:
   - Your other Gmail address (e.g., `mukilkarkimail@gmail.com`)
   - Any other Gmail accounts you want to allow to connect Workspace

### Step 4 — Get the Matching Web Config & OAuth Client ID
1. In **Firebase Console → Project Settings → General → Your apps**, click the **Web (`</>`)** icon to register a web app and copy your config values:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `storageBucket`
   - `messagingSenderId`
   - `appId`
   - `measurementId` (optional, can be `""`)
2. In **Google Cloud Console → APIs & Services → Credentials**, find the auto-created **Web client** under *OAuth 2.0 Client IDs* (created when you enabled Google Sign-In in Firebase).
   - Copy its **Client ID** (ends in `.apps.googleusercontent.com`).
   - Verify **Authorized JavaScript origins** includes:
     - `http://localhost:3000`
     - `https://your-creo-app.onrender.com`
   - Verify **Authorized redirect URIs** includes:
     - `https://<YOUR-PROJECT-ID>.firebaseapp.com/__/auth/handler`

### Step 5 — Update Your GitHub Repo / Render Config (Cleanly!)
You can configure your own project on Render/GitHub in **either** of two ways:

**Way A — Render Environment Variables (Recommended — no repo conflict):**
In **Render → Your Service → Environment**, set **all** of these values from your new Firebase/Google Cloud project (the app automatically overrides `firebase-applet-config.json` only when all four required `VITE_FIREBASE_*` keys are set, preventing mixed projects):

```text
FIREBASE_PROJECT_ID=YOUR-PROJECT-ID
VITE_FIREBASE_PROJECT_ID=YOUR-PROJECT-ID
VITE_FIREBASE_APP_ID=YOUR-APP-ID
VITE_FIREBASE_API_KEY=YOUR-API-KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR-PROJECT-ID.firebaseapp.com
VITE_FIREBASE_STORAGE_BUCKET=YOUR-PROJECT-ID.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=YOUR-SENDER-ID
VITE_FIREBASE_MEASUREMENT_ID=
VITE_FIREBASE_OAUTH_CLIENT_ID=YOUR-SENDER-ID-XXXX.apps.googleusercontent.com
```

**Way B — Edit `firebase-applet-config.json` in your own GitHub repo:**
Do **not** leave mismatched values from the old project — make sure the JSON has valid commas:

```json
{
  "projectId": "YOUR-PROJECT-ID",
  "appId": "YOUR-APP-ID",
  "apiKey": "YOUR-API-KEY",
  "authDomain": "YOUR-PROJECT-ID.firebaseapp.com",
  "storageBucket": "YOUR-PROJECT-ID.firebasestorage.app",
  "messagingSenderId": "YOUR-SENDER-ID",
  "measurementId": "",
  "oAuthClientId": "YOUR-SENDER-ID-XXXX.apps.googleusercontent.com",
  "recaptchaSiteKey": ""
}
```

And in **Render → Your Service → Environment**, set your server-side variables:
- `GEMINI_API_KEY` — Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)
- `APP_URL` — `https://your-creo-app.onrender.com`
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — your PostgreSQL database credentials

Commit & push to GitHub (and trigger a manual deploy if you used Way A) so Render rebuilds with the new `VITE_FIREBASE_*` values.

### Step 6 — Clear Old Cached Session & Test
1. If you previously logged into the old Firebase project in the same browser, sign out or clear site data for your app URL (removes any stale cached ID token).
2. Open your app URL → click **Continue with Google** → pick the other Gmail.
   - On mobile, if pop-ups are blocked, tap **Pop-up blocked on mobile? Sign in with redirect**.
3. Open **Integrations** → click **Connect Google Workspace** → allow access.
4. Test with **Automations → Gmail Manager (12pm & 6pm)** or **Integrations → Gmail / Drive / Calendar**.

---

## Troubleshooting

| Error | Why It Happens | Exact Fix |
| --- | --- | --- |
| `Access blocked: app has not completed the Google verification process` | Gmail isn't listed as a Test User while OAuth app is in Testing mode | Add that Gmail under **OAuth consent screen → Test users** |
| `auth/unauthorized-domain` | App URL isn't allowed in Firebase Auth | Add exact hostname (no `https://`) under **Firebase Auth → Settings → Authorized domains** |
| `incorrect "aud" (audience) claim` | Frontend & backend project IDs don't match, OR browser holds a cached token from the old Firebase project | Sign out / clear site data in browser and confirm `projectId` in `firebase-applet-config.json` matches everywhere |
| `oAuthClientId` mismatch / Workspace token fails | `oAuthClientId` belongs to a different project number than `messagingSenderId` | Copy the Web OAuth Client ID from the **same** Google Cloud project (`Credentials → OAuth 2.0 Client IDs`) |
| `Gmail / Drive / Calendar API has not been used in project ...` | API not enabled in Google Cloud Console | Enable that API under **APIs & Services → Library** |
| `auth/popup-blocked` on mobile or preview iframe | Browser blocks popup windows inside iframes or mobile tabs | Use **Open in new tab** (in preview) or **Sign in with redirect** (on standalone mobile browser) |
| Gmail Manager stops after page refresh | Workspace OAuth token is intentionally stored in memory only | Open **Integrations** or **Gmail Manager** and click **Connect Google Workspace** to refresh the live session token |
