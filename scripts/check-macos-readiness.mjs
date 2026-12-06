import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  machineId,
  machineIdInput,
  parseMacPlatformUuid,
} from '../src/main/license-machine.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const workflow = fs.readFileSync(path.join(root, '.github/workflows/build-macos.yml'), 'utf8');

assert.equal(
  parseMacPlatformUuid('    "IOPlatformUUID" = "A1B2C3D4-E5F6-47A8-9ABC-DEF012345678"'),
  'a1b2c3d4-e5f6-47a8-9abc-def012345678',
);
assert.equal(parseMacPlatformUuid('no platform uuid here'), '');

const macBase = {
  platform: 'darwin',
  cpu: 'Apple M4',
  disk: 'A1B2C3D4-E5F6-47A8-9ABC-DEF012345678',
};
const macA = { ...macBase, hostname: 'mac-one', mac: 'aa:aa:aa:aa:aa:aa' };
const macB = { ...macBase, hostname: 'renamed-mac', mac: 'bb:bb:bb:bb:bb:bb' };
assert.equal(machineId(macA), machineId(macB), 'macOS ID must not change with hostname or NIC');
assert.equal(machineIdInput(macA), 'darwin|a1b2c3d4-e5f6-47a8-9abc-def012345678');

const legacy = {
  platform: 'win32',
  hostname: 'coach-pc',
  cpu: 'Example CPU',
  mac: '00:11:22:33:44:55',
  disk: 'legacy-machine-guid',
};
assert.equal(
  machineIdInput(legacy),
  'coach-pc|Example CPU|00:11:22:33:44:55|legacy-machine-guid',
  'Windows/Linux legacy input must remain unchanged',
);

for (const script of ['pack:mac:arm64', 'pack:mac:x64']) {
  assert.ok(pkg.scripts[script], `missing npm script: ${script}`);
}
assert.equal(pkg.build.mac.icon, 'build/icon.png');
assert.equal(pkg.build.mac.hardenedRuntime, true);
assert.ok(pkg.build.asarUnpack.includes('**/*.node'));
assert.match(workflow, /ELECTRON_RUN_AS_NODE=1/, 'workflow must execute native SQLite using Electron');
assert.match(workflow, /better_sqlite3\.node/, 'workflow must inspect packaged native module');
assert.match(workflow, /Smoke-test packaged app startup/, 'workflow must launch the packaged app');
assert.match(workflow, /kill -0 \"\$APP_PID\"/, 'workflow must detect an early packaged-app exit');
assert.match(workflow, /shasum -a 256/, 'workflow must publish a DMG checksum');

for (const required of [
  'build/icon.png',
  'build/entitlements.mac.plist',
  'build/entitlements.mac.inherit.plist',
  '.github/workflows/build-macos.yml',
]) {
  assert.ok(fs.existsSync(path.join(root, required)), `missing required file: ${required}`);
}

console.log('macOS readiness check: PASS');
