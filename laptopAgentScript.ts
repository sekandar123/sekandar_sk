export const WINDOWS_BAT_LAUNCHER = `@echo off
title MYRA Local Laptop Companion Agent (127.0.0.1:3847)
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Download Node.js LTS from https://nodejs.org/ and restart this window.
  pause
  exit /b 1
)
if not exist "myra-laptop-agent.mjs" (
  echo [ERROR] myra-laptop-agent.mjs was not found in "%~dp0".
  echo Keep myra-start-windows.bat and myra-laptop-agent.mjs in the same folder.
  pause
  exit /b 1
)
  echo Starting MYRA Local Laptop Companion Agent on http://127.0.0.1:3847 ...
  node "%~dp0myra-laptop-agent.mjs" %*
  pause
  `;

export const LAPTOP_AGENT_SCRIPT = `#!/usr/bin/env node
/**
 * MYRA Full Laptop Companion Agent v5.0.0
 * Runs locally on 127.0.0.1:3847 AND optionally bridges securely via MYRA HTTPS Cloud Relay
 * so embedded preview iframes, standalone tabs, and mobile phones have full laptop access.
 */
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const PORT = 3847;
const HOST = '127.0.0.1';
const PLATFORM = os.platform();
const AGENT_VERSION = '5.0.0';

function readCliArg(flagName) {
  const idx = process.argv.indexOf(flagName);
  if (idx !== -1 && typeof process.argv[idx + 1] === 'string') {
    return process.argv[idx + 1].trim();
  }
  return '';
}

const BAKED_RELAY_ORIGIN = '__MYRA_RELAY_ORIGIN__';
const BAKED_PAIR_KEY = '__MYRA_PAIR_KEY__';
const RELAY_ORIGIN = (
  readCliArg('--relay') ||
  process.env.MYRA_RELAY_URL ||
  (!BAKED_RELAY_ORIGIN.startsWith('__MYRA_') ? BAKED_RELAY_ORIGIN : '')
).replace(/\\/+$/, '');
const PAIR_KEY = (
  readCliArg('--pair') ||
  process.env.MYRA_PAIR_KEY ||
  (!BAKED_PAIR_KEY.startsWith('__MYRA_') ? BAKED_PAIR_KEY : '')
).trim();

const CAPABILITIES = [
  'open_app',
  'open_url',
  'media_control',
  'window_control',
  'send_whatsapp',
  'system_info',
  'type_text',
  'press_hotkey',
  'mouse_action',
  'mouse_move_click',
  'brightness_control',
  'power_control',
  'take_screenshot',
  'capture_screen',
  'list_files',
  'list_drives',
  'read_file',
  'write_file',
  'open_path',
  'list_processes',
  'kill_process',
  'run_shell',
  'clipboard_get',
  'clipboard_set',
  'open_myra_chrome',
  'run_workflow',
];

const APP_MAP = {
  win32: {
    chrome: ['cmd', ['/c', 'start', '', 'chrome']],
    googlechrome: ['cmd', ['/c', 'start', '', 'chrome']],
    edge: ['cmd', ['/c', 'start', '', 'msedge']],
    msedge: ['cmd', ['/c', 'start', '', 'msedge']],
    firefox: ['cmd', ['/c', 'start', '', 'firefox']],
    brave: ['cmd', ['/c', 'start', '', 'brave']],
    vscode: ['cmd', ['/c', 'start', '', 'code']],
    code: ['cmd', ['/c', 'start', '', 'code']],
    notepad: ['notepad.exe', []],
    calculator: ['calc.exe', []],
    calc: ['calc.exe', []],
    terminal: ['cmd', ['/c', 'start', '', 'wt']],
    wt: ['cmd', ['/c', 'start', '', 'wt']],
    cmd: ['cmd', ['/c', 'start', '', 'cmd']],
    powershell: ['cmd', ['/c', 'start', '', 'powershell']],
    explorer: ['explorer.exe', []],
    files: ['explorer.exe', []],
    fileexplorer: ['explorer.exe', []],
    thispc: ['explorer.exe', []],
    spotify: ['cmd', ['/c', 'start', '', 'spotify:']],
    whatsapp: ['cmd', ['/c', 'start', '', 'whatsapp:']],
    settings: ['cmd', ['/c', 'start', '', 'ms-settings:']],
    vlc: ['cmd', ['/c', 'start', '', 'vlc']],
    paint: ['mspaint.exe', []],
    mspaint: ['mspaint.exe', []],
    word: ['cmd', ['/c', 'start', '', 'winword']],
    winword: ['cmd', ['/c', 'start', '', 'winword']],
    excel: ['cmd', ['/c', 'start', '', 'excel']],
    powerpoint: ['cmd', ['/c', 'start', '', 'powerpnt']],
    powerpnt: ['cmd', ['/c', 'start', '', 'powerpnt']],
    taskmanager: ['taskmgr.exe', []],
    taskmgr: ['taskmgr.exe', []],
    controlpanel: ['control.exe', []],
    control: ['control.exe', []],
    snippingtool: ['snippingtool.exe', []],
    camera: ['cmd', ['/c', 'start', '', 'microsoft.windows.camera:']],
    store: ['cmd', ['/c', 'start', '', 'ms-windows-store:']],
    clock: ['cmd', ['/c', 'start', '', 'ms-clock:']],
    photos: ['cmd', ['/c', 'start', '', 'ms-photos:']],
  },
  darwin: {
    chrome: ['open', ['-a', 'Google Chrome']],
    safari: ['open', ['-a', 'Safari']],
    firefox: ['open', ['-a', 'Firefox']],
    brave: ['open', ['-a', 'Brave Browser']],
    vscode: ['open', ['-a', 'Visual Studio Code']],
    code: ['open', ['-a', 'Visual Studio Code']],
    notes: ['open', ['-a', 'Notes']],
    calculator: ['open', ['-a', 'Calculator']],
    calc: ['open', ['-a', 'Calculator']],
    terminal: ['open', ['-a', 'Terminal']],
    finder: ['open', ['-a', 'Finder']],
    spotify: ['open', ['-a', 'Spotify']],
    whatsapp: ['open', ['-a', 'WhatsApp']],
    settings: ['open', ['-a', 'System Settings']],
    vlc: ['open', ['-a', 'VLC']],
  },
  linux: {
    chrome: ['google-chrome', []],
    firefox: ['firefox', []],
    vscode: ['code', []],
    code: ['code', []],
    calculator: ['gnome-calculator', []],
    calc: ['gnome-calculator', []],
    terminal: ['x-terminal-emulator', []],
    files: ['xdg-open', [os.homedir()]],
    spotify: ['spotify', []],
    vlc: ['vlc', []],
  },
};

function runExec(cmd, args, extraEnv = undefined) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        windowsHide: true,
        ...(extraEnv ? { env: { ...process.env, ...extraEnv } } : {}),
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || err.message));
        } else {
          resolve(stdout?.trim() || '');
        }
      }
    );
  });
}

async function openUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL provided.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const safeUrl = parsed.toString();
  if (PLATFORM === 'win32') {
    // Pass URL via env var so query strings containing '&' (WhatsApp / YouTube) are never split by cmd.exe
    await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process $env:MYRA_TARGET_URL'],
      { MYRA_TARGET_URL: safeUrl }
    );
  } else if (PLATFORM === 'darwin') {
    await runExec('open', [safeUrl]);
  } else {
    await runExec('xdg-open', [safeUrl]);
  }
  return { openedUrl: safeUrl };
}

async function sendWhatsApp(payload = {}) {
  const rawMessage = typeof payload.message === 'string' ? payload.message : '';
  const cleanMessage = rawMessage.replace(/\\r/g, '').trim().slice(0, 2000);
  if (!cleanMessage) {
    throw new Error('WhatsApp message text is required.');
  }

  const rawPhone = typeof payload.phone === 'string' ? payload.phone : '';
  const digits = rawPhone.replace(/[^\\d]/g, '');
  if (rawPhone.trim() && (digits.length < 7 || digits.length > 15)) {
    throw new Error('Phone number must contain 7 to 15 digits with country code.');
  }

  const rawName =
    typeof payload.contactName === 'string' ? payload.contactName : '';
  const cleanName = rawName
    .replace(/[\\r\\n\\t\\x00-\\x1f]/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim()
    .slice(0, 80);

  if (!digits && !cleanName) {
    throw new Error('Recipient phone number or contact name is required.');
  }

  const autoSend = payload.autoSend !== false;

  if (digits) {
    const waDesktopUri = \`whatsapp://send?phone=\${digits}&text=\${encodeURIComponent(cleanMessage)}\`;
    const waWebUrl = \`https://wa.me/\${digits}?text=\${encodeURIComponent(cleanMessage)}\`;

    if (PLATFORM === 'win32') {
      const ps = [
        "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MyraWaWin { [DllImport(\\"user32.dll\\")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport(\\"user32.dll\\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }';",
        'try { Start-Process $env:MYRA_WA_URI -ErrorAction Stop } catch { Write-Output "URI_FAIL"; exit 0 };',
        '$wa = $null;',
        'for ($i = 0; $i -lt 12; $i++) {',
        '  Start-Sleep -Milliseconds 350;',
        '  $wa = Get-Process | Where-Object { $_.ProcessName -match "WhatsApp" -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1;',
        '  if ($wa) { break }',
        '}',
        'if (-not $wa) { Write-Output "NO_DESKTOP_WINDOW"; exit 0 };',
        '[void][MyraWaWin]::ShowWindowAsync($wa.MainWindowHandle, 9);',
        '[void][MyraWaWin]::SetForegroundWindow($wa.MainWindowHandle);',
        '$ws = New-Object -ComObject WScript.Shell;',
        '[void]$ws.AppActivate($wa.Id);',
        'Start-Sleep -Milliseconds 1200;',
        'if ($env:MYRA_WA_AUTOSEND -eq "1") {',
        '  $ws.SendKeys("{ENTER}");',
        '  Write-Output "SENT_DESKTOP";',
        '} else {',
        '  Write-Output "OPENED_DESKTOP";',
        '}',
      ].join(' ');

      const out = await runExec(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', ps],
        {
          MYRA_WA_URI: waDesktopUri,
          MYRA_WA_AUTOSEND: autoSend ? '1' : '0',
        }
      );

      if (out === 'URI_FAIL') {
        await openUrl(waWebUrl);
        return {
          method: 'wa-me-web',
          sent: false,
          requiresManualSend: true,
          openedUrl: waWebUrl,
          phone: digits,
          contactName: cleanName || null,
        };
      }

      if (out === 'SENT_DESKTOP') {
        return {
          method: 'whatsapp-desktop-uri',
          sent: true,
          requiresManualSend: false,
          phone: digits,
          contactName: cleanName || null,
        };
      }

      return {
        method: 'whatsapp-desktop-uri',
        sent: false,
        requiresManualSend: true,
        phone: digits,
        contactName: cleanName || null,
        status: out || 'OPENED_DESKTOP',
      };
    }

    if (PLATFORM === 'darwin') {
      try {
        await runExec('open', [waDesktopUri]);
        return {
          method: 'whatsapp-desktop-uri',
          sent: false,
          requiresManualSend: true,
          phone: digits,
          contactName: cleanName || null,
        };
      } catch {
        await openUrl(waWebUrl);
        return {
          method: 'wa-me-web',
          sent: false,
          requiresManualSend: true,
          openedUrl: waWebUrl,
          phone: digits,
          contactName: cleanName || null,
        };
      }
    }

    await openUrl(waWebUrl);
    return {
      method: 'wa-me-web',
      sent: false,
      requiresManualSend: true,
      openedUrl: waWebUrl,
      phone: digits,
      contactName: cleanName || null,
    };
  }

  // Contact name lookup & message send via WhatsApp Desktop
  if (PLATFORM === 'win32') {
    const ps = [
      "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MyraWaWin { [DllImport(\\"user32.dll\\")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport(\\"user32.dll\\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }';",
      '$wa = Get-Process | Where-Object { $_.ProcessName -match "WhatsApp" -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1;',
      'if (-not $wa) {',
      '  try { Start-Process "whatsapp:" -ErrorAction Stop } catch {',
      '    $app = Get-StartApps | Where-Object { $_.Name -like "*WhatsApp*" } | Select-Object -First 1;',
      '    if ($app) { Start-Process explorer.exe ("shell:AppsFolder\\\\" + $app.AppID) }',
      '    else { throw "WhatsApp Desktop is not installed on this Windows PC." }',
      '  };',
      '  for ($i = 0; $i -lt 14; $i++) {',
      '    Start-Sleep -Milliseconds 450;',
      '    $wa = Get-Process | Where-Object { $_.ProcessName -match "WhatsApp" -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1;',
      '    if ($wa) { break }',
      '  }',
      '}',
      'if (-not $wa) { throw "Could not find or open the WhatsApp Desktop window." };',
      '[void][MyraWaWin]::ShowWindowAsync($wa.MainWindowHandle, 9);',
      '[void][MyraWaWin]::SetForegroundWindow($wa.MainWindowHandle);',
      '$ws = New-Object -ComObject WScript.Shell;',
      '[void]$ws.AppActivate($wa.Id);',
      'Start-Sleep -Milliseconds 550;',
      '$ws.SendKeys("^f");',
      'Start-Sleep -Milliseconds 350;',
      '$ws.SendKeys("^a");',
      'Set-Clipboard -Value $env:MYRA_WA_CONTACT;',
      'Start-Sleep -Milliseconds 100;',
      '$ws.SendKeys("^v");',
      'Start-Sleep -Milliseconds 1000;',
      '$ws.SendKeys("{DOWN}");',
      'Start-Sleep -Milliseconds 200;',
      '$ws.SendKeys("{ENTER}");',
      'Start-Sleep -Milliseconds 500;',
      'Set-Clipboard -Value $env:MYRA_WA_TEXT;',
      'Start-Sleep -Milliseconds 100;',
      '$ws.SendKeys("^v");',
      'Start-Sleep -Milliseconds 300;',
      'if ($env:MYRA_WA_AUTOSEND -eq "1") {',
      '  $ws.SendKeys("{ENTER}");',
      '  Write-Output "SENT_BY_SEARCH";',
      '} else {',
      '  Write-Output "DRAFTED_BY_SEARCH";',
      '}',
    ].join(' ');

    const out = await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      {
        MYRA_WA_CONTACT: cleanName,
        MYRA_WA_TEXT: cleanMessage,
        MYRA_WA_AUTOSEND: autoSend ? '1' : '0',
      }
    );

    return {
      method: 'whatsapp-desktop-search',
      sent: out === 'SENT_BY_SEARCH',
      requiresManualSend: out !== 'SENT_BY_SEARCH',
      contactName: cleanName,
      phone: null,
    };
  }

  throw new Error(
    'Contact-name WhatsApp search automation is supported on Windows WhatsApp Desktop. Save the phone number in Saved Contacts to send via wa.me.'
  );
}


async function openApp(rawName) {
  const displayQuery = String(rawName || '')
    .trim()
    .replace(/[^a-zA-Z0-9 ._+()-]/g, '')
    .slice(0, 60);
  const key = displayQuery
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!key) throw new Error('Application name is required.');

  const platformApps = APP_MAP[PLATFORM] || {};
  const mapped = platformApps[key];
  if (mapped) {
    await runExec(mapped[0], mapped[1]);
    return { openedApp: displayQuery, method: 'alias' };
  }

  if (PLATFORM === 'win32') {
    // Safe dynamic lookup across Windows Start Menu Apps and PATH executables via env var (zero command injection)
    const ps = [
      '$q = $env:MYRA_APP_QUERY;',
      '$match = Get-StartApps | Where-Object { $_.Name -like "*$q*" } | Select-Object -First 1;',
      'if ($match) {',
      '  Start-Process explorer.exe ("shell:AppsFolder\\\\" + $match.AppID);',
      '  Write-Output ("STARTAPP:" + $match.Name);',
      '} else {',
      '  $cmd = Get-Command $q -ErrorAction SilentlyContinue | Select-Object -First 1;',
      '  if ($cmd) {',
      '    Start-Process $cmd.Source;',
      '    Write-Output ("CMD:" + $cmd.Name);',
      '  } else {',
      '    $alt = Get-Command ($q + ".exe") -ErrorAction SilentlyContinue | Select-Object -First 1;',
      '    if ($alt) { Start-Process $alt.Source; Write-Output ("CMD:" + $alt.Name); }',
      '    else { throw ("Application not found: " + $q); }',
      '  }',
      '}',
    ].join(' ');
    const out = await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { MYRA_APP_QUERY: displayQuery }
    );
    return { openedApp: out || displayQuery, method: 'windows-search' };
  }

  if (PLATFORM === 'darwin') {
    await runExec('open', ['-a', displayQuery]);
    return { openedApp: displayQuery, method: 'macos-open' };
  }

  await runExec(key, []);
  return { openedApp: displayQuery, method: 'linux-exec' };
}

async function windowControl(command, rawTarget) {
  const cleanCmd = String(command || 'minimize').toLowerCase().trim();
  const validCmds = ['minimize', 'minimize_all', 'maximize', 'restore', 'close_app'];
  if (!validCmds.includes(cleanCmd)) {
    throw new Error(\`Unsupported window command: \${cleanCmd}\`);
  }
  const target = String(rawTarget || '')
    .trim()
    .replace(/[^a-zA-Z0-9 ._+()-]/g, '')
    .slice(0, 60);

  if (PLATFORM === 'win32') {
    if (cleanCmd === 'minimize_all') {
      const ps = '(New-Object -ComObject Shell.Application).MinimizeAll()';
      await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
      return { command: cleanCmd, affected: 'all windows' };
    }

    if (cleanCmd === 'restore' && !target) {
      const ps = '(New-Object -ComObject Shell.Application).UndoMinimizeAll()';
      await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
      return { command: cleanCmd, affected: 'all windows' };
    }

    const ps = [
      "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MyraWin { [DllImport(\\"user32.dll\\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\\"user32.dll\\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); [DllImport(\\"user32.dll\\")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId); }';",
      '$cmd = $env:MYRA_WIN_CMD;',
      '$target = $env:MYRA_WIN_TARGET;',
      '$showCode = if ($cmd -eq "minimize") { 6 } elseif ($cmd -eq "maximize") { 3 } else { 9 };',
      'if (-not [string]::IsNullOrWhiteSpace($target)) {',
      '  $procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$target*" -or $_.MainWindowTitle -like "*$target*") };',
      '  if (-not $procs) { throw ("No open window found matching: " + $target); }',
      '  $count = 0;',
      '  foreach ($p in $procs) {',
      '    if ($cmd -eq "close_app") { [void]$p.CloseMainWindow(); } else { [void][MyraWin]::ShowWindowAsync($p.MainWindowHandle, $showCode); }',
      '    $count++;',
      '  }',
      '  Write-Output ("TARGET_COUNT:" + $count);',
      '} else {',
      '  $hwnd = [MyraWin]::GetForegroundWindow();',
      '  if ($hwnd -eq [IntPtr]::Zero) { throw "No active foreground window found."; }',
      '  if ($cmd -eq "close_app") {',
      '    [uint32]$fgPid = 0;',
      '    [void][MyraWin]::GetWindowThreadProcessId($hwnd, [ref]$fgPid);',
      '    if ($fgPid -eq 0) { throw "Could not resolve foreground window process."; }',
      '    [void](Get-Process -Id $fgPid).CloseMainWindow();',
      '    Write-Output ("FOREGROUND_CLOSED:" + $fgPid);',
      '  } else {',
      '    [void][MyraWin]::ShowWindowAsync($hwnd, $showCode);',
      '    Write-Output "FOREGROUND";',
      '  }',
      '}',
    ].join(' ');

    const out = await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { MYRA_WIN_CMD: cleanCmd, MYRA_WIN_TARGET: target }
    );
    return { command: cleanCmd, target: target || 'active window', result: out };
  }

  if (PLATFORM === 'darwin') {
    if (cleanCmd === 'minimize_all') {
      await runExec('osascript', [
        '-e',
        'tell application "System Events" to set visible of every process whose visible is true and name is not "Finder" to false',
      ]);
      return { command: cleanCmd, affected: 'all windows' };
    }
    if (target) {
      const script =
        cleanCmd === 'close_app'
          ? 'on run argv\\n tell application (item 1 of argv) to quit\\nend run'
          : 'on run argv\\n tell application "System Events" to set visible of process (item 1 of argv) to ' +
            (cleanCmd === 'minimize' ? 'false' : 'true') +
            '\\nend run';
      await runExec('osascript', ['-e', script, target]);
      return { command: cleanCmd, target };
    }
    if (cleanCmd === 'minimize') {
      await runExec('osascript', [
        '-e',
        'tell application "System Events" to keystroke "m" using command down',
      ]);
      return { command: cleanCmd, target: 'active window' };
    }
    throw new Error(\`Window command "\${cleanCmd}" needs a target app on macOS.\`);
  }

  if (cleanCmd === 'minimize_all') {
    await runExec('wmctrl', ['-k', 'on']);
    return { command: cleanCmd, affected: 'all windows' };
  }
  if (cleanCmd === 'minimize') {
    await runExec('xdotool', ['getactivewindow', 'windowminimize']);
    return { command: cleanCmd, target: 'active window' };
  }
  throw new Error(\`Window command "\${cleanCmd}" is not supported on this Linux setup.\`);
}

async function mediaControl(action) {
  const clean = String(action || '').toLowerCase().trim();
  if (PLATFORM === 'win32') {
    const keyMap = {
      volume_down: 174,
      volume_up: 175,
      mute: 173,
      next_track: 176,
      prev_track: 177,
      play_pause: 179,
    };
    const vk = keyMap[clean];
    if (!vk) throw new Error(\`Unsupported media action: \${clean}\`);
    const ps = \`$w = New-Object -ComObject WScript.Shell; $w.SendKeys([char]\${vk})\`;
    await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
    return { action: clean };
  }

  if (PLATFORM === 'darwin') {
    const scriptMap = {
      volume_up: 'set volume output volume ((output volume of (get volume settings)) + 10)',
      volume_down: 'set volume output volume ((output volume of (get volume settings)) - 10)',
      mute: 'set volume output muted (not (output muted of (get volume settings)))',
      play_pause: 'tell application "System Events" to key code 16 using {command down}',
    };
    const script = scriptMap[clean];
    if (!script) throw new Error(\`Unsupported macOS media action: \${clean}\`);
    await runExec('osascript', ['-e', script]);
    return { action: clean };
  }

  const linuxMap = {
    volume_up: ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+10%']],
    volume_down: ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-10%']],
    mute: ['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']],
    play_pause: ['playerctl', ['play-pause']],
    next_track: ['playerctl', ['next']],
    prev_track: ['playerctl', ['previous']],
  };
  const cmd = linuxMap[clean];
  if (!cmd) throw new Error(\`Unsupported Linux media action: \${clean}\`);
  await runExec(cmd[0], cmd[1]);
  return { action: clean };
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function focusAppWindowWin32(targetApp) {
  const clean = String(targetApp || '')
    .trim()
    .replace(/[^a-zA-Z0-9 ._+()-]/g, '')
    .slice(0, 60);
  if (!clean) return;
  const ps = [
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MyraFocusWin { [DllImport(\\"user32.dll\\")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport(\\"user32.dll\\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }';",
    '$t = $env:MYRA_FOCUS_TARGET;',
    '$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$t*" -or $_.MainWindowTitle -like "*$t*") } | Select-Object -First 1;',
    'if ($p) { [void][MyraFocusWin]::ShowWindowAsync($p.MainWindowHandle, 9); [void][MyraFocusWin]::SetForegroundWindow($p.MainWindowHandle); Start-Sleep -Milliseconds 220; }',
  ].join(' ');
  await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
    MYRA_FOCUS_TARGET: clean,
  });
}

async function typeText(payload = {}) {
  const rawText = typeof payload.text === 'string' ? payload.text : '';
  const cleanText = rawText.replace(/\\r/g, '').slice(0, 4000);
  if (!cleanText) {
    throw new Error('Text to type is required.');
  }
  const pressEnter = payload.pressEnter === true;
  const targetApp =
    typeof payload.targetApp === 'string' ? payload.targetApp.trim() : '';

  if (PLATFORM === 'win32') {
    if (targetApp) {
      await focusAppWindowWin32(targetApp);
    }
    const ps = [
      'Set-Clipboard -Value $env:MYRA_TYPE_TEXT;',
      'Start-Sleep -Milliseconds 120;',
      '$ws = New-Object -ComObject WScript.Shell;',
      '$ws.SendKeys("^v");',
      'if ($env:MYRA_TYPE_ENTER -eq "1") { Start-Sleep -Milliseconds 100; $ws.SendKeys("{ENTER}"); }',
    ].join(' ');
    await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      MYRA_TYPE_TEXT: cleanText,
      MYRA_TYPE_ENTER: pressEnter ? '1' : '0',
    });
    return { typedLength: cleanText.length, pressEnter, targetApp: targetApp || null };
  }

  if (PLATFORM === 'darwin') {
    const script =
      'on run argv\\n set the clipboard to (item 1 of argv)\\n tell application "System Events"\\n keystroke "v" using command down\\n' +
      (pressEnter ? ' key code 36\\n' : '') +
      ' end tell\\nend run';
    await runExec('osascript', ['-e', script, cleanText]);
    return { typedLength: cleanText.length, pressEnter };
  }

  await runExec('xdotool', ['type', '--delay', '12', cleanText]);
  if (pressEnter) {
    await runExec('xdotool', ['key', 'Return']);
  }
  return { typedLength: cleanText.length, pressEnter };
}

const WIN_HOTKEY_MAP = {
  'ctrl+c': '^c',
  'ctrl+v': '^v',
  'ctrl+x': '^x',
  'ctrl+a': '^a',
  'ctrl+s': '^s',
  'ctrl+z': '^z',
  'ctrl+y': '^y',
  'ctrl+w': '^w',
  'ctrl+t': '^t',
  'ctrl+n': '^n',
  'ctrl+f': '^f',
  'ctrl+tab': '^{TAB}',
  'ctrl+shift+t': '^+t',
  'alt+tab': '%{TAB}',
  'alt+f4': '%{F4}',
  enter: '{ENTER}',
  escape: '{ESC}',
  esc: '{ESC}',
  tab: '{TAB}',
  backspace: '{BACKSPACE}',
  space: ' ',
  up: '{UP}',
  down: '{DOWN}',
  left: '{LEFT}',
  right: '{RIGHT}',
  pageup: '{PGUP}',
  pagedown: '{PGDN}',
  home: '{HOME}',
  end: '{END}',
  delete: '{DELETE}',
  f5: '{F5}',
  f11: '{F11}',
  'win+d': 'WIN_D',
  'win+e': 'WIN_E',
  'win+l': 'WIN_L',
};

async function pressHotkey(payload = {}) {
  const rawShortcut = String(payload.shortcut || '')
    .toLowerCase()
    .replace(/\\s+/g, '')
    .replace(/control/g, 'ctrl')
    .replace(/return/g, 'enter')
    .trim();
  const mapped = WIN_HOTKEY_MAP[rawShortcut];
  if (!mapped) {
    throw new Error(
      \`Unsupported shortcut "\${rawShortcut}". Allowed: \${Object.keys(WIN_HOTKEY_MAP).join(', ')}\`
    );
  }
  const targetApp =
    typeof payload.targetApp === 'string' ? payload.targetApp.trim() : '';

  if (PLATFORM === 'win32') {
    if (targetApp) {
      await focusAppWindowWin32(targetApp);
    }
    if (mapped === 'WIN_D') {
      await runExec('powershell', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(New-Object -ComObject Shell.Application).MinimizeAll()',
      ]);
    } else if (mapped === 'WIN_E') {
      await runExec('explorer.exe', []);
    } else if (mapped === 'WIN_L') {
      await runExec('rundll32.exe', ['user32.dll,LockWorkStation']);
    } else {
      await runExec(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys($env:MYRA_HOTKEY)',
        ],
        { MYRA_HOTKEY: mapped }
      );
    }
    return { shortcut: rawShortcut, targetApp: targetApp || null };
  }

  if (PLATFORM === 'darwin') {
    const macMap = {
      'ctrl+c': 'tell application "System Events" to keystroke "c" using command down',
      'ctrl+v': 'tell application "System Events" to keystroke "v" using command down',
      'ctrl+x': 'tell application "System Events" to keystroke "x" using command down',
      'ctrl+a': 'tell application "System Events" to keystroke "a" using command down',
      'ctrl+s': 'tell application "System Events" to keystroke "s" using command down',
      'ctrl+z': 'tell application "System Events" to keystroke "z" using command down',
      'ctrl+w': 'tell application "System Events" to keystroke "w" using command down',
      'ctrl+t': 'tell application "System Events" to keystroke "t" using command down',
      'ctrl+f': 'tell application "System Events" to keystroke "f" using command down',
      enter: 'tell application "System Events" to key code 36',
      escape: 'tell application "System Events" to key code 53',
      esc: 'tell application "System Events" to key code 53',
      tab: 'tell application "System Events" to key code 48',
    };
    const script = macMap[rawShortcut];
    if (!script) throw new Error(\`Shortcut "\${rawShortcut}" is not mapped on macOS.\`);
    await runExec('osascript', ['-e', script]);
    return { shortcut: rawShortcut };
  }

  const linuxKey = rawShortcut
    .replace('enter', 'Return')
    .replace('escape', 'Escape')
    .replace('esc', 'Escape');
  await runExec('xdotool', ['key', linuxKey]);
  return { shortcut: rawShortcut };
}

async function mouseAction(payload = {}) {
  const action = String(payload.action || 'click').toLowerCase().trim();
  const allowed = ['click', 'double_click', 'right_click', 'scroll_up', 'scroll_down'];
  if (!allowed.includes(action)) {
    throw new Error(\`Unsupported mouse action: \${action}\`);
  }
  const amount = Math.max(1, Math.min(10, Math.round(Number(payload.amount || 4) || 4)));

  if (PLATFORM === 'win32') {
    const ps = [
      "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MyraMouse { [DllImport(\\"user32.dll\\")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo); }';",
      '$a = $env:MYRA_MOUSE_ACTION;',
      '$n = [int]$env:MYRA_MOUSE_AMOUNT;',
      'if ($a -eq "click") { [MyraMouse]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [MyraMouse]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero); }',
      'elseif ($a -eq "double_click") { [MyraMouse]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [MyraMouse]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [MyraMouse]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [MyraMouse]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero); }',
      'elseif ($a -eq "right_click") { [MyraMouse]::mouse_event(0x0008,0,0,0,[UIntPtr]::Zero); [MyraMouse]::mouse_event(0x0010,0,0,0,[UIntPtr]::Zero); }',
      'elseif ($a -eq "scroll_up") { [MyraMouse]::mouse_event(0x0800,0,0,(120 * $n),[UIntPtr]::Zero); }',
      'elseif ($a -eq "scroll_down") { [MyraMouse]::mouse_event(0x0800,0,0,(-120 * $n),[UIntPtr]::Zero); }',
    ].join(' ');
    await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      MYRA_MOUSE_ACTION: action,
      MYRA_MOUSE_AMOUNT: String(amount),
    });
    return { action, amount };
  }

  if (PLATFORM === 'linux') {
    const map = {
      click: ['click', '1'],
      double_click: ['click', '--repeat', '2', '1'],
      right_click: ['click', '3'],
      scroll_up: ['click', '--repeat', String(amount), '4'],
      scroll_down: ['click', '--repeat', String(amount), '5'],
    };
    await runExec('xdotool', map[action]);
    return { action, amount };
  }

  throw new Error('Mouse automation requires Windows or Linux xdotool.');
}

async function brightnessControl(payload = {}) {
  const mode = String(payload.mode || 'set').toLowerCase().trim();
  const targetLevel =
    payload.level !== undefined && Number.isFinite(Number(payload.level))
      ? Math.max(0, Math.min(100, Math.round(Number(payload.level))))
      : null;

  if (PLATFORM === 'win32') {
    const ps = [
      '$m = $env:MYRA_BRIGHT_MODE;',
      '$lvl = $env:MYRA_BRIGHT_LEVEL;',
      '$curObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1;',
      'if (-not $curObj) { throw "Display brightness control is not supported on this monitor (external HDMI/DP monitors use hardware buttons)." }',
      '$cur = [int]$curObj.CurrentBrightness;',
      '$next = if ($m -eq "up") { [Math]::Min(100, $cur + 15) } elseif ($m -eq "down") { [Math]::Max(5, $cur - 15) } else { [int]$lvl };',
      '$methods = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1;',
      'Invoke-CimMethod -InputObject $methods -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$next } | Out-Null;',
      'Write-Output $next;',
    ].join(' ');
    const out = await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      {
        MYRA_BRIGHT_MODE: mode,
        MYRA_BRIGHT_LEVEL: String(targetLevel ?? 70),
      }
    );
    return { brightness: Number(out) || targetLevel || 70 };
  }

  if (PLATFORM === 'darwin') {
    const key = mode === 'down' ? 145 : 144;
    await runExec('osascript', [
      '-e',
      \`tell application "System Events" to key code \${key}\`,
    ]);
    return { mode };
  }

  const arg = mode === 'up' ? '+15%' : mode === 'down' ? '15%-' : \`\${targetLevel ?? 70}%\`;
  await runExec('brightnessctl', ['set', arg]);
  return { mode, level: targetLevel };
}

async function powerControl(payload = {}) {
  const command = String(payload.command || '').toLowerCase().trim();
  const allowed = ['lock', 'sleep', 'shutdown', 'restart', 'cancel_shutdown'];
  if (!allowed.includes(command)) {
    throw new Error(\`Unsupported power command: \${command}\`);
  }

  if (PLATFORM === 'win32') {
    if (command === 'lock') {
      await runExec('rundll32.exe', ['user32.dll,LockWorkStation']);
      return { command, message: 'Laptop screen locked.' };
    }
    if (command === 'sleep') {
      await runExec('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']);
      return { command, message: 'Laptop entering sleep mode.' };
    }
    if (command === 'shutdown') {
      await runExec('shutdown.exe', ['/s', '/t', '15', '/c', 'MYRA scheduled shutdown in 15 seconds']);
      return { command, message: 'Shutdown scheduled in 15 seconds (say cancel shutdown to abort).' };
    }
    if (command === 'restart') {
      await runExec('shutdown.exe', ['/r', '/t', '15', '/c', 'MYRA scheduled restart in 15 seconds']);
      return { command, message: 'Restart scheduled in 15 seconds (say cancel shutdown to abort).' };
    }
    await runExec('shutdown.exe', ['/a']);
    return { command, message: 'Scheduled shutdown/restart cancelled.' };
  }

  if (PLATFORM === 'darwin') {
    if (command === 'lock') {
      await runExec('pmset', ['displaysleepnow']);
      return { command, message: 'Display slept/locked.' };
    }
    if (command === 'sleep') {
      await runExec('pmset', ['sleepnow']);
      return { command, message: 'Mac entering sleep mode.' };
    }
    throw new Error(\`Power command "\${command}" requires admin privileges on macOS.\`);
  }

  if (command === 'lock') {
    await runExec('loginctl', ['lock-session']);
    return { command, message: 'Screen locked.' };
  }
  if (command === 'sleep') {
    await runExec('systemctl', ['suspend']);
    return { command, message: 'Laptop suspended.' };
  }
  throw new Error(\`Power command "\${command}" is restricted on Linux.\`);
}

async function takeScreenshot() {
  const desktopDir = os.homedir() + '/Desktop';
  const baseDir = fs.existsSync(desktopDir) ? desktopDir : os.homedir();
  const outDir = baseDir + '/MYRA-Screenshots';
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filePath = outDir + '/myra-shot-' + stamp + '.png';

  if (PLATFORM === 'win32') {
    const ps = [
      'Add-Type -AssemblyName System.Windows.Forms,System.Drawing;',
      '$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;',
      '$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height);',
      '$g = [System.Drawing.Graphics]::FromImage($bmp);',
      '$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size);',
      '$bmp.Save($env:MYRA_SHOT_PATH, [System.Drawing.Imaging.ImageFormat]::Png);',
      '$g.Dispose(); $bmp.Dispose();',
      'Write-Output ($bounds.Width.ToString() + "x" + $bounds.Height.ToString());',
    ].join(' ');
    const dims = await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { MYRA_SHOT_PATH: filePath }
    );
    return { savedPath: filePath, resolution: dims || null };
  }

  if (PLATFORM === 'darwin') {
    await runExec('screencapture', ['-x', filePath]);
    return { savedPath: filePath, resolution: null };
  }

  await runExec('scrot', [filePath]);
  return { savedPath: filePath, resolution: null };
}

async function captureScreenBase64() {
  if (PLATFORM === 'win32') {
    const ps = [
      'Add-Type -AssemblyName System.Windows.Forms,System.Drawing;',
      '$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;',
      '$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height);',
      '$g = [System.Drawing.Graphics]::FromImage($bmp);',
      '$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size);',
      '$ms = New-Object System.IO.MemoryStream;',
      '$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" } | Select-Object -First 1;',
      '$ep = New-Object System.Drawing.Imaging.EncoderParameters(1);',
      '$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]65);',
      'if ($enc) { $bmp.Save($ms, $enc, $ep) } else { $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png) };',
      '$b64 = [Convert]::ToBase64String($ms.ToArray());',
      '$ms.Dispose(); $g.Dispose(); $bmp.Dispose();',
      'Write-Output ($bounds.Width.ToString() + "x" + $bounds.Height.ToString() + "|" + $b64);',
    ].join(' ');
    const out = await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
    const sep = out.indexOf('|');
    if (sep <= 0) throw new Error('Failed to capture Windows screen.');
    const dims = out.slice(0, sep);
    const b64 = out.slice(sep + 1);
    const [w, h] = dims.split('x').map((n) => Number(n) || 0);
    return { imageDataUrl: \`data:image/jpeg;base64,\${b64}\`, width: w, height: h };
  }

  const tmpFile = path.join(os.tmpdir(), \`myra-live-\${Date.now()}.png\`);
  try {
    if (PLATFORM === 'darwin') {
      await runExec('screencapture', ['-x', '-t', 'jpg', tmpFile]);
    } else {
      await runExec('scrot', [tmpFile]);
    }
    const buf = fs.readFileSync(tmpFile);
    const mime = PLATFORM === 'darwin' ? 'image/jpeg' : 'image/png';
    return { imageDataUrl: \`data:\${mime};base64,\${buf.toString('base64')}\`, width: 0, height: 0 };
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
}

async function mouseMoveClick(payload = {}) {
  const xPct = Math.max(0, Math.min(1, Number(payload.xPct ?? 0.5)));
  const yPct = Math.max(0, Math.min(1, Number(payload.yPct ?? 0.5)));
  const button = String(payload.button || 'left').toLowerCase().trim();
  if (!['left', 'right', 'double'].includes(button)) {
    throw new Error('Unsupported mouse button.');
  }

  if (PLATFORM === 'win32') {
    const ps = [
      'Add-Type -AssemblyName System.Windows.Forms;',
      "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MyraPtr { [DllImport(\\"user32.dll\\")] public static extern bool SetCursorPos(int X, int Y); [DllImport(\\"user32.dll\\")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo); }';",
      '$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;',
      '$x = [int]([double]$env:MYRA_XPCT * $b.Width);',
      '$y = [int]([double]$env:MYRA_YPCT * $b.Height);',
      '[void][MyraPtr]::SetCursorPos($x, $y);',
      'Start-Sleep -Milliseconds 40;',
      '$btn = $env:MYRA_BTN;',
      'if ($btn -eq "right") { [MyraPtr]::mouse_event(0x0008,0,0,0,[UIntPtr]::Zero); [MyraPtr]::mouse_event(0x0010,0,0,0,[UIntPtr]::Zero); }',
      'elseif ($btn -eq "double") { [MyraPtr]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [MyraPtr]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [MyraPtr]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [MyraPtr]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero); }',
      'else { [MyraPtr]::mouse_event(0x0002,0,0,0,[UIntPtr]::Zero); [MyraPtr]::mouse_event(0x0004,0,0,0,[UIntPtr]::Zero); }',
      'Write-Output ($x.ToString() + "," + $y.ToString());',
    ].join(' ');
    const coords = await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      MYRA_XPCT: String(xPct),
      MYRA_YPCT: String(yPct),
      MYRA_BTN: button,
    });
    return { clickedAt: coords, button };
  }

  throw new Error('Remote coordinate clicking is supported on Windows.');
}

function resolveQuickDir(rawPath) {
  const home = os.homedir();
  const s = typeof rawPath === 'string' ? rawPath.trim() : '';
  if (!s || s.toLowerCase() === 'home') return home;
  const low = s.toLowerCase();
  if (low === 'desktop') return path.join(home, 'Desktop');
  if (low === 'downloads') return path.join(home, 'Downloads');
  if (low === 'documents') return path.join(home, 'Documents');
  if (low === 'pictures') return path.join(home, 'Pictures');
  return path.resolve(s);
}

async function listDrives() {
  if (PLATFORM === 'win32') {
    const ps =
      'Get-CimInstance -ClassName Win32_LogicalDisk -ErrorAction SilentlyContinue | Select-Object DeviceID, VolumeName, FreeSpace, Size | ConvertTo-Json -Compress';
    try {
      const out = await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
      if (out) {
        const parsed = JSON.parse(out);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        const entries = list
          .filter((d) => d && d.DeviceID)
          .map((d) => {
            const dev = String(d.DeviceID).replace(/\\\\+$/, '');
            const vol = d.VolumeName ? \` (\${String(d.VolumeName)})\` : '';
            return {
              name: \`\${dev}\\\\\${vol}\`,
              path: \`\${dev}\\\\\`,
              isDir: true,
              sizeBytes: Number(d.Size || 0),
            };
          });
        if (entries.length > 0) {
          return { currentPath: 'Drives', parentPath: null, entries };
        }
      }
    } catch {}
    const fallback = [];
    for (const letter of ['C', 'D', 'E', 'F', 'G']) {
      const root = \`\${letter}:\\\\\`;
      if (fs.existsSync(root)) {
        fallback.push({ name: root, path: root, isDir: true, sizeBytes: 0 });
      }
    }
    return { currentPath: 'Drives', parentPath: null, entries: fallback };
  }
  const entries = [
    { name: '/ (Root)', path: '/', isDir: true, sizeBytes: 0 },
    { name: 'Home', path: os.homedir(), isDir: true, sizeBytes: 0 },
  ];
  if (PLATFORM === 'darwin' && fs.existsSync('/Volumes')) {
    entries.push({ name: 'Volumes', path: '/Volumes', isDir: true, sizeBytes: 0 });
  }
  return { currentPath: 'Drives', parentPath: null, entries };
}

async function listFiles(payload = {}) {
  const rawDir = typeof payload.dirPath === 'string' ? payload.dirPath.trim().toLowerCase() : '';
  if (rawDir === 'drives' || rawDir === 'roots') {
    return listDrives();
  }
  const targetDir = resolveQuickDir(payload.dirPath);
  const stat = fs.statSync(targetDir);
  if (!stat.isDirectory()) {
    throw new Error('Target path is not a directory.');
  }
  const dirents = fs.readdirSync(targetDir, { withFileTypes: true });
  const entries = [];
  for (const d of dirents) {
    if (d.name.startsWith('$') || d.name === 'System Volume Information') continue;
    const full = path.join(targetDir, d.name);
    let sizeBytes = 0;
    let isDir = d.isDirectory();
    try {
      if (!isDir) {
        sizeBytes = fs.statSync(full).size;
      }
    } catch {}
    entries.push({
      name: d.name,
      path: full,
      isDir,
      sizeBytes,
    });
    if (entries.length >= 200) break;
  }
  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  const parentPath = path.dirname(targetDir);
  return {
    currentPath: targetDir,
    parentPath: parentPath !== targetDir ? parentPath : 'drives',
    entries,
  };
}

async function readLaptopFile(payload = {}) {
  const raw = typeof payload.filePath === 'string' ? payload.filePath.trim() : '';
  if (!raw) throw new Error('File path is required.');
  const target = path.resolve(raw);
  if (!fs.existsSync(target)) throw new Error(\`File does not exist: \${target}\`);
  const stat = fs.statSync(target);
  if (stat.isDirectory()) throw new Error('Target path is a directory, not a file.');
  const maxBytes = Math.max(1024, Math.min(128 * 1024, Number(payload.maxBytes || 65536)));
  const fd = fs.openSync(target, 'r');
  try {
    const readLen = Math.min(stat.size, maxBytes);
    const buf = Buffer.alloc(readLen);
    fs.readSync(fd, buf, 0, readLen, 0);
    const hasNull = buf.includes(0);
    if (hasNull) {
      throw new Error('Binary file cannot be previewed as text. Use Open Path to launch it.');
    }
    return {
      filePath: target,
      sizeBytes: stat.size,
      truncated: stat.size > readLen,
      content: buf.toString('utf8'),
    };
  } finally {
    fs.closeSync(fd);
  }
}

async function writeLaptopFile(payload = {}) {
  const raw = typeof payload.filePath === 'string' ? payload.filePath.trim() : '';
  if (!raw) throw new Error('File path is required.');
  const content = typeof payload.content === 'string' ? payload.content : '';
  if (content.length > 262144) throw new Error('Content exceeds 256KB write limit.');
  const target = path.resolve(raw);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (payload.append === true) {
    fs.appendFileSync(target, content, 'utf8');
  } else {
    fs.writeFileSync(target, content, 'utf8');
  }
  return {
    filePath: target,
    bytesWritten: Buffer.byteLength(content, 'utf8'),
    appended: payload.append === true,
  };
}

function runShellCommand(payload = {}) {
  const command = typeof payload.command === 'string' ? payload.command.trim() : '';
  if (!command) throw new Error('Command is required.');
  if (command.length > 4000) throw new Error('Command exceeds 4000 characters.');
  const cwd =
    typeof payload.cwd === 'string' && payload.cwd.trim() && fs.existsSync(payload.cwd.trim())
      ? payload.cwd.trim()
      : os.homedir();

  return new Promise((resolve, reject) => {
    const cmd = PLATFORM === 'win32' ? 'powershell' : '/bin/sh';
    const args =
      PLATFORM === 'win32'
        ? ['-NoProfile', '-NonInteractive', '-Command', command]
        : ['-c', command];
    execFile(
      cmd,
      args,
      { cwd, windowsHide: true, timeout: 20000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err && err.code === 'ENOENT') {
          reject(new Error(err.message));
          return;
        }
        resolve({
          command,
          cwd,
          exitCode: typeof err?.code === 'number' ? err.code : err ? 1 : 0,
          stdout: (stdout || '').trim().slice(0, 24000),
          stderr: (stderr || '').trim().slice(0, 12000),
        });
      }
    );
  });
}

async function clipboardGet() {
  if (PLATFORM === 'win32') {
    const text = await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard -Raw']);
    return { text };
  }
  if (PLATFORM === 'darwin') {
    const text = await runExec('pbpaste', []);
    return { text };
  }
  const text = await runExec('xclip', ['-o', '-selection', 'clipboard']);
  return { text };
}

async function clipboardSet(payload = {}) {
  const text = typeof payload.text === 'string' ? payload.text.slice(0, 32000) : '';
  if (!text) throw new Error('Clipboard text is required.');
  if (PLATFORM === 'win32') {
    await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -Value $env:MYRA_CLIP_TEXT'], {
      MYRA_CLIP_TEXT: text,
    });
    return { length: text.length };
  }
  throw new Error('Clipboard write via agent is supported on Windows.');
}

async function killProcess(payload = {}) {
  const pid = Number(payload.pid);
  const name = typeof payload.name === 'string' ? payload.name.trim().replace(/[^a-zA-Z0-9 ._-]/g, '') : '';
  if (Number.isFinite(pid) && pid > 0) {
    if (PLATFORM === 'win32') {
      await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', \`Stop-Process -Id \${Math.round(pid)} -Force -ErrorAction Stop\`]);
    } else {
      process.kill(Math.round(pid), 'SIGTERM');
    }
    return { killedPid: Math.round(pid) };
  }
  if (name) {
    if (PLATFORM === 'win32') {
      await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Stop-Process -Name $env:MYRA_KILL_NAME -Force -ErrorAction Stop'], {
        MYRA_KILL_NAME: name,
      });
    } else {
      await runExec('pkill', ['-f', name]);
    }
    return { killedName: name };
  }
  throw new Error('Process PID or name is required.');
}

async function openPath(payload = {}) {
  const raw = typeof payload.targetPath === 'string' ? payload.targetPath.trim() : '';
  if (!raw) throw new Error('File or folder path is required.');
  const target = path.resolve(raw);
  if (!fs.existsSync(target)) {
    throw new Error(\`Path does not exist: \${target}\`);
  }
  if (PLATFORM === 'win32') {
    await runExec(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:MYRA_OPEN_PATH'],
      { MYRA_OPEN_PATH: target }
    );
  } else if (PLATFORM === 'darwin') {
    await runExec('open', [target]);
  } else {
    await runExec('xdg-open', [target]);
  }
  return { openedPath: target };
}

async function listProcesses() {
  if (PLATFORM === 'win32') {
    const ps =
      'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Select-Object -First 35 @{n="pid";e={$_.Id}},@{n="name";e={$_.ProcessName}},@{n="title";e={$_.MainWindowTitle}} | ConvertTo-Json -Compress';
    const out = await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
    if (!out) return { processes: [] };
    const parsed = JSON.parse(out);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return { processes: list };
  }
  return { processes: [] };
}

async function openMyraChrome(payload = {}) {
  const profileDir = path.join(os.homedir(), 'MYRA-Chrome-Profile');
  fs.mkdirSync(profileDir, { recursive: true });
  const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : 'https://www.google.com';
  const parsed = new URL(/^https?:\\/\\//i.test(rawUrl) ? rawUrl : \`https://\${rawUrl}\`);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const safeUrl = parsed.toString();
  const appMode = payload.appMode === true;

  if (PLATFORM === 'win32') {
    const ps = [
      '$args = @("--user-data-dir=" + $env:MYRA_CHROME_DIR, "--no-first-run");',
      'if ($env:MYRA_CHROME_APP -eq "1") { $args += ("--app=" + $env:MYRA_CHROME_URL) } else { $args += $env:MYRA_CHROME_URL };',
      'try { Start-Process "chrome.exe" -ArgumentList $args -ErrorAction Stop } catch { Start-Process "msedge.exe" -ArgumentList $args }',
    ].join(' ');
    await runExec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      MYRA_CHROME_DIR: profileDir,
      MYRA_CHROME_URL: safeUrl,
      MYRA_CHROME_APP: appMode ? '1' : '0',
    });
    return { profileDir, openedUrl: safeUrl, appMode };
  }
  await openUrl(safeUrl);
  return { profileDir, openedUrl: safeUrl, appMode };
}

async function executeAction(action, payload = {}) {
  if (action === 'open_app') return openApp(payload.appName);
  if (action === 'open_url') return openUrl(payload.url);
  if (action === 'media_control') return mediaControl(payload.action);
  if (action === 'window_control') return windowControl(payload.command, payload.target);
  if (action === 'send_whatsapp') return sendWhatsApp(payload);
  if (action === 'system_info') return getSystemInfo();
  if (action === 'type_text') return typeText(payload);
  if (action === 'press_hotkey') return pressHotkey(payload);
  if (action === 'mouse_action') return mouseAction(payload);
  if (action === 'mouse_move_click') return mouseMoveClick(payload);
  if (action === 'brightness_control') return brightnessControl(payload);
  if (action === 'power_control') return powerControl(payload);
  if (action === 'take_screenshot') return takeScreenshot();
  if (action === 'capture_screen') return captureScreenBase64();
  if (action === 'list_drives') return listDrives();
  if (action === 'list_files') return listFiles(payload);
  if (action === 'read_file') return readLaptopFile(payload);
  if (action === 'write_file') return writeLaptopFile(payload);
  if (action === 'open_path') return openPath(payload);
  if (action === 'list_processes') return listProcesses();
  if (action === 'kill_process') return killProcess(payload);
  if (action === 'run_shell') return runShellCommand(payload);
  if (action === 'clipboard_get') return clipboardGet();
  if (action === 'clipboard_set') return clipboardSet(payload);
  if (action === 'open_myra_chrome') return openMyraChrome(payload);
  throw new Error(\`Unknown action: \${action}\`);
}

async function runWorkflow(payload = {}) {
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  if (steps.length === 0) {
    throw new Error('Workflow requires at least one step.');
  }
  if (steps.length > 12) {
    throw new Error('Workflow cannot exceed 12 steps.');
  }
  const results = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i] || {};
    const stepAction = String(step.action || '').trim();
    if (!stepAction || stepAction === 'run_workflow') {
      throw new Error(\`Invalid workflow step action at index \${i}\`);
    }
    const res = await executeAction(stepAction, step.payload || {});
    results.push({ step: i + 1, action: stepAction, ok: true, result: res });
    const delayMs =
      step.delayMs !== undefined
        ? Math.max(100, Math.min(10000, Math.round(Number(step.delayMs) || 500)))
        : i < steps.length - 1
          ? 650
          : 0;
    if (delayMs > 0) {
      await sleepMs(delayMs);
    }
  }
  return {
    workflowName: typeof payload.name === 'string' ? payload.name : 'Automation',
    completedSteps: results.length,
    results,
  };
}

let prevCpuSnapshot = null;
let cachedBattery = { at: 0, batteryPercent: null, isCharging: null };

function readCpuUsagePercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  const current = { idle, total };
  if (!prevCpuSnapshot) {
    prevCpuSnapshot = current;
    const load1m = os.loadavg()[0] || 0;
    const est = cpus.length > 0 ? Math.round(Math.min(100, (load1m / cpus.length) * 100)) : 0;
    return est;
  }
  const idleDiff = current.idle - prevCpuSnapshot.idle;
  const totalDiff = current.total - prevCpuSnapshot.total;
  prevCpuSnapshot = current;
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

async function readBatteryStatus() {
  const now = Date.now();
  if (now - cachedBattery.at < 10000) {
    return {
      batteryPercent: cachedBattery.batteryPercent,
      isCharging: cachedBattery.isCharging,
    };
  }

  let batteryPercent = null;
  let isCharging = null;

  try {
    if (PLATFORM === 'win32') {
      const ps =
        '$b = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus; if ($b) { $b | ConvertTo-Json -Compress }';
      const out = await runExec('powershell', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        ps,
      ]);
      if (out) {
        const parsed = JSON.parse(out);
        if (typeof parsed.EstimatedChargeRemaining === 'number') {
          batteryPercent = Math.max(
            0,
            Math.min(100, Math.round(parsed.EstimatedChargeRemaining))
          );
        }
        if (typeof parsed.BatteryStatus === 'number') {
          isCharging = parsed.BatteryStatus === 2 || parsed.BatteryStatus === 6;
        }
      }
    } else if (PLATFORM === 'darwin') {
      const out = await runExec('pmset', ['-g', 'batt']);
      const pctMatch = out.match(/(\\d+)%/);
      if (pctMatch) {
        batteryPercent = Math.max(0, Math.min(100, Number(pctMatch[1])));
      }
      isCharging = /AC Power|charging/i.test(out) && !/discharging/i.test(out);
    } else {
      const base = '/sys/class/power_supply';
      if (fs.existsSync(base)) {
        const batDir = fs.readdirSync(base).find((d) => /^BAT/i.test(d));
        if (batDir) {
          const capPath = base + '/' + batDir + '/capacity';
          const statusPath = base + '/' + batDir + '/status';
          if (fs.existsSync(capPath)) {
            const val = Number(fs.readFileSync(capPath, 'utf8').trim());
            if (Number.isFinite(val)) {
              batteryPercent = Math.max(0, Math.min(100, Math.round(val)));
            }
          }
          if (fs.existsSync(statusPath)) {
            const st = fs.readFileSync(statusPath, 'utf8').trim();
            isCharging = /charging|full/i.test(st) && !/discharging/i.test(st);
          }
        }
      }
    }
  } catch {
    // Ignore unsupported battery queries on desktops
  }

  cachedBattery = { at: now, batteryPercent, isCharging };
  return { batteryPercent, isCharging };
}

async function getSystemInfo() {
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const totalGb = Number((totalBytes / 1024 ** 3).toFixed(1));
  const freeGb = Number((freeBytes / 1024 ** 3).toFixed(1));
  const usedGb = Number((usedBytes / 1024 ** 3).toFixed(1));
  const ramUsagePercent =
    totalBytes > 0 ? Math.max(0, Math.min(100, Math.round((usedBytes / totalBytes) * 100))) : 0;
  const cpuUsagePercent = readCpuUsagePercent();
  const batt = await readBatteryStatus();

  return {
    hostname: os.hostname(),
    platform: PLATFORM,
    release: os.release(),
    arch: os.arch(),
    cpuCount: os.cpus().length,
    cpuUsagePercent,
    totalRamGb: totalGb,
    freeRamGb: freeGb,
    usedRamGb: usedGb,
    ramUsagePercent,
    batteryPercent: batt.batteryPercent,
    isCharging: batt.isCharging,
    uptimeMinutes: Math.round(os.uptime() / 60),
  };
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  const requestedHeaders = req.headers['access-control-request-headers'];
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    typeof requestedHeaders === 'string' && requestedHeaders.trim()
      ? requestedHeaders
      : 'Content-Type, Access-Control-Request-Private-Network'
  );
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(req, res, statusCode, data) {
  setCorsHeaders(req, res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    sendJson(req, res, 403, {
      ok: false,
      error: 'Origin rejected: only HTTPS or localhost origins may connect.',
    });
    return;
  }

  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Content-Length': '0' });
      res.end();
      return;
    }

    const pathname = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      sendJson(req, res, 200, {
        ok: true,
        service: 'myra-laptop-companion',
        version: AGENT_VERSION,
        capabilities: CAPABILITIES,
        host: HOST,
        port: PORT,
        hostname: os.hostname(),
        platform: PLATFORM,
        nodeVersion: process.version,
        relayConnected: Boolean(RELAY_ORIGIN && PAIR_KEY),
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/action') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 256 * 1024) req.destroy();
      });
      req.on('end', async () => {
        try {
          const { action, payload = {} } = JSON.parse(body || '{}');
          const result =
            action === 'run_workflow'
              ? await runWorkflow(payload)
              : await executeAction(action, payload);

          sendJson(req, res, 200, { ok: true, ...result });
        } catch (err) {
          sendJson(req, res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : 'Action failed',
          });
        }
      });
      return;
    }

    sendJson(req, res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    sendJson(req, res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Internal agent error',
    });
  }
});

async function startCloudRelayLoop() {
  if (!RELAY_ORIGIN || !PAIR_KEY || typeof fetch !== 'function') {
    return;
  }
  let announced = false;
  const pollQs = new URLSearchParams({
    pair: PAIR_KEY,
    hostname: os.hostname(),
    platform: PLATFORM,
    version: AGENT_VERSION,
    capabilities: CAPABILITIES.join(','),
  }).toString();

  while (true) {
    try {
      const res = await fetch(\`\${RELAY_ORIGIN}/api/laptop-relay/poll?\${pollQs}\`, {
        method: 'GET',
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) {
        await sleepMs(2500);
        continue;
      }
      if (!announced) {
        announced = true;
        console.log(\`[MYRA Relay] Connected to \${RELAY_ORIGIN} (Pair: \${PAIR_KEY.slice(0, 6)}...)\`);
      }
      const data = await res.json();
      if (data && data.job && data.job.jobId && data.job.action) {
        const { jobId, action, payload } = data.job;
        let out;
        try {
          const result =
            action === 'run_workflow'
              ? await runWorkflow(payload || {})
              : await executeAction(action, payload || {});
          out = { pairKey: PAIR_KEY, jobId, ok: true, result };
        } catch (err) {
          out = {
            pairKey: PAIR_KEY,
            jobId,
            ok: false,
            error: err instanceof Error ? err.message : 'Action failed',
          };
        }
        await fetch(\`\${RELAY_ORIGIN}/api/laptop-relay/result\`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(out),
          signal: AbortSignal.timeout(10000),
        }).catch(() => {});
      }
    } catch {
      announced = false;
      await sleepMs(2500);
    }
  }
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(
      \`[MYRA Agent] Port \${PORT} on \${HOST} is already in use. The agent may already be running in another terminal.\`
    );
  } else if (err && err.code === 'EACCES') {
    console.error(
      \`[MYRA Agent] Permission denied binding \${HOST}:\${PORT}. Check Windows Firewall or security software.\`
    );
  } else {
    console.error('[MYRA Agent] Server error:', err?.message || err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(\`MYRA Laptop Companion v\${AGENT_VERSION} listening on http://\${HOST}:\${PORT}\`);
  console.log(\`Host: \${os.hostname()} (\${PLATFORM}) · Node \${process.version}\`);
  if (RELAY_ORIGIN && PAIR_KEY) {
    console.log(\`Cloud Relay enabled -> \${RELAY_ORIGIN} (works from mobile & iframes)\`);
    void startCloudRelayLoop();
  } else {
    console.log('Tip: Pass --relay <URL> --pair <KEY> or re-download from MYRA for iframe & mobile relay.');
  }
  console.log('Press Ctrl+C to stop.');
});
`;
