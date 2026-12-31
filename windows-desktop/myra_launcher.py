#!/usr/bin/env python3
"""
MYRA AI - Single-Instance Windows 10 Desktop Launcher
=====================================================
- Opens the existing MYRA web command centre in standalone app mode (Edge/Chrome --app=...)
  so it looks and feels like a lightweight native Windows desktop app.
- Prevents duplicate windows: if a MYRA window is already open, restores and focuses it.
- Plays a gentle local startup chime + optional offline Windows SAPI greeting (no cloud calls).
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time
import webbrowser

IS_WINDOWS = os.name == "nt"
BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "myra_config.json"

DEFAULT_CONFIG = {
    "appUrl": "https://ais-pre-zjbzjadhgpzdi57anhcebn-726487428568.asia-southeast1.run.app",
    "fallbackAppUrl": "https://ais-dev-zjbzjadhgpzdi57anhcebn-726487428568.asia-southeast1.run.app",
    "openMode": "app",
    "singleInstanceTitleKeyword": "MYRA",
    "greetingEnabled": True,
    "greetingText": "MYRA is ready, Boss. How can I help you?",
    "chimeEnabled": True,
    "optionalLocalAgentPath": "",
}


def load_config() -> dict:
    cfg = dict(DEFAULT_CONFIG)
    if CONFIG_PATH.exists():
        try:
            raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                cfg.update(raw)
        except Exception as exc:
            print(f"[MYRA Launcher] Warning: could not parse {CONFIG_PATH.name}: {exc}")
    return cfg


def find_existing_myra_window(title_keyword: str) -> int | None:
    """Return HWND of an existing visible browser/app window containing title_keyword."""
    if not IS_WINDOWS:
        return None

    user32 = ctypes.windll.user32
    keyword = (title_keyword or "MYRA").strip().lower()
    found_hwnd: list[int] = []

    EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)

    def callback(hwnd: int, _lparam: int) -> bool:
        try:
            if not user32.IsWindowVisible(hwnd):
                return True
            length = user32.GetWindowTextLengthW(hwnd)
            if length <= 0:
                return True
            buf = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buf, length + 1)
            title = buf.value.strip()
            if not title:
                return True
            low = title.lower()
            # Ignore our own installer, clap tray console, or editors showing filenames
            if any(skip in low for skip in ("clap-to-wake", "myra_launcher", "install-myra", "uninstall-myra")):
                return True
            if keyword in low:
                # Prefer standalone MYRA app windows or browser tabs containing MYRA
                found_hwnd.append(hwnd)
                return False
        except Exception:
            pass
        return True

    user32.EnumWindows(EnumWindowsProc(callback), 0)
    return found_hwnd[0] if found_hwnd else None


def focus_window(hwnd: int) -> bool:
    """Restore a minimized window and bring it to the foreground on Windows 10."""
    if not IS_WINDOWS:
        return False
    try:
        user32 = ctypes.windll.user32
        SW_RESTORE = 9
        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, SW_RESTORE)
        else:
            user32.ShowWindow(hwnd, 5)  # SW_SHOW
        # Standard Win32 foreground nudge without stealing focus aggressively
        user32.SetForegroundWindow(hwnd)
        return True
    except Exception as exc:
        print(f"[MYRA Launcher] Could not focus window: {exc}")
        return False


def find_chromium_app_browser() -> str | None:
    """Prefer Microsoft Edge (pre-installed on Windows 10) or Google Chrome for --app mode."""
    candidates: list[str] = []
    if IS_WINDOWS:
        pf = os.environ.get("PROGRAMFILES", r"C:\Program Files")
        pfx86 = os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")
        local = os.environ.get("LOCALAPPDATA", "")
        candidates.extend([
            os.path.join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(pfx86, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(local, "Microsoft", "Edge", "Application", "msedge.exe"),
        ])
    else:
        for name in ("microsoft-edge", "google-chrome", "chromium"):
            found = shutil.which(name)
            if found:
                candidates.append(found)

    for exe in candidates:
        if exe and os.path.isfile(exe):
            return exe
    return None


def play_chime_and_greeting(cfg: dict, speak: bool = True) -> None:
    """Play a soft crystalline chime + optional local Windows SAPI TTS greeting."""
    if not IS_WINDOWS:
        return

    def _run() -> None:
        if cfg.get("chimeEnabled", True):
            try:
                import winsound
                # Gentle ascending crystalline chime
                for freq, dur in ((523, 95), (659, 95), (784, 120), (1046, 170)):
                    winsound.Beep(freq, dur)
                    time.sleep(0.02)
            except Exception:
                pass

        if speak and cfg.get("greetingEnabled", True):
            text = str(cfg.get("greetingText") or "MYRA is ready, Boss.").strip()
            if not text:
                return
            # Pass text strictly through stdin/env to avoid any PowerShell quoting/injection risk
            ps_script = (
                "Add-Type -AssemblyName System.Speech; "
                "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                "$s.Rate = 0; $s.Volume = 85; "
                "try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female) } catch {}; "
                "$msg = $env:MYRA_GREETING_TEXT; "
                "if ($msg) { $s.Speak($msg) }"
            )
            env = os.environ.copy()
            env["MYRA_GREETING_TEXT"] = text
            try:
                creationflags = 0x08000000  # CREATE_NO_WINDOW
                subprocess.run(
                    ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script],
                    env=env,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=12,
                    creationflags=creationflags,
                )
            except Exception:
                pass

    t = threading.Thread(target=_run, daemon=True)
    t.start()
    # Give chime/speech a moment to launch cleanly if caller exits right away
    t.join(timeout=8.0 if speak else 1.2)


def maybe_start_optional_local_agent(cfg: dict) -> None:
    """Optionally start the user's existing myra-laptop-agent.mjs if configured."""
    raw = str(cfg.get("optionalLocalAgentPath") or "").strip()
    if not raw:
        return
    agent_path = Path(raw)
    if not agent_path.is_file():
        return
    node_exe = shutil.which("node")
    if not node_exe:
        return
    try:
        # Check if already listening on 127.0.0.1:3847
        import socket
        with socket.create_connection(("127.0.0.1", 3847), timeout=0.4):
            return
    except OSError:
        pass
    try:
        creationflags = 0x08000000 if IS_WINDOWS else 0
        subprocess.Popen(
            [node_exe, str(agent_path)],
            cwd=str(agent_path.parent),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
    except Exception:
        pass


def acquire_launcher_mutex() -> object | None:
    """Prevent simultaneous rapid double-clicks / double-claps from spawning two windows."""
    if not IS_WINDOWS:
        return True
    try:
        kernel32 = ctypes.windll.kernel32
        mutex = kernel32.CreateMutexW(None, False, "Local\\MYRA_AI_Launcher_Mutex")
        ERROR_ALREADY_EXISTS = 183
        if kernel32.GetLastError() == ERROR_ALREADY_EXISTS:
            kernel32.CloseHandle(mutex)
            return None
        return mutex
    except Exception:
        return True


def launch_myra(cfg: dict, speak_greeting: bool = True, quiet: bool = False) -> int:
    app_url = str(cfg.get("appUrl") or DEFAULT_CONFIG["appUrl"]).strip()
    if not app_url.startswith(("http://", "https://")):
        app_url = DEFAULT_CONFIG["appUrl"]

    title_keyword = str(cfg.get("singleInstanceTitleKeyword") or "MYRA")
    existing_hwnd = find_existing_myra_window(title_keyword)
    if existing_hwnd:
        focus_window(existing_hwnd)
        if not quiet and cfg.get("chimeEnabled", True):
            play_chime_and_greeting(cfg, speak=False)
        print("[MYRA Launcher] Existing MYRA window focused (no duplicate opened).")
        return 0

    maybe_start_optional_local_agent(cfg)

    open_mode = str(cfg.get("openMode") or "app").lower()
    browser_exe = find_chromium_app_browser() if open_mode == "app" else None
    launched = False

    if browser_exe:
        try:
            # Dedicated lightweight profile folder ensures clean window title & single-instance reuse
            profile_dir = BASE_DIR / "browser-profile"
            profile_dir.mkdir(parents=True, exist_ok=True)
            cmd = [
                browser_exe,
                f"--app={app_url}",
                f"--user-data-dir={profile_dir}",
                "--new-window",
                "--window-size=1280,800",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-background-mode",
            ]
            subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            launched = True
            print(f"[MYRA Launcher] Launched MYRA Command Centre via {Path(browser_exe).name}.")
        except Exception as exc:
            print(f"[MYRA Launcher] App-mode launch failed, falling back to default browser: {exc}")

    if not launched:
        webbrowser.open(app_url, new=1, autoraise=True)
        print("[MYRA Launcher] Opened MYRA in default browser.")

    if not quiet:
        play_chime_and_greeting(cfg, speak=speak_greeting)
    return 0


def main() -> int:
    args = set(sys.argv[1:])
    cfg = load_config()

    if "--test-greeting" in args:
        play_chime_and_greeting(cfg, speak=True)
        return 0

    mutex = acquire_launcher_mutex()
    if mutex is None:
        return 0

    try:
        quiet = "--quiet" in args
        speak = not quiet
        return launch_myra(cfg, speak_greeting=speak, quiet=quiet)
    finally:
        if IS_WINDOWS and isinstance(mutex, int):
            try:
                ctypes.windll.kernel32.CloseHandle(mutex)
            except Exception:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
