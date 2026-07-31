import { app, BrowserWindow, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function writeTempAttachment(fileName: string, dataBase64: string): string {
  const dir = path.join(app.getPath('temp'), 'gun-lms-print');
  fs.mkdirSync(dir, { recursive: true });
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment';
  const filePath = path.join(dir, `${Date.now()}-${safe}`);
  fs.writeFileSync(filePath, Buffer.from(dataBase64, 'base64'));
  return filePath;
}

function removeTempFile(filePath: string) {
  try {
    fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup errors
  }
}

function printPdfFile(filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
      },
    });

    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (!win.isDestroyed()) win.destroy();
      removeTempFile(filePath);
      if (err) reject(err);
      else resolve();
    };

    win.webContents.on('did-fail-load', (_event, _code, description) => {
      finish(new Error(description || 'Không mở được PDF để in'));
    });

    win.loadURL(pathToFileURL(filePath).href).catch((err) => finish(err as Error));

    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        win.webContents.print({ silent: false }, (success, failureReason) => {
          if (success) finish();
          else finish(new Error(failureReason || 'In PDF thất bại'));
        });
      }, 400);
    });
  });
}

type IpcHandle = (channel: string, fn: (...args: any[]) => any) => void;

export function registerPlanPrintHandlers(handle: IpcHandle) {
  handle('planPrint:printPdf', async (args: { dataBase64: string; fileName: string }) => {
    const dataBase64 = String(args?.dataBase64 ?? '');
    if (!dataBase64) throw new Error('File PDF rỗng');
    const fileName = String(args?.fileName ?? 'tai-lieu.pdf');
    const normalized = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    const filePath = writeTempAttachment(normalized, dataBase64);
    await printPdfFile(filePath);
    return { ok: true };
  });

  handle('planPrint:openAttachment', async (args: { dataBase64: string; fileName: string }) => {
    const dataBase64 = String(args?.dataBase64 ?? '');
    if (!dataBase64) throw new Error('File rỗng');
    const fileName = String(args?.fileName ?? 'tai-lieu');
    const filePath = writeTempAttachment(fileName, dataBase64);
    const err = await shell.openPath(filePath);
    if (err) {
      removeTempFile(filePath);
      throw new Error(err);
    }
    return { path: filePath };
  });
}
