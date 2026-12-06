# Multilingual Chat — Modules 1–2: Auth and live 1-to-1 chat

Cross-platform Expo app (Android, iOS, Web) with an Express API, a local SQLite file for identity, and a WebSocket pass-through for chat. Messages are not stored.

## What works now

- Google sign-in on **web** (Web OAuth client is configured)
- Optional phone + OTP (the code is printed in the backend terminal)
- Username check, suggestions, generate, and claim
- Permanent `internal_id` UUID, separate from the public username
- Plain 1-to-1 chat: two signed-in accounts enter each other's username and exchange text while both are online
- Debug APK you can install on a phone (Google on-device needs an Android OAuth client + SHA-1 first)

## Deferred

- Android SHA-1 / Android Google client — native Google on a real phone
- Apple Developer credentials — Apple button shows “not configured”
- Twilio — leave `SMS_PROVIDER=console`

## Prerequisites

- Node 22+ (this machine has nvm; run `nvm use 22.15.0` in a new terminal)
- For the debug APK: JDK 17, Android SDK, USB debugging

Docker is not required. `docker-compose.yml` is unused until CPU virtualization can be enabled.

## 1. Start the API

```bash
nvm use 22.15.0
cd backend
cp .env.example .env
# Fill GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (already done on this machine)
npm install
npm run dev
```

The API listens on `http://localhost:3001`. Users and sessions live in `backend/data/app.sqlite`. Chat uses `ws://localhost:3001/ws` on the same process. Frames are forwarded in memory only — if the recipient is offline, the message is dropped.

Phone OTP: watch the backend terminal for `[OTP] +91...: 123456`.

To try chat: sign in as two users (second account in another tab or a private window), open Chat, type the other account's username, then send. Reload clears the thread.

## 2. Run the app (web)

```bash
nvm use 22.15.0
cd app
cp .env.example .env
npm install
npx expo start --web
```

Web uses `http://localhost:8081` and `EXPO_PUBLIC_API_URL=http://localhost:3001`.

## 3. Debug APK (real Android phone)

The phone cannot use `localhost` — that is the phone itself. Use your PC’s LAN IP.

```bash
# Find your LAN IP (Windows)
ipconfig
```

Set both of these to that IP (example `192.168.1.20`):

- `app/.env` → `EXPO_PUBLIC_API_URL=http://192.168.1.20:3001`
- `backend/.env` → `API_DOMAIN=http://192.168.1.20:3001`

Then:

```bash
cd app
npm install
npx expo prebuild --platform android
cd android
./gradlew.bat assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

If Gradle says `JAVA_HOME is not set`, in that terminal:

```bash
export JAVA_HOME="/c/Program Files/Eclipse Adoptium/jdk-17.0.16+8"
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
```

APK path: `app/android/app/build/outputs/apk/debug/app-debug.apk`

It is signed with the debug keystore. No Play Store key is needed.

### Google on the phone (later)

```bash
cd app/android
./gradlew.bat signingReport
```

Create an **Android** OAuth client in the same Google Cloud project:

- Package name: `com.multilingualchat.app`
- SHA-1: the one under `Variant: debug`

Until that exists, use web Google or phone OTP.

## iOS

Needs a Mac:

```bash
cd app
npx expo run:ios
```

Apple sign-in stays disabled until Apple env vars are set.

## Environment

| File | Purpose |
|---|---|
| `backend/.env` | Google/Apple/Twilio and API/website URLs |
| `app/.env` | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` |

Do not commit `.env` files, `backend/data/app.sqlite`, or the `Client Secret/` folder.
