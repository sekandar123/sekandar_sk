# MYRA AI — Windows 10 Desktop Integration & Clap-to-Wake

Lightweight, privacy-first Windows 10 64-bit (8 GB RAM) integration for your **existing MYRA AI web application**.

No existing MYRA files, agents (`MYRA`, `FRIDAY`, `JARVIS`, `ULTRON`, `VENOM`), voices, memories, or Firebase data are modified or replaced.

## What's Included

| File | Purpose |
| --- | --- |
| `myra.ico` | Multi-size Windows icon (`16–256 px`) rendered directly from MYRA's existing `public/icon.svg` |
| `myra_launcher.py` | Single-instance launcher (`MYRA AI` desktop shortcut) that opens MYRA in standalone Edge/Chrome app mode, focuses existing windows instead of opening duplicates, and plays a local startup chime + Windows SAPI greeting |
| `myra_clap_wake.py` | Lightweight local background double-clap detector + system tray icon (Green dot = Mic Active, Amber dot = Paused / Mic Released) |
| `myra_config.json` | Editable settings (app URL, clap count, time window, sensitivity, cooldown, greeting text) |
| `requirements.txt` | Minimal dependencies: `sounddevice`, `numpy`, `pystray`, `Pillow` |
| `Install-MYRA.bat` / `install.ps1` | One-click user-scoped installer (no Admin required) |
| `Uninstall-MYRA.bat` / `uninstall.ps1` | One-click clean uninstaller |

## Installation Instructions (Windows 10)

1. Make sure **Python 3.10+** is installed:
   ```powershell
   winget install Python.Python.3.12
   ```
   (Or download from https://www.python.org/downloads/windows/ and check **Add Python to PATH**.)
2. Copy the `windows-desktop` folder to your Windows 10 laptop.
3. Double-click **`Install-MYRA.bat`**.
   - Installs into `%LOCALAPPDATA%\MYRA-Desktop` inside an isolated `.venv` (won't affect your system Python).
   - Creates **`MYRA AI`** and **`MYRA Clap-to-Wake`** shortcuts on your Desktop with MYRA's custom icon.
   - Prompts whether to start **Clap-to-Wake** automatically at Windows login.
   - Checks Windows 10 microphone privacy permission without bypassing it.

## Using Clap-to-Wake

- Double-click **`MYRA Clap-to-Wake`** (or let it start automatically at Windows login).
- Check the **system tray** (bottom-right taskbar):
  - **Green dot** = Microphone **ACTIVE** (listening locally in RAM for double-clap).
  - **Amber dot** = **PAUSED** (microphone stream is completely closed & released).
- Right-click the tray icon to:
  - **Open MYRA AI**
  - **Pause / Resume Listening**
  - Change **Sensitivity** (`High` / `Balanced` / `Strict`)
  - **Test Startup Greeting**
  - Open **Windows Mic Privacy Settings**
  - Edit **`myra_config.json`**
  - **Exit**

## Privacy & Security

- **100% local acoustic processing** (in-memory 20 ms frames only; **no speech recognition, no recording, no audio saved or uploaded**).
- Uses adaptive noise-floor, peak crest-factor, `1.2–5.5 kHz` impulse energy, and fast decay checks to ignore fans, typing, music, and ordinary speech.
- Respects Windows 10 microphone consent (`Settings -> Privacy -> Microphone -> Allow desktop apps`).

## Configuration (`%LOCALAPPDATA%\MYRA-Desktop\myra_config.json`)

- `appUrl`: Your MYRA URL (defaults to the shared app URL; change to `http://localhost:3000` if running locally).
- `clapsRequired`: Number of claps (default `2`).
- `clapWindowMs`: Max gap between first and second clap (default `850`).
- `minGapMs`: Debounce gap between claps (default `120`).
- `cooldownMs`: Cooldown after activation (default `4000`).
- `sensitivity`: `"high"`, `"balanced"` (default), or `"strict"`.
- `greetingEnabled` / `greetingText` / `chimeEnabled`: Control the local offline startup greeting.
- `startPaused`: Set `true` to launch the tray daemon paused until you click Resume.
- `optionalLocalAgentPath`: Optional path to your existing `myra-laptop-agent.mjs` to auto-start alongside MYRA.

## Startup Configuration

- **Turn ON later:** Run `Install-MYRA.bat` again and answer `Y` when asked about Windows Startup (or place a shortcut to `MYRA Clap-to-Wake` inside `shell:startup`).
- **Turn OFF without uninstalling:** Press `Win + R`, type `shell:startup`, and delete `MYRA Clap-to-Wake.lnk`.

## Uninstall Instructions

1. Double-click **`Uninstall-MYRA.bat`** inside `%LOCALAPPDATA%\MYRA-Desktop` (or in your copied `windows-desktop` folder).
2. It stops any running Clap-to-Wake process, removes Desktop/Startup shortcuts, and deletes `%LOCALAPPDATA%\MYRA-Desktop`.
3. Your web MYRA application, agents, voices, memories, and Firebase data remain completely untouched.
