'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Expose only a narrow, strictly validated bridge — never raw ipcRenderer or Node APIs.
contextBridge.exposeInMainWorld('myraDesktop', Object.freeze({
  getInfo: () => ipcRenderer.invoke('myra:get-info'),
  getDeviceCredentials: () => ipcRenderer.invoke('myra:get-device-credentials'),
  saveDeviceCredentials: (creds) => ipcRenderer.invoke('myra:save-device-credentials', {
    deviceId: typeof creds?.deviceId === 'string' ? creds.deviceId : '',
    deviceSecret: typeof creds?.deviceSecret === 'string' ? creds.deviceSecret : '',
    deviceName: typeof creds?.deviceName === 'string' ? creds.deviceName : '',
  }),
  setLaunchAtStartup: (enabled) => ipcRenderer.invoke('myra:set-startup', Boolean(enabled)),
  setClapWakeEnabled: (enabled) => ipcRenderer.invoke('myra:set-clap-wake', Boolean(enabled)),
  setServerUrl: (url) => ipcRenderer.invoke('myra:set-server-url', String(url || '')),
  openConfigWindow: () => ipcRenderer.invoke('myra:open-config'),
  openExternalUrl: (url) => ipcRenderer.invoke('myra:open-external', String(url || '')),
  minimizeToTray: () => ipcRenderer.invoke('myra:minimize-to-tray'),
  quitApp: () => ipcRenderer.invoke('myra:quit-app'),
}));
