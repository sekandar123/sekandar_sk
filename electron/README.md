# MYRA AI — Private Windows 10 (64-bit) Desktop Application

This folder packages your existing **MYRA AI Command Centre** (with all five agents: `MYRA`, `FRIDAY`, `JARVIS`, `ULTRON`, and `VENOM`, plus their independent brains, voices, Firebase/Firestore memories, and Clap-to-Wake) into a standalone, installable Windows 10/11 desktop app.

> **Honest Build Status**: This repository was prepared in a Linux environment without `electron-builder`, `wine`, or `nsis`. Therefore, **`MYRA AI Setup 1.0.0.exe` has NOT been compiled or tested on Windows yet.** Use either **Option A** (one-click on your Windows laptop) or **Option B** (GitHub Actions Windows runner) below to produce and test the real `.exe` installer.

---

## 1. Security Architecture (Zero Secrets in the `.exe`)

- **No embedded API keys**: Gemini, ElevenLabs, and backend secrets remain exclusively on your backend server.
- **No plaintext passwords**: Authentication uses **Firebase Authentication** (Email & Password, password recovery, email verification, and Google Sign-In on web).
- **Encrypted local device secret**: After registration, the server issues a unique per-device proof secret stored encrypted via Windows DPAPI (`safeStorage`).
- **Owner-only access**: Only the verified Owner account (`sekandarsk316@gmail.com` with verified email) can approve devices, revoke access, or read private memories and brains.
- **Server-side verification**: Every private `/api/*` request cryptographically verifies both the Firebase ID token and the approved device secret. Revoking a laptop blocks it immediately.

---

## 2. One-Time Setup in Firebase Console (Required for Email/Password Login)

1. Open your [Firebase Console](https://console.firebase.google.com/) and select project `gen-lang-client-0063687911`.
2. Go to **Authentication → Sign-in method**.
3. Enable **Email/Password** and click **Save**.
4. Confirm your hosting domain is listed under **Authentication → Settings → Authorized domains**.
5. Sign in with `sekandarsk316@gmail.com` (using Google Sign-In or Create Account + Email Verification), then click **Authorize Primary Owner Device** on your first trusted laptop or browser.

---

## 3. Build the Windows Installer (`MYRA AI Setup 1.0.0.exe`)

### Option A — Build on Your Windows 10/11 Laptop
1. Install **Node.js 20+ LTS** from [nodejs.org](https://nodejs.org/).
2. Double-click `electron\build-windows.bat` (or run inside `electron\`):
   ```powershell
   npm install
   npm run verify
   npm run dist:win
   ```
3. Your installer will be generated at:
   ```
   electron\dist-installer\MYRA AI Setup 1.0.0.exe
   ```

### Option B — Build Automatically with GitHub Actions
1. Push this project to GitHub.
2. Open **Actions → Build MYRA AI Windows Installer (.exe) → Run workflow**.
3. Download the **`MYRA-AI-Windows-Installer`** artifact containing `MYRA AI Setup 1.0.0.exe`.

> **SmartScreen Notice**: Unsigned `.exe` installers show a Windows Defender SmartScreen warning on first run. Click **More info → Run anyway** (or sign the binary with your own code-signing certificate).

---

## 4. Installing & Using on Multiple Laptops

1. Run `MYRA AI Setup 1.0.0.exe`.
2. The installer creates a **MYRA AI** desktop shortcut and Start Menu entry with the custom icon.
3. Launch **MYRA AI** (opens directly without Chrome; prevents duplicate windows).
4. On any **new laptop**:
   - Sign in with the Owner account (Email & Password).
   - The app displays a unique **Device Registration ID** (e.g. `MYRA-4A9F-2C10-8B31`) and stays on the **Pending Authorization** screen.
   - Open MYRA on your **already approved primary device** and click the top-right **Owner** shield button (shows an amber badge for pending devices).
   - Click **Approve Device** — the new laptop unlocks automatically within seconds.
5. To **revoke access** anytime: open **Owner → Revoke Access** next to that device.

---

## 5. Optional Windows Startup & Clap-to-Wake

- Right-click the **MYRA AI** tray icon (near the Windows clock) or open the **Owner** dashboard inside the desktop app:
  - Toggle **Launch at Windows Startup**
  - Toggle **Clap-to-Wake Helper** *(requires Python 3 + `pip install -r resources\clap-wake\requirements.txt` for closed-app background clap wake; built-in Web Audio clap detection also works inside the app without Python)*
  - Update **Server Connection URL** anytime (HTTPS required for remote servers)

---

## 6. Emergency Primary Device Recovery

If you ever lose your only approved primary laptop, reset the server's device registry by deleting `data/authorized_devices.json` on the backend host and restarting the server. You can then sign in as the verified Owner on your new laptop and authorize it as the new Primary device.

---

## 7. Uninstall Instructions

1. Quit MYRA AI from the Windows system tray icon (**Quit MYRA AI**).
2. Open **Windows Settings → Apps → Installed apps** (or Control Panel → Programs and Features).
3. Select **MYRA AI** → **Uninstall**.
4. *(Optional)* To also erase local encrypted device credentials, delete `%APPDATA%\MYRA AI`.
