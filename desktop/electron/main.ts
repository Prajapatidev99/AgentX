import { app, BrowserWindow, session, shell } from 'electron';
import path from 'node:path';
import { BackendSidecarManager } from './backend/sidecar';
import { BrowserTabManager } from './browser/tabManager';
import { registerIpcHandlers } from './ipc/handlers';

const isDev = process.env.NODE_ENV === 'development';
const DEV_SERVER_URL = 'http://127.0.0.1:5188';

let mainWindow: BrowserWindow | null = null;
let tabManager: BrowserTabManager | null = null;
const backendSidecar = new BackendSidecarManager();

function configureSecurityPolicies(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = isDev
      ? "default-src 'self' http://127.0.0.1:5188; script-src 'self' 'unsafe-inline' http://127.0.0.1:5188; style-src 'self' 'unsafe-inline' http://127.0.0.1:5188; img-src 'self' data: https: http:; font-src 'self' data:; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*;"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; font-src 'self' data:; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*;";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    title: 'AgentX – Autonomous Multi-Browser AI Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedDev = isDev && targetUrl.startsWith(DEV_SERVER_URL);
    const allowedFile = !isDev && targetUrl.startsWith('file://');
    if (!allowedDev && !allowedFile) {
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  tabManager = new BrowserTabManager(win);
  registerIpcHandlers(win, tabManager, backendSidecar);

  win.once('ready-to-show', () => {
    win.show();
    tabManager?.emitState();
  });

  if (isDev) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    const distHtml = path.resolve(__dirname, '../../../dist/index.html');
    void win.loadFile(distHtml);
  }

  win.on('closed', () => {
    tabManager?.destroyAll();
    tabManager = null;
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  return win;
}

app.whenReady().then(async () => {
  configureSecurityPolicies();
  void backendSidecar.start();
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  backendSidecar.stop();
});

app.on('window-all-closed', () => {
  backendSidecar.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
