// Seller-side license tool. Runs only on your machine, never shipped.
//
//   node scripts/license-tool.mjs genkey              # create RSA-2048 keypair
//   node scripts/license-tool.mjs sign <machine-id> [owner]   # print license.lic text
//
// Key files (scripts/license-private.pem / license-public.pem) are gitignored.
// Paste the public key into src/main/license.ts before building an app.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PRIVATE_KEY = path.join(here, 'license-private.pem');
const PUBLIC_KEY = path.join(here, 'license-public.pem');

function fail(msg) {
  console.error(`license-tool: ${msg}`);
  process.exit(1);
}

function normalizeId(raw) {
  const id = raw.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id)) {
    fail(`mã máy không hợp lệ: "${raw}" — lấy từ cửa sổ license của app (64 hex chars).`);
  }
  return id;
}

const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'genkey') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  fs.writeFileSync(PRIVATE_KEY, privateKey, { mode: 0o600 });
  fs.writeFileSync(PUBLIC_KEY, publicKey);
  console.log('Đã tạo keypair:');
  console.log(`  private: ${PRIVATE_KEY} (giữ kín, không commit, không gửi ai)`);
  console.log(`  public : ${PUBLIC_KEY}`);
  console.log('\nPublic key để dán vào src/main/license.ts LICENSE_PUBLIC_KEY:\n');
  console.log(publicKey);
} else if (cmd === 'sign') {
  if (args.length < 1) fail('cần mã máy: node scripts/license-tool.mjs sign <machine-id> [owner]');
  if (!fs.existsSync(PRIVATE_KEY)) {
    fail(`chưa có private key — chạy "node scripts/license-tool.mjs genkey" trước.`);
  }
  const machineId = normalizeId(args[0]);
  const owner = args[1] ?? '';
  const payload = { machineId, owner, issuedAt: new Date().toISOString() };
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const sig = crypto.sign('sha256', body, fs.readFileSync(PRIVATE_KEY, 'utf8')).toString('base64');
  console.log(`${sig}.${body.toString('base64')}`);
  console.log(`\n# Gửi dòng trên cho khách, lưu tên file: license.lic`);
} else {
  console.log(`Cách dùng:
  node scripts/license-tool.mjs genkey
  node scripts/license-tool.mjs sign <machine-id> [owner]`);
  process.exit(1);
}
