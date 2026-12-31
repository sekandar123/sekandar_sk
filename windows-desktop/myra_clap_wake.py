#!/usr/bin/env python3
"""
MYRA AI - Lightweight Windows 10 Background Clap-to-Wake Daemon
===============================================================
Privacy-first, 100% local acoustic sound-event detector (NOT speech recognition):
- Processes 20ms microphone frames strictly in RAM; never records, writes, or uploads audio.
- Clearly displays active vs paused microphone state via Windows system tray icon.
- Releases the laptop microphone stream completely when paused or exited.
- Checks Windows 10 microphone privacy permission and never bypasses OS consent.
- Single-instance mutex ensures only one background daemon runs at a time.
- On deliberate double-clap, invokes myra_launcher.py (focuses existing window if open,
  or launches MYRA + plays startup greeting if closed).
"""

from __future__ import annotations

import ctypes
from collections import deque
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import threading
import time

IS_WINDOWS = os.name == "nt"
BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "myra_config.json"
ICON_PATH = BASE_DIR / "myra.ico"
LAUNCHER_PATH = BASE_DIR / "myra_launcher.py"

try:
    import numpy as np
except ImportError:
    np = None  # type: ignore[assignment]

try:
    import sounddevice as sd
except ImportError:
    sd = None  # type: ignore[assignment]

try:
    import pystray
    from PIL import Image, ImageDraw
except ImportError:
    pystray = None  # type: ignore[assignment]
    Image = None  # type: ignore[assignment]
    ImageDraw = None  # type: ignore[assignment]


SENSITIVITY_PRESETS: dict[str, dict[str, float]] = {
    "high": {
        "rms_mult": 5.2,
        "min_rms": 0.032,
        "min_peak": 0.14,
        "min_crest": 3.4,
        "min_hf_ratio": 0.30,
        "decay_ratio": 0.72,
    },
    "balanced": {
        "rms_mult": 7.0,
        "min_rms": 0.052,
        "min_peak": 0.22,
        "min_crest": 4.2,
        "min_hf_ratio": 0.36,
        "decay_ratio": 0.62,
    },
    "strict": {
        "rms_mult": 9.2,
        "min_rms": 0.080,
        "min_peak": 0.32,
        "min_crest": 4.8,
        "min_hf_ratio": 0.42,
        "decay_ratio": 0.55,
    },
}

DEFAULT_CONFIG = {
    "appUrl": "https://ais-pre-zjbzjadhgpzdi57anhcebn-726487428568.asia-southeast1.run.app",
    "clapsRequired": 2,
    "clapWindowMs": 850,
    "minGapMs": 120,
    "cooldownMs": 4000,
    "sensitivity": "balanced",
    "startPaused": False,
    "sampleRate": 16000,
    "blockDurationMs": 20,
    "inputDeviceIndex": None,
}


def load_config() -> dict:
    cfg = dict(DEFAULT_CONFIG)
    if CONFIG_PATH.exists():
        try:
            raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                cfg.update(raw)
        except Exception as exc:
            print(f"[MYRA Clap] Warning: invalid config JSON: {exc}")
    if cfg.get("sensitivity") not in SENSITIVITY_PRESETS:
        cfg["sensitivity"] = "balanced"
    return cfg


def save_config(cfg: dict) -> None:
    try:
        CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    except Exception as exc:
        print(f"[MYRA Clap] Could not save config: {exc}")


def check_windows_mic_permission() -> tuple[bool, str]:
    """Read Windows 10 microphone privacy consent (read-only; never modifies or bypasses)."""
    if not IS_WINDOWS:
        return True, "Non-Windows environment."
    try:
        import winreg
        base_key = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base_key) as key:
            val, _ = winreg.QueryValueEx(key, "Value")
            if str(val).strip().lower() == "deny":
                return False, "Windows Microphone Access is turned OFF globally in Privacy Settings."
        desktop_key = base_key + r"\NonPackaged"
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, desktop_key) as key:
                val, _ = winreg.QueryValueEx(key, "Value")
                if str(val).strip().lower() == "deny":
                    return False, "Desktop apps are blocked from accessing the microphone in Windows Privacy Settings."
        except FileNotFoundError:
            pass
    except FileNotFoundError:
        pass
    except Exception as exc:
        return True, f"Could not inspect registry consent ({exc}); relying on OS prompt."
    return True, "Windows microphone permission looks allowed."


def open_mic_privacy_settings() -> None:
    if IS_WINDOWS:
        try:
            os.startfile("ms-settings:privacy-microphone")  # type: ignore[attr-defined]
        except Exception:
            pass


def acquire_daemon_mutex() -> object | None:
    if not IS_WINDOWS:
        return True
    try:
        kernel32 = ctypes.windll.kernel32
        mutex = kernel32.CreateMutexW(None, False, "Local\\MYRA_AI_ClapWake_Daemon")
        ERROR_ALREADY_EXISTS = 183
        if kernel32.GetLastError() == ERROR_ALREADY_EXISTS:
            kernel32.CloseHandle(mutex)
            return None
        return mutex
    except Exception:
        return True


def show_windows_notice(title: str, message: str) -> None:
    if not IS_WINDOWS:
        print(f"[{title}] {message}")
        return
    try:
        ctypes.windll.user32.MessageBoxW(0, message, title, 0x40)  # MB_ICONINFORMATION
    except Exception:
        print(f"[{title}] {message}")


class DoubleClapAnalyzer:
    """
    Lightweight acoustic impulse detector tuned for deliberate hand claps.
    Rejects fan hum, ordinary speech, music, and slow table bumps using:
      1. Adaptive noise-floor RMS ratio
      2. Peak amplitude + crest factor (sharpness)
      3. High-frequency band energy ratio (1.2kHz - 5.5kHz)
      4. Fast post-peak energy decay (within ~100ms)
      5. Configurable inter-clap window, debounce gap, and cooldown
    """

    def __init__(self, cfg: dict) -> None:
        self.sample_rate = int(cfg.get("sampleRate") or 16000)
        self.sensitivity = str(cfg.get("sensitivity") or "balanced")
        self.claps_required = max(1, min(4, int(cfg.get("clapsRequired") or 2)))
        self.clap_window_s = max(0.35, min(2.5, float(cfg.get("clapWindowMs") or 850) / 1000.0))
        self.min_gap_s = max(0.08, min(0.5, float(cfg.get("minGapMs") or 120) / 1000.0))
        self.cooldown_s = max(1.0, min(15.0, float(cfg.get("cooldownMs") or 4000) / 1000.0))

        self.noise_floor = 0.008
        self.clap_times: deque[float] = deque(maxlen=6)
        self.last_candidate_time = -1e9
        self.last_trigger_time = -1e9
        self.pending_peak: tuple[float, float] | None = None  # (timestamp, rms)
        self.pending_frames = 0

    def update_config(self, cfg: dict) -> None:
        self.sensitivity = str(cfg.get("sensitivity") or "balanced")
        self.claps_required = max(1, min(4, int(cfg.get("clapsRequired") or 2)))
        self.clap_window_s = max(0.35, min(2.5, float(cfg.get("clapWindowMs") or 850) / 1000.0))
        self.min_gap_s = max(0.08, min(0.5, float(cfg.get("minGapMs") or 120) / 1000.0))
        self.cooldown_s = max(1.0, min(15.0, float(cfg.get("cooldownMs") or 4000) / 1000.0))

    def reset_pattern(self) -> None:
        self.clap_times.clear()
        self.pending_peak = None
        self.pending_frames = 0

    def _hf_ratio(self, samples) -> float:
        """Compute share of signal energy between 1.2kHz and 5.5kHz (hand-clap body)."""
        if np is not None:
            win = samples * np.hanning(len(samples))
            spec = np.abs(np.fft.rfft(win)) ** 2
            freqs = np.fft.rfftfreq(len(win), d=1.0 / self.sample_rate)
            total = float(np.sum(spec)) + 1e-12
            band = float(np.sum(spec[(freqs >= 1200.0) & (freqs <= 5500.0)]))
            return band / total
        # Pure-Python fallback (first-difference proxy emphasizes higher frequencies)
        if len(samples) < 2:
            return 0.0
        total = sum(s * s for s in samples) + 1e-12
        diff = sum((samples[i] - samples[i - 1]) ** 2 for i in range(1, len(samples)))
        return min(1.0, (diff * 0.5) / total)

    def process_frame(self, raw_samples, now: float | None = None) -> bool:
        """Feed one mono float32 frame in [-1, 1]. Returns True when wake pattern completes."""
        ts = now if now is not None else time.monotonic()
        if ts - self.last_trigger_time < self.cooldown_s:
            return False

        preset = SENSITIVITY_PRESETS.get(self.sensitivity, SENSITIVITY_PRESETS["balanced"])

        if np is not None:
            rms = float(np.sqrt(np.mean(raw_samples * raw_samples) + 1e-12))
            peak = float(np.max(np.abs(raw_samples)))
        else:
            vals = list(raw_samples)
            rms = math.sqrt(sum(s * s for s in vals) / max(1, len(vals)) + 1e-12)
            peak = max((abs(s) for s in vals), default=0.0)

        crest = peak / (rms + 1e-6)

        # Verify fast decay of a pending impulse candidate (rejects steady speech/music)
        if self.pending_peak is not None:
            cand_ts, cand_rms = self.pending_peak
            self.pending_frames += 1
            if rms <= cand_rms * preset["decay_ratio"]:
                self.pending_peak = None
                self.pending_frames = 0
                # Confirmed sharp impulse clap!
                while self.clap_times and (cand_ts - self.clap_times[0]) > self.clap_window_s:
                    self.clap_times.popleft()
                if not self.clap_times or (cand_ts - self.clap_times[-1]) >= self.min_gap_s:
                    self.clap_times.append(cand_ts)
                    if len(self.clap_times) >= self.claps_required:
                        self.last_trigger_time = ts
                        self.reset_pattern()
                        return True
            elif self.pending_frames >= 5:
                # Too sustained -> likely voice/music, discard
                self.pending_peak = None
                self.pending_frames = 0

        # Check new sharp transient candidate against adaptive noise floor
        threshold = max(preset["min_rms"], self.noise_floor * preset["rms_mult"])
        is_candidate = (
            rms >= threshold
            and peak >= preset["min_peak"]
            and crest >= preset["min_crest"]
            and (ts - self.last_candidate_time) >= self.min_gap_s
        )
        if is_candidate:
            hf = self._hf_ratio(raw_samples)
            if hf >= preset["min_hf_ratio"]:
                self.pending_peak = (ts, rms)
                self.pending_frames = 0
                self.last_candidate_time = ts
                return False

        # Slowly adapt noise floor only during quiet / non-impulse frames
        if rms < threshold * 0.65:
            alpha = 0.04 if rms < self.noise_floor else 0.008
            self.noise_floor = max(0.002, min(0.08, self.noise_floor * (1.0 - alpha) + rms * alpha))

        # Expire stale clap timestamps
        while self.clap_times and (ts - self.clap_times[0]) > self.clap_window_s:
            self.clap_times.popleft()

        return False


def build_tray_icon(active: bool):
    """Build a crisp tray icon clearly showing Active Mic (cyan/green) vs Paused (amber)."""
    if Image is None or ImageDraw is None:
        return None
    if ICON_PATH.exists():
        try:
            img = Image.open(ICON_PATH).convert("RGBA").resize((64, 64))
        except Exception:
            img = Image.new("RGBA", (64, 64), (5, 7, 17, 255))
    else:
        img = Image.new("RGBA", (64, 64), (5, 7, 17, 255))
        d = ImageDraw.Draw(img)
        d.ellipse((6, 6, 58, 58), outline=(34, 211, 238, 255), width=5)

    # Corner status dot clearly shows microphone state
    draw = ImageDraw.Draw(img)
    dot_color = (16, 185, 129, 255) if active else (245, 158, 11, 255)
    draw.ellipse((40, 40, 62, 62), fill=(5, 7, 17, 255))
    draw.ellipse((43, 43, 59, 59), fill=dot_color)
    return img


class ClapWakeDaemon:
    def __init__(self) -> None:
        self.cfg = load_config()
        self.analyzer = DoubleClapAnalyzer(self.cfg)
        self.paused = bool(self.cfg.get("startPaused", False))
        self.stop_event = threading.Event()
        self.stream = None
        self.stream_lock = threading.Lock()
        self.tray_icon = None
        self.status_text = "Starting..."
        self.audio_error: str | None = None

    def _spawn_launcher(self, extra_args: list[str] | None = None) -> None:
        cmd = [sys.executable, str(LAUNCHER_PATH)]
        if extra_args:
            cmd.extend(extra_args)
        try:
            creationflags = 0x08000000 if IS_WINDOWS else 0
            subprocess.Popen(
                cmd,
                cwd=str(BASE_DIR),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=creationflags,
            )
        except Exception as exc:
            print(f"[MYRA Clap] Failed to invoke launcher: {exc}")

    def _audio_callback(self, indata, _frames, _time_info, _status) -> None:
        if self.paused or self.stop_event.is_set():
            return
        try:
            mono = indata[:, 0]
            if self.analyzer.process_frame(mono):
                print("[MYRA Clap] Double-clap detected -> waking MYRA!")
                threading.Thread(target=self._spawn_launcher, args=(["--from-clap"],), daemon=True).start()
        except Exception:
            pass

    def _close_stream(self) -> None:
        with self.stream_lock:
            if self.stream is not None:
                try:
                    self.stream.stop()
                    self.stream.close()
                except Exception:
                    pass
                self.stream = None

    def _open_stream(self) -> bool:
        if sd is None:
            self.audio_error = "Python package 'sounddevice' is missing. Run Install-MYRA.bat."
            self.status_text = "Missing audio library"
            return False

        allowed, reason = check_windows_mic_permission()
        if not allowed:
            self.audio_error = reason
            self.status_text = "Mic Permission Needed"
            return False

        sample_rate = int(self.cfg.get("sampleRate") or 16000)
        block_ms = max(10, min(50, int(self.cfg.get("blockDurationMs") or 20)))
        blocksize = max(128, int(sample_rate * block_ms / 1000))
        device_idx = self.cfg.get("inputDeviceIndex")

        self._close_stream()
        with self.stream_lock:
            try:
                self.stream = sd.InputStream(
                    samplerate=sample_rate,
                    blocksize=blocksize,
                    channels=1,
                    dtype="float32",
                    device=device_idx if isinstance(device_idx, int) else None,
                    callback=self._audio_callback,
                )
                self.stream.start()
                self.audio_error = None
                self.status_text = f"Mic ACTIVE · Double-clap ({self.cfg.get('sensitivity', 'balanced')})"
                return True
            except Exception as exc:
                self.audio_error = f"Microphone could not be opened: {exc}"
                self.status_text = "Mic Unavailable"
                self.stream = None
                return False

    def _refresh_tray(self) -> None:
        if self.tray_icon is None:
            return
        try:
            active = (not self.paused) and (self.stream is not None)
            self.tray_icon.icon = build_tray_icon(active=active)
            self.tray_icon.title = f"MYRA Clap-to-Wake — {self.status_text}"
        except Exception:
            pass

    def toggle_pause(self) -> None:
        self.paused = not self.paused
        self.analyzer.reset_pattern()
        if self.paused:
            # Release microphone completely so Windows turns off the mic privacy indicator
            self._close_stream()
            self.status_text = "PAUSED · Microphone Released"
        else:
            self._open_stream()
        self._refresh_tray()

    def set_sensitivity(self, mode: str) -> None:
        if mode not in SENSITIVITY_PRESETS:
            return
        self.cfg["sensitivity"] = mode
        save_config(self.cfg)
        self.analyzer.update_config(self.cfg)
        if not self.paused and self.stream is not None:
            self.status_text = f"Mic ACTIVE · Double-clap ({mode})"
        self._refresh_tray()

    def shutdown(self) -> None:
        self.stop_event.set()
        self._close_stream()
        if self.tray_icon is not None:
            try:
                self.tray_icon.stop()
            except Exception:
                pass

    def run_tray(self) -> int:
        if not self.paused:
            ok = self._open_stream()
            if not ok and self.audio_error:
                print(f"[MYRA Clap] {self.audio_error}")
        else:
            self.status_text = "PAUSED · Microphone Released"

        if pystray is None:
            print(f"[MYRA Clap] Running in console mode ({self.status_text}). Press Ctrl+C to exit.")
            try:
                while not self.stop_event.is_set():
                    time.sleep(0.5)
            except KeyboardInterrupt:
                pass
            finally:
                self._close_stream()
            return 0

        def _make_sens_handler(mode: str):
            return lambda _icon, _item: self.set_sensitivity(mode)

        menu = pystray.Menu(
            pystray.MenuItem(lambda _i: self.status_text, None, enabled=False),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Open MYRA AI", lambda _i, _it: self._spawn_launcher(), default=True),
            pystray.MenuItem(
                lambda _i: "Resume Listening (Enable Mic)" if self.paused else "Pause Listening (Release Mic)",
                lambda _i, _it: self.toggle_pause(),
            ),
            pystray.MenuItem(
                "Sensitivity",
                pystray.Menu(
                    pystray.MenuItem("High", _make_sens_handler("high"), checked=lambda _i: self.cfg.get("sensitivity") == "high", radio=True),
                    pystray.MenuItem("Balanced (Default)", _make_sens_handler("balanced"), checked=lambda _i: self.cfg.get("sensitivity") == "balanced", radio=True),
                    pystray.MenuItem("Strict", _make_sens_handler("strict"), checked=lambda _i: self.cfg.get("sensitivity") == "strict", radio=True),
                ),
            ),
            pystray.MenuItem("Test Startup Greeting", lambda _i, _it: self._spawn_launcher(["--test-greeting"])),
            pystray.MenuItem("Windows Mic Privacy Settings", lambda _i, _it: open_mic_privacy_settings()),
            pystray.MenuItem("Edit Config (myra_config.json)", lambda _i, _it: os.startfile(str(CONFIG_PATH)) if IS_WINDOWS and CONFIG_PATH.exists() else None),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Exit", lambda _i, _it: self.shutdown()),
        )

        active = (not self.paused) and (self.stream is not None)
        self.tray_icon = pystray.Icon(
            "MYRA_Clap_Wake",
            build_tray_icon(active=active),
            f"MYRA Clap-to-Wake — {self.status_text}",
            menu,
        )
        self.tray_icon.run()
        self._close_stream()
        return 0


def main() -> int:
    if "--check-mic" in sys.argv:
        allowed, reason = check_windows_mic_permission()
        print(f"mic_allowed={allowed} reason={reason}")
        return 0 if allowed else 1

    mutex = acquire_daemon_mutex()
    if mutex is None:
        show_windows_notice("MYRA Clap-to-Wake", "MYRA Clap-to-Wake is already running in your system tray.")
        return 0

    try:
        daemon = ClapWakeDaemon()
        return daemon.run_tray()
    finally:
        if IS_WINDOWS and isinstance(mutex, int):
            try:
                ctypes.windll.kernel32.CloseHandle(mutex)
            except Exception:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
