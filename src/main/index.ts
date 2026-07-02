import { app, shell, BrowserWindow } from 'electron';
import path from 'node:path';
import { getDb, rawDb } from './db';
import { registerIpc, seedDemo } from './ipc';

// App icon (packaged builds embed it via electron-builder; this covers the
// dev window and the Linux AppImage taskbar entry).
const ICON_PATH = path.join(__dirname, '../../build/icon.png');

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    title: 'Gun LMS',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  // electron-vite injects ELECTRON_RENDERER_URL in dev.
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
    // Open DevTools automatically in dev for a browser-like inspect workflow.
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(() => {
  // Initialize DB (creates tables on first run).
  getDb();
  registerIpc();

  // Auto-seed demo data on first run so a fresh install shows a populated UI
  // without depending on the renderer firing dev:seed.
  try {
    const count = (rawDb().prepare(`SELECT COUNT(*) AS n FROM classes`).get() as { n: number }).n;
    if (count === 0) seedDemo();
  } catch (err) {
    console.error('Auto-seed failed:', err);
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
