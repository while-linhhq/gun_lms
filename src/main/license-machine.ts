import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export interface MachineFingerprint {
  platform?: NodeJS.Platform;
  hostname: string;
  cpu: string;
  mac: string;
  disk: string;
}

export function parseMacPlatformUuid(output: string): string {
  return output.match(/"IOPlatformUUID"\s*=\s*"([0-9a-f-]+)"/i)?.[1]?.toLowerCase() ?? '';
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
    // A missing network interface must not prevent the license window opening.
  }
  return 'unknown';
}

function runProbe(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    }).trim();
  } catch {
    return '';
  }
}

export function platformDeviceId(platform: NodeJS.Platform = process.platform): string {
  if (platform === 'darwin') {
    return parseMacPlatformUuid(runProbe('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'])) || 'unknown';
  }

  if (platform === 'linux') {
    return runProbe('cat', ['/etc/machine-id']) || runProbe('blkid', ['-s', 'UUID']) || 'unknown';
  }

  if (platform === 'win32') {
    return runProbe('powershell', [
      '-NoProfile',
      '-Command',
      '(Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Cryptography").MachineGuid',
    ]) || 'unknown';
  }

  return 'unknown';
}

export function machineFingerprint(platform: NodeJS.Platform = process.platform): MachineFingerprint {
  return {
    platform,
    hostname: os.hostname(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    mac: firstMac(),
    disk: platformDeviceId(platform),
  };
}

export function machineIdInput(fingerprint: MachineFingerprint): string {
  if (fingerprint.platform === 'darwin' && fingerprint.disk && fingerprint.disk !== 'unknown') {
    return `darwin|${fingerprint.disk.toLowerCase()}`;
  }

  // Preserve the exact legacy Windows/Linux input to avoid invalidating licenses.
  return [fingerprint.hostname, fingerprint.cpu, fingerprint.mac, fingerprint.disk].join('|');
}

export function machineId(fingerprint: MachineFingerprint = machineFingerprint()): string {
  return crypto.createHash('sha256').update(machineIdInput(fingerprint)).digest('hex');
}
