'use strict';

const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  safeStorage,
  session,
  shell,
  Tray,
} = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_SERVER_URL =
  'https://ais-pre-zjbzjadhgpzdi57anhcebn-726487428568.asia-southeast1.run.app';
const FALLBACK_SERVER_URL =
  'https://ais-dev-zjbzjadhgpzdi57anhcebn-726487428568.asia-southeast1.run.app';

// Lightweight Chromium tuning for Windows 10 64-bit / 8 GB RAM laptops
app.commandLine.appendSwitch('disable-background-timer-throttling', 'false');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=768');

let mainWindow = null;
let splashWindow = null;
let configWindow = null;
let tray = null;
let clapProcess = null;
let isQuitting = false;

// Ensure single instance: never open duplicate MYRA windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

function getUserDataDir() {
  return app.getPath('userData');
}

function getConfigPath() {
  return path.join(getUserDataDir(), 'myra-desktop-config.json');
}

function getSecretPath() {
  return path.join(getUserDataDir(), 'myra-device-secret.bin');
}

function generateDeviceId() {
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `MYRA-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function normalizeServerUrl(raw) {
  if (typeof raw !== 'string') return DEFAULT_SERVER_URL;
  const trimmed = raw.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:')) {
      return parsed.origin;
    }
  } catch {
    // Fall back to default
  }
  return DEFAULT_SERVER_URL;
}

function loadConfig() {
  const defaults = {
    serverUrl: DEFAULT_SERVER_URL,
    deviceId: generateDeviceId(),
    deviceName: `${os.hostname() || 'Windows-Laptop'} (MYRA Desktop)`,
    launchAtStartup: false,
    clapWakeEnabled: false,
  };
  try {
    const cfgPath = getConfigPath();
    if (!fs.existsSync(cfgPath)) {
      saveConfig(defaults);
      return defaults;
    }
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return {
      serverUrl: normalizeServerUrl(parsed.serverUrl),
      deviceId:
        typeof parsed.deviceId === 'string' && parsed.deviceId.trim().length >= 6
          ? parsed.deviceId.trim()
          : defaults.deviceId,
      deviceName:
        typeof parsed.deviceName === 'string' && parsed.deviceName.trim()
          ? parsed.deviceName.trim().slice(0, 80)
          : defaults.deviceName,
      launchAtStartup: Boolean(parsed.launchAtStartup),
      clapWakeEnabled: Boolean(parsed.clapWakeEnabled),
    };
  } catch {
    return defaults;
  }
}

function saveConfig(cfg) {
  try {
    fs.mkdirSync(getUserDataDir(), { recursive: true });
    const tmp = `${getConfigPath()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, getConfigPath());
  } catch (err) {
    console.error('[MYRA Desktop] Failed to save config:', err);
  }
}

function readEncryptedDeviceSecret() {
  try {
    const secretPath = getSecretPath();
    if (!fs.existsSync(secretPath)) return '';
    const buf = fs.readFileSync(secretPath);
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf);
    }
    return buf.toString('utf8');
  } catch {
    return '';
  }
}

function writeEncryptedDeviceSecret(secret) {
  if (typeof secret !== 'string' || !secret.trim()) return false;
  try {
    fs.mkdirSync(getUserDataDir(), { recursive: true });
    const payload =
      safeStorage && safeStorage.isEncryptionAvailable()
        ? safeStorage.encryptString(secret.trim())
        : Buffer.from(secret.trim(), 'utf8');
    fs.writeFileSync(getSecretPath(), payload, { mode: 0o600 });
    return true;
  } catch (err) {
    console.error('[MYRA Desktop] Failed to save encrypted device secret:', err);
    return false;
  }
}

function getIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'assets', 'myra.ico'),
    path.join(__dirname, 'assets', 'myra.ico'),
    path.join(__dirname, '..', 'windows-desktop', 'myra.ico'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || undefined;
}

function getClapScriptPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'clap-wake', 'myra_clap_wake.py'),
    path.join(__dirname, '..', 'windows-desktop', 'myra_clap_wake.py'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function stopClapWake() {
  if (clapProcess) {
    try {
      clapProcess.kill();
    } catch {
      // Ignore
    }
    clapProcess = null;
  }
  updateTrayMenu();
}

function startClapWake() {
  stopClapWake();
  const script = getClapScriptPath();
  if (!script) {
    console.warn('[MYRA Desktop] Clap-to-Wake helper script not found.');
    return false;
  }
  try {
    const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
    clapProcess = spawn(pyCmd, [script, '--background'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    clapProcess.on('exit', () => {
      clapProcess = null;
      updateTrayMenu();
    });
    clapProcess.on('error', (err) => {
      console.warn('[MYRA Desktop] Clap-to-Wake helper could not start:', err.message);
      clapProcess = null;
      updateTrayMenu();
    });
    updateTrayMenu();
    return true;
  } catch {
    clapProcess = null;
    return false;
  }
}

function applyStartupSetting(enabled) {
  const cfg = loadConfig();
  cfg.launchAtStartup = Boolean(enabled);
  saveConfig(cfg);
  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({
      openAtLogin: cfg.launchAtStartup,
      args: cfg.launchAtStartup ? ['--hidden'] : [],
    });
  }
  updateTrayMenu();
  return cfg.launchAtStartup;
}

function isAllowedOrigin(targetUrl, serverOrigin) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.origin === serverOrigin) return true;
    if (parsed.origin === FALLBACK_SERVER_URL) return true;
    return false;
  } catch {
    return false;
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 300,
    frame: false,
    transparent: false,
    resizable: false,
    backgroundColor: '#02060f',
    icon: getIconPath(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  splashWindow.center();
}

function createConfigWindow() {
  if (configWindow && !configWindow.isDestroyed()) {
    configWindow.focus();
    return;
  }
  configWindow = new BrowserWindow({
    width: 480,
    height: 320,
    resizable: false,
    backgroundColor: '#050d1a',
    icon: getIconPath(),
    title: 'MYRA AI — Server Connection',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  configWindow.loadFile(path.join(__dirname, 'config.html'));
  configWindow.on('closed', () => {
    configWindow = null;
  });
}

function createMainWindow() {
  const cfg = loadConfig();
  const serverOrigin = normalizeServerUrl(cfg.serverUrl);

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#02060f',
    icon: getIconPath(),
    title: 'MYRA AI — Command Centre',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: true,
    },
  });

  // Grant microphone/camera permissions ONLY for the trusted MYRA origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents?.getURL() || '';
    const allowedMedia = permission === 'media' || permission === 'clipboard-read' || permission === 'notifications';
    callback(allowedMedia && isAllowedOrigin(url, serverOrigin));
  });

  // Restrict external links to the system browser; never open arbitrary child windows inside Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedOrigin(url, serverOrigin)) {
      return { action: 'allow' };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedOrigin(url, serverOrigin)) {
      event.preventDefault();
      if (url.startsWith('https://') || url.startsWith('http://')) {
        void shell.openExternal(url);
      }
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    if (!process.argv.includes('--hidden')) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_e, _code, desc, validatedURL) => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    console.warn('[MYRA Desktop] Failed to load URL:', validatedURL, desc);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
    dialog
      .showMessageBox({
        type: 'warning',
        title: 'MYRA AI Connection Error',
        message: 'Unable to reach your MYRA AI backend server.',
        detail: `${validatedURL}\n\n${desc}\n\nCheck your internet connection or update the Server URL.`,
        buttons: ['Retry', 'Configure Server URL', 'Quit'],
      })
      .then((res) => {
        if (res.response === 0) {
          void mainWindow.loadURL(serverOrigin);
        } else if (res.response === 1) {
          createConfigWindow();
        } else {
          isQuitting = true;
          app.quit();
        }
      });
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  void mainWindow.loadURL(serverOrigin);
}

function updateTrayMenu() {
  if (!tray) return;
  const cfg = loadConfig();
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open MYRA AI', click: () => showMainWindow() },
    { type: 'separator' },
    {
      label: 'Launch at Windows Startup',
      type: 'checkbox',
      checked: cfg.launchAtStartup,
      click: (item) => applyStartupSetting(item.checked),
    },
    {
      label: clapProcess ? 'Pause Clap-to-Wake Helper' : 'Start Clap-to-Wake Helper',
      click: () => {
        const next = !loadConfig().clapWakeEnabled;
        const c = loadConfig();
        c.clapWakeEnabled = next;
        saveConfig(c);
        if (next) startClapWake();
        else stopClapWake();
      },
    },
    { label: 'Server Connection…', click: () => createConfigWindow() },
    { type: 'separator' },
    {
      label: 'Quit MYRA AI',
      click: () => {
        isQuitting = true;
        stopClapWake();
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function createTray() {
  const iconPath = getIconPath();
  if (!iconPath) return;
  tray = new Tray(iconPath);
  tray.setToolTip('MYRA AI — Private Command Centre');
  tray.on('double-click', () => showMainWindow());
  updateTrayMenu();
}

// Narrow, strictly validated IPC handlers
ipcMain.handle('myra:get-info', () => {
  const cfg = loadConfig();
  return {
    isDesktop: true,
    version: app.getVersion(),
    platform: `${os.platform()} ${os.release()} (${os.arch()})`,
    hostname: os.hostname() || 'Windows-Laptop',
    serverUrl: cfg.serverUrl,
    launchAtStartup: cfg.launchAtStartup,
    clapWakeEnabled: cfg.clapWakeEnabled,
    clapWakeRunning: Boolean(clapProcess),
    secureStorageAvailable: Boolean(safeStorage && safeStorage.isEncryptionAvailable()),
  };
});

ipcMain.handle('myra:get-device-credentials', () => {
  const cfg = loadConfig();
  return {
    deviceId: cfg.deviceId,
    deviceSecret: readEncryptedDeviceSecret(),
    deviceName: cfg.deviceName,
  };
});

ipcMain.handle('myra:save-device-credentials', (_e, creds) => {
  if (!creds || typeof creds !== 'object') return false;
  const cfg = loadConfig();
  if (typeof creds.deviceId === 'string' && creds.deviceId.trim().length >= 6) {
    cfg.deviceId = creds.deviceId.trim().slice(0, 64);
  }
  if (typeof creds.deviceName === 'string' && creds.deviceName.trim()) {
    cfg.deviceName = creds.deviceName.trim().slice(0, 80);
  }
  saveConfig(cfg);
  if (typeof creds.deviceSecret === 'string' && creds.deviceSecret.trim().length >= 16) {
    return writeEncryptedDeviceSecret(creds.deviceSecret);
  }
  return true;
});

ipcMain.handle('myra:set-startup', (_e, enabled) => applyStartupSetting(Boolean(enabled)));

ipcMain.handle('myra:set-clap-wake', (_e, enabled) => {
  const cfg = loadConfig();
  cfg.clapWakeEnabled = Boolean(enabled);
  saveConfig(cfg);
  if (cfg.clapWakeEnabled) return startClapWake();
  stopClapWake();
  return false;
});

ipcMain.handle('myra:set-server-url', (_e, url) => {
  const cfg = loadConfig();
  cfg.serverUrl = normalizeServerUrl(url);
  saveConfig(cfg);
  if (configWindow && !configWindow.isDestroyed()) configWindow.close();
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadURL(cfg.serverUrl);
    showMainWindow();
  }
  return cfg.serverUrl;
});

ipcMain.handle('myra:open-config', () => createConfigWindow());

ipcMain.handle('myra:open-external', (_e, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    return shell.openExternal(url);
  }
  return undefined;
});

ipcMain.handle('myra:minimize-to-tray', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
});

ipcMain.handle('myra:quit-app', () => {
  isQuitting = true;
  stopClapWake();
  app.quit();
});

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(() => {
  const cfg = loadConfig();
  createSplashWindow();
  createTray();
  createMainWindow();
  if (cfg.clapWakeEnabled) {
    startClapWake();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  stopClapWake();
});

app.on('window-all-closed', () => {
  // Keep alive in system tray on Windows until explicitly quit
  if (process.platform === 'darwin' && isQuitting) {
    app.quit();
  }
});
