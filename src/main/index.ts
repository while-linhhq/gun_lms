import { app, shell, BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { getDb, rawDb } from './db';
import { registerIpc, seedDemo } from './ipc';
import {
  licenseEnforced,
  loadImportedLicenseText,
  importLicenseText,
  machineId,
  formatMachineId,
  licenseErrors,
} from './license';

// App icon (packaged builds embed it via electron-builder; this covers the
// dev window and the Linux AppImage taskbar entry).
const ICON_PATH = path.join(__dirname, '../../build/icon.png');

function installApplicationMenu(): void {
  if (process.platform !== 'darwin') return;

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
        { role: 'close' },
      ],
    },
  ]));
}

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
      preload: path.join(__dirname, '../preload/index.mjs'),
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

function readFileSafe(p: string): string | null {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function showLicenseGate(reason: string, machineIdText: string): void {
  const win = new BrowserWindow({
    width: 640,
    height: 500,
    autoHideMenuBar: true,
    resizable: false,
    title: 'Gun LMS — License',
    webPreferences: {
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, '../preload/index.mjs'),
    },
  });
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh}
.card{max-width:520px;padding:32px;background:#1c1c1c;border:1px solid #333;border-radius:12px}
h1{font-size:18px;margin:0 0 12px}
p{font-size:14px;line-height:1.6;color:#bbb}
code{display:block;background:#000;color:#7ec7ff;padding:10px 12px;border-radius:6px;margin:12px 0;font-size:13px;word-break:break-all;user-select:all}
.err{color:#ff8d8d;font-weight:600;margin-bottom:8px}
button{width:100%;padding:12px;margin-top:8px;font-size:14px;font-weight:600;border:none;border-radius:6px;background:#2a7dfa;color:#fff;cursor:pointer}
button:hover{background:#1e66d8}
#msg{font-size:13px;margin-top:10px;min-height:18px;color:#8ce08c}</style></head><body>
<div class="card"><h1>Gun LMS cần bản quyền</h1>
<p class="err" id="reason">${reason}</p>
<p>Mã máy của máy này:</p>
<code id="mid">${machineIdText}</code>
<p>Gửi mã máy cho người bán để nhận file license, rồi bấm nút bên dưới chọn file đó. Chỉ cần import 1 lần.</p>
<button id="import">Import license</button>
<div id="msg"></div></div>
<script>
document.getElementById('import').onclick = async () => {
  const msg = document.getElementById('msg');
  msg.textContent = 'Đang import…';
  try {
    const res = await window.api.invoke('license:import');
    if (res && res.error) { msg.textContent = res.error; msg.style.color = '#ff8d8d'; }
    else if (res && res.ok) { msg.textContent = 'Import thành công. Đang khởi động lại…'; }
  } catch (e) { msg.textContent = String(e); msg.style.color = '#ff8d8d'; }
};
</script></body></html>`;

  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

app.whenReady().then(() => {
  installApplicationMenu();

  if (licenseEnforced()) {
    const id = machineId();
    const errors = licenseErrors(loadImportedLicenseText(), id);
    if (errors.length > 0) {
      showLicenseGate(errors[0], formatMachineId(id));

      ipcMain.handle('license:import', async () => {
        const res = await dialog.showOpenDialog({
          title: 'Chọn file license',
          filters: [{ name: 'License', extensions: ['lic'] }],
          properties: ['openFile'],
        });
        if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'Đã hủy.' };
        const text = readFileSafe(res.filePaths[0]);
        if (text == null) return { ok: false, error: 'Không đọc được file.' };
        const err = importLicenseText(text);
        if (err) return { ok: false, error: err };
        // Restart the app so the main window opens with licensing satisfied.
        app.relaunch();
        app.exit(0);
        return { ok: true };
      });
      return; // No DB, no IPC, no main window.
    }
  }

  // Initialize DB (creates tables on first run).
  getDb();
  registerIpc();

  // Auto-seed demo data on first run so a fresh install shows a populated UI
  // without depending on the renderer firing dev:seed. Skip if the user wiped
  // the app (marker written by app:wipe) so a "Làm sạch" stays clean.
  try {
    const wiped = fs.existsSync(path.join(app.getPath('userData'), '.wiped'));
    const count = (rawDb().prepare(`SELECT COUNT(*) AS n FROM teams`).get() as { n: number }).n;
    if (count === 0 && !wiped) seedDemo();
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
