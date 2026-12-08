# BELIVER — Strategic Study Studio (Web + Native Android APK)

BELIVER is a local-first academic workspace combining **Today's Brief**, **Syllabus Matrix**, **Resource Library**, **Canvas Studies** (fluid/floating/split multi-window workspace with persistent YouTube & Google Drive sessions), **Smart Notes** (rich editing, Mermaid diagrams, KaTeX math, inline sketching, A4 Drafting Studio, Text-to-Speech), **Study Studio** (Active Recall Flashcards, MCQ & Case Study Arena, Exam Studio Pro), **IndexedDB persistence** (`BeliverModularDB_v2`), **AES-256 Backup & Restore Vault**, and **Google Gemini AI**.

This repository preserves the exact BELIVER UI, themes (all 8 themes), and workflows while packaging BELIVER as an installable native Android application (APK) using **Capacitor** with **automated GitHub Actions APK builds and Releases**.

---

## 1. Architecture Overview

| Layer | Implementation |
| --- | --- |
| **UI & Workspace Engine** | React 19 + TypeScript + Vite 8 + Tailwind CSS 4 (unchanged across Web & Android) |
| **Local Offline Database** | IndexedDB (`BeliverModularDB_v2`, 8 object stores) with `WriteCoalescer` & Android background pause flush |
| **Native Android Container** | Capacitor v7 (`com.beliver.studio`, app name `BELIVER`, `minSdk 23`, `targetSdk 35`) |
| **Native Android Plugins** | `@capacitor/app`, `filesystem`, `haptics`, `keyboard`, `local-notifications`, `network`, `share`, `splash-screen`, `status-bar` + custom `BeliverNativePlugin.java` (`PrintManager` Save-as-PDF & native Android `TextToSpeech`) |
| **AI & Media Backend** | Express (`server.ts`) with allowlisted CORS for Capacitor origins (`https://localhost`, `capacitor://localhost`) + standalone on-device Gemini execution via BELIVER's 5-Slot AI Key Vault when no external HTTPS backend URL is set |
| **PWA vs. Native Offline** | Workbox Service Worker runs on Web only (`!isNativeAndroid()`) and is stripped from APK assets so Capacitor's native `WebViewAssetLoader` serves offline files without Service Worker conflicts |

---

## 2. Running the Web Application Locally

```bash
npm install
cp .env.example .env
# Optional: set GEMINI_API_KEY in .env for server-side Gemini fallback
npm run dev
```

The development server runs at `http://localhost:3000`.

---

## 3. Android Conversion Details

- **Application ID**: `com.beliver.studio`
- **App Name**: `BELIVER`
- **Icons & Splash**: Generated directly from BELIVER's existing icon assets (`public/pwa-512x512.png` and `public/pwa-maskable-512x512.png`) across `mdpi`–`xxxhdpi` adaptive icons (`ic_launcher`, `ic_launcher_round`, `ic_launcher_foreground`), portrait/landscape splash screens, and monochrome notification icon (`ic_stat_beliver.xml`).
- **Native Integrations**:
  - **System Status Bar**: Automatically matches all 8 BELIVER themes (light/dark icon contrast + surface color).
  - **Hardware Back Button**: Closes top-most modals/popovers -> AI drawer -> Focus Mode -> workspace history -> `Today's Brief` -> double-back confirmation to exit (with IndexedDB write flush).
  - **File Export & Backup**: Backup Vault JSON/AES-256 archives, Note JSON exports, Note images, and A4 PNG sheets open Android's native Share/Save sheet via `@capacitor/filesystem` + `@capacitor/share`.
  - **PDF Export**: Routes through native Android `PrintManager` (`Save as PDF` / system print) via `BeliverNativePlugin.printHtml`.
  - **Read-Aloud (TTS)**: Uses native Android `TextToSpeech` via `BeliverNativePlugin.speakText` when running inside the APK.
  - **Deep Links**: Supports `beliver://brief`, `beliver://syllabus`, `beliver://resources`, `beliver://canvas`, `beliver://notes`, and `beliver://practice`.

---

## 4. Building the Android APK Locally

### Prerequisites
- **Node.js 22+**
- **JDK 21** (Temurin / OpenJDK)
- **Android Studio** (or Android SDK Command-Line Tools with Platform 35 & Build-Tools)

### Sync Web Assets & Build APK

```bash
# 1. Install dependencies
npm install

# 2. Build Vite bundle, sync versionCode/versionName, run `npx cap sync android`, and prune non-runtime assets
npm run android:sync

# 3. Build Debug APK (directly installable on any Android device)
npm run android:apk:debug
# Output: android/app/build/outputs/apk/debug/app-debug.apk

# 4. Build Release APK (signed if RELEASE_STORE_* env vars are set, unsigned otherwise)
npm run android:apk:release
# Output: android/app/build/outputs/apk/release/app-release.apk
```

### Opening in Android Studio

```bash
npm run android:sync
npm run android:open
```

Wait for Gradle sync to finish, then select an emulator or physical USB-debugging Android device and click **Run**.

---

## 5. Deploying the Express Backend & Configuring Gemini API

BELIVER works on Android in **two modes**:

### Mode A — Standalone On-Device (Zero Server Required)
If `VITE_API_BASE_URL` is left unset when building the APK:
- All local workspaces, IndexedDB storage, notes, flashcards, MCQs, A4 drafting, backups, PDF export, and TTS work **100% offline**.
- Gemini AI features run directly from the device using the user's own API keys stored locally inside BELIVER's **AI Keys (5-Slot Key Vault)**.

### Mode B — Connected Production HTTPS Backend (Recommended for Teams / Shared Keys)
1. Deploy `server.ts` to any Node.js HTTPS host (Cloud Run, Render, Railway, Fly.io, VPS behind HTTPS):
   ```bash
   npm install
   npm run build
   npm start
   ```
2. Configure environment variables on your backend host (see `.env.example`):
   - `GEMINI_API_KEY` — server-side Gemini API key (never exposed to the client or APK)
   - `PORT` — server port (default `3000`)
   - `ALLOWED_ORIGINS` — optional comma-separated web domains (Capacitor origins `https://localhost` and `capacitor://localhost` are already allowlisted)
3. Set **`VITE_API_BASE_URL`** (e.g. `https://api.yourdomain.com`) as a GitHub Repository Variable (**Settings -> Secrets and variables -> Actions -> Variables**) before building the APK.
   - Non-HTTPS and `localhost` URLs are automatically rejected inside native Android builds.

---

## 6. Automated GitHub Actions APK Builds & Releases

Workflow file: `.github/workflows/android-apk.yml`

### Triggers
- Push to `main`, `master`, or `develop`
- Pushing a version tag (`v*`, e.g. `v1.0.1`)
- Publishing a GitHub Release
- Manual run via **Actions -> Build BELIVER Android APK -> Run workflow**

### What the Workflow Does
1. Checks out the repository and sets up Node.js 22, JDK 21, and Gradle caching.
2. Installs dependencies, runs TypeScript lint checks (`npm run lint`), and runs unit tests (`npm test`).
3. Runs `npm run android:sync` (injecting `vars.VITE_API_BASE_URL` if configured).
4. Builds `BELIVER-v<version>-debug.apk`.
5. Builds `BELIVER-v<version>-release.apk` (signed automatically when signing secrets are configured, or `BELIVER-v<version>-release-unsigned.apk` when signing secrets are not yet set).
6. Generates `SHA256SUMS.txt` and uploads all APKs as a GitHub Actions artifact.
7. Attaches the APKs and checksums directly to a GitHub Release.

---

## 7. Configuring Release APK Signing Secrets in GitHub

To produce Play-Store-ready **signed** Release APKs in GitHub Actions:

1. Generate an upload keystore locally (keep this file safe and **never commit it**):
   ```bash
   keytool -genkeypair -v \
     -keystore beliver-release.keystore \
     -alias beliver \
     -keyalg RSA \
     -keysize 2048 \
     -validity 10000
   ```
2. Base64-encode the keystore:
   ```bash
   base64 -w 0 beliver-release.keystore
   ```
3. In your GitHub repository, go to **Settings -> Secrets and variables -> Actions -> Secrets** and add:
   - `ANDROID_KEYSTORE_BASE64` — base64 output from step 2
   - `ANDROID_KEYSTORE_PASSWORD` — keystore password
   - `ANDROID_KEY_ALIAS` — alias (e.g. `beliver`)
   - `ANDROID_KEY_PASSWORD` — key password

If these secrets are not yet configured, GitHub Actions still succeeds and produces a directly installable **Debug APK** plus an clearly labeled **unsigned Release APK**.

---

## 8. Downloading APKs & Publishing Releases

### From GitHub Actions Artifacts
1. Open your repository on GitHub and click the **Actions** tab.
2. Open the latest completed **Build BELIVER Android APK** run.
3. Scroll to **Artifacts** and download `BELIVER-v<version>-android-apks`.

### From GitHub Releases
1. Open the **Releases** page on your repository.
2. Download `BELIVER-v<version>-release.apk` (if signed) or `BELIVER-v<version>-debug.apk` directly to your Android phone/tablet and install it.

### Incrementing Versions & Tagging a New Release

`package.json` is the single source of truth. `scripts/sync-version.mjs` computes `versionCode = major * 10000 + minor * 100 + patch` and updates `android/app/build.gradle` automatically during `npm run android:sync`.

```bash
# Example: bump to 1.0.1
npm version 1.0.1 --no-git-tag-version
npm run version:sync
git add package.json android/app/build.gradle
git commit -m "Release v1.0.1"
git tag v1.0.1
git push origin main --tags
```

---

## 9. Verification Status

| Check | Status | Notes |
| --- | --- | --- |
| **Web Production Build (`npm run build`)** | Verified | Compiles cleanly via Vite |
| **TypeScript Type Check (`npm run lint`)** | Verified | 0 errors |
| **Automated Unit Tests (`npm test`)** | Verified | All pure logic, scheduler, backup, canvas, Android bridge, and API config tests pass |
| **Capacitor Android Sync (`npm run android:sync`)** | Verified | Syncs 9 official plugins + `BeliverNativePlugin`, updates `versionName`/`versionCode`, prunes SW & unused dev assets |
| **Browser UI & Responsive Verification** | Verified | Verified in headless Chromium across desktop, tablet, and mobile viewports with zero visual regressions |
| **Gradle APK Compilation (`./gradlew assembleDebug` / `assembleRelease`)** | Executed in CI / Local Android Studio | JDK & Android SDK are not installed in this cloud workspace; `.github/workflows/android-apk.yml` executes full Gradle APK builds on `ubuntu-latest` |
| **Android Emulator & Physical Device Testing** | Pending User Device / Emulator | Install the generated APK from GitHub Releases or Android Studio on a physical Android phone/tablet to complete on-device QA |
