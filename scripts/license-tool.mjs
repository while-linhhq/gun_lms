// Seller-side license tool. Runs only on your machine, never shipped.
//
//   node scripts/license-tool.mjs genkey              # create RSA-2048 keypair
//   node scripts/license-tool.mjs sign <machine-id> [owner]   # write license.lic
//   node scripts/license-tool.mjs check [file]        # verify a license.lic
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
const APP_LICENSE_TS = path.join(here, '..', 'src', 'main', 'license.ts');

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
  const text = `${sig}.${body.toString('base64')}`;

  // Self-check against the public key embedded in the app, so a sign with the
  // wrong keypair is caught immediately instead of shipping a dead license.
  const appSource = fs.readFileSync(APP_LICENSE_TS, 'utf8');
  const embeddedMatch = appSource.match(/LICENSE_PUBLIC_KEY = `([\s\S]*?)`/);
  const embedded = embeddedMatch ? embeddedMatch[1] : null;
  const roundtrip = crypto.verify('sha256', body, embedded, Buffer.from(sig, 'base64'));
  if (!embedded || !roundtrip) {
    fail('private key KHÔNG khớp public key trong src/main/license.ts. Chạy genkey rồi dán public key mới vào LICENSE_PUBLIC_KEY trước khi sign.');
  }

  const out = path.join(here, '..', 'license.lic');
  fs.writeFileSync(out, text + '\n');
  console.log(`Đã tạo license.lic tại ${out} (máy: ${machineId})`);
  console.log('Kiểm tra nhanh:');
  console.log(`  node scripts/license-tool.mjs check ${out}`);
} else if (cmd === 'check') {
  const file = args[0] ?? path.join(here, '..', 'license.lic');
  if (!fs.existsSync(file)) fail(`không thấy file: ${file}`);
  const text = fs.readFileSync(file, 'utf8').trim();
  const idx = text.indexOf('.');
  if (idx <= 0) fail('file không đúng định dạng license');
  const body = text.slice(idx + 1);
  const appSource = fs.readFileSync(APP_LICENSE_TS, 'utf8');
  const embeddedMatch = appSource.match(/LICENSE_PUBLIC_KEY = `([\s\S]*?)`/);
  const embedded = embeddedMatch ? embeddedMatch[1] : null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64').toString('utf8'));
    const ok = crypto.verify('sha256', Buffer.from(body, 'base64'), embedded, Buffer.from(text.slice(0, idx), 'base64'));
    if (!ok) fail('chữ ký KHÔNG hợp lệ với public key nhúng trong app');
    console.log(`License hợp lệ. Máy: ${payload.machineId}, người dùng: ${payload.owner || '(trống)'}, phát hành: ${payload.issuedAt}`);
  } catch (e) {
    fail(`file bị hỏng hoặc không phải license: ${e.message}`);
  }
} else {
  console.log(`Cách dùng:
  node scripts/license-tool.mjs genkey
  node scripts/license-tool.mjs sign <machine-id> [owner]
  node scripts/license-tool.mjs check [file]`);
  process.exit(1);
}
