// Offline, per-machine license. License = RSA-2048 signed JSON binding one
// machineId. Machine must be identifiable (fingerprint matches) and signed by
// the seller's private key. The public key below is embedded in every build;
// the private key never ships.
//
// The signed text is imported ONCE via the gate window's "Import license"
// flow and persisted into the app's userData directory (not next to the exe),
// so a user only ever runs the single .exe and never handles a .lic file
// sitting beside it.
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { app } from 'electron';

// === SELLER-SPECIFIC — replace before first signed build ===
// Public part of the RSA keypair used by `license-tool.mjs` (kept private).
// Regenerate a pair, then paste the public key here:
//   node scripts/license-tool.mjs genkey  (prints public key for this file)
export const LICENSE_PUBLIC_KEY = `-----BEGIN RSA PUBLIC KEY-----
MIIBCgKCAQEAsS46y3BhBqbdO61aPXsekEjcD7oLvp0I+/pGBGgWCvo6wdCSbt1T
578+xJgjwyAgp+EhGfLwNzZoJdbla7uG793cw/Jk8VK828t4g7q37BuN3iUkXR+0
qA7moIBUUdXQMhr9RRpdzPmg804fq8C7HoE6ES8dYlyiDqVQT98xa2eZ6Z+Vd186
6mFFLP+4NIHFACCT4NBboPZyVgPW8ACCeSWwHwgqWkf3bj3vWn0Q+Y+fvTQnPYV5
Kl6CVhhuwfn6owWA9G+92M87JOCOA+B4pBPol/Wg85DkeM6v76iO4dApShvrdO6g
gTyC6/lOcAy0bdIHO15O0/QJE4w1BsU1HQIDAQAB
-----END RSA PUBLIC KEY-----`;

const LICENSE_FILE_NAMES = ['license.lic', 'GunLMS.lic'];

export interface LicensePayload {
  machineId: string;
  owner: string;
  issuedAt: string;
}

export interface MachineFingerprint {
  hostname: string;
  cpu: string;
  mac: string;
  disk: string;
}

export function licensePath(): string {
  return path.join(app.getPath('userData'), 'license.lic');
}

function firstMac(): string {
  try {
    const ifaces = os.networkInterfaces();
    for (const list of Object.values(ifaces)) {
      for (const it of list ?? []) {
        if (!it.internal && it.mac && it.mac !== '00:00:00:00:00:00') return it.mac;
      }
    }
  } catch {
    /* ignore */
  }
  return 'unknown';
}

function diskSerial(): string {
  const candidates: Array<() => string> = [
    // Linux: machine-id from systemd (present on all modern distros).
    () => {
      try {
        return execFileSync('cat', ['/etc/machine-id'], { encoding: 'utf8' }).trim();
      } catch {
        return '';
      }
    },
    () => {
      try {
        return execFileSync('blkid', ['-s', 'UUID'], { encoding: 'utf8' }).trim();
      } catch {
        return '';
      }
    },
    // Windows: machine-id from registry via powershell.
    () => {
      try {
        return execFileSync('powershell', ['-NoProfile', '-Command', '(Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Cryptography").MachineGuid'], { encoding: 'utf8' }).trim();
      } catch {
        return '';
      }
    },
  ];
  for (const probe of candidates) {
    const value = probe();
    if (value && value !== 'unknown') return value;
  }
  return 'unknown';
}

export function machineFingerprint(): MachineFingerprint {
  return {
    hostname: os.hostname(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    mac: firstMac(),
    disk: diskSerial(),
  };
}

export function machineId(fingerprint = machineFingerprint()): string {
  const raw = [fingerprint.hostname, fingerprint.cpu, fingerprint.mac, fingerprint.disk].join('|');
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function formatMachineId(id: string): string {
  return id.toUpperCase().match(/.{1,4}/g)?.join('-') ?? id.toUpperCase();
}

export function decodeLicenseText(text: string): LicensePayload | null {
  // Format: <signature base64>.<payload base64>
  const idx = text.indexOf('.');
  if (idx <= 0) return null;
  const sig = text.slice(0, idx);
  const body = text.slice(idx + 1);
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64').toString('utf8')) as LicensePayload;
    if (typeof payload.machineId !== 'string' || !payload.machineId) return null;
    if (typeof payload.owner !== 'string') payload.owner = '';
    const ok = crypto.verify(
      'sha256',
      Buffer.from(body, 'base64'), // the tool signs the decoded JSON bytes
      LICENSE_PUBLIC_KEY,
      Buffer.from(sig, 'base64'),
    );
    return ok ? payload : null;
  } catch {
    return null;
  }
}

export function isValidLicense(payload: LicensePayload | null, id: string): boolean {
  if (!payload) return false;
  return payload.machineId === id;
}

/** Errors blocking launch for the given license text on this machine. */
export function licenseErrors(text: string | null, id: string): string[] {
  if (!text || !text.trim()) return ['Chưa import license. Nhấn "Import license" bên dưới.'];
  const payload = decodeLicenseText(text);
  if (!payload) return ['File license không hợp lệ hoặc chữ ký sai.'];
  const errors: string[] = [];
  if (payload.machineId !== id) errors.push('License được cấp cho máy khác, không dùng được trên máy này.');
  return errors;
}

/** Read license already imported into userData (if any). */
export function loadImportedLicenseText(): string | null {
  try {
    if (fs.existsSync(licensePath())) return fs.readFileSync(licensePath(), 'utf8');
  } catch {
    /* ignore */
  }
  // Fallback: legacy location next to exe — promote it into userData once.
  try {
    const exeDir = process.execPath ? path.dirname(process.execPath) : null;
    const candidates = [exeDir, process.cwd()].filter(Boolean) as string[];
    for (const dir of candidates) {
      for (const name of LICENSE_FILE_NAMES) {
        const p = path.join(dir, name);
        if (fs.existsSync(p)) {
          const text = fs.readFileSync(p, 'utf8');
          try {
            fs.mkdirSync(path.dirname(licensePath()), { recursive: true });
            fs.writeFileSync(licensePath(), text);
          } catch {
            /* non-fatal */
          }
          return text;
        }
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Validate + persist an imported license text; returns error string or null on success. */
export function importLicenseText(text: string): string | null {
  const id = machineId();
  const errors = licenseErrors(text, id);
  if (errors.length > 0) return errors[0];
  try {
    fs.mkdirSync(path.dirname(licensePath()), { recursive: true });
    fs.writeFileSync(licensePath(), text, { mode: 0o600 });
  } catch (err) {
    return `Không ghi được license: ${err instanceof Error ? err.message : String(err)}`;
  }
  return null;
}

/** True when this build should enforce licensing (packaged only; dev is free). */
export function licenseEnforced(): boolean {
  if (process.env['GUNLMS_FORCE_LICENSE'] === '1') return true;
  return app.isPackaged;
}
