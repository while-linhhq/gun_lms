import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:5173/#/selection/targets', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const card = page.locator('div', { hasText: 'Gán bia cho form điểm' }).last();
const selects = card.locator('select');

// 1. Seed state: 5 rows (APM, SPP_S1, SPP_S2, STP, RFP), defaults, all "mặc định".
const vals = await selects.evaluateAll((els) => els.map((e) => e.value));
console.log('select values:', JSON.stringify(vals));
const expectedSeed = ['issf-ap10', 'issf-pp25', 'issf-pp25', 'issf-pp25', 'issf-rfp25'];
if (JSON.stringify(vals) !== JSON.stringify(expectedSeed)) {
  throw new Error(`seed state wrong: ${JSON.stringify(vals)}`);
}
if ((await card.locator('text=mặc định').count()) !== 5) {
  throw new Error('expected 5 default badges');
}
console.log('seed: PASS');

// 2. Assign APM (first select) -> RIF50.
await selects.nth(0).selectOption('issf-rifle50');
await page.waitForTimeout(500);

const vals2 = await selects.evaluateAll((els) => els.map((e) => e.value));
console.log('after assign:', JSON.stringify(vals2));
if (vals2[0] !== 'issf-rifle50' || vals2[1] !== 'issf-pp25' || vals2[2] !== 'issf-pp25' || vals2[3] !== 'issf-pp25' || vals2[4] !== 'issf-rfp25') {
  throw new Error('assignment did not apply');
}
if ((await card.locator('text=mặc định').count()) !== 4) {
  throw new Error('expected 4 default badges after APM change');
}
console.log('assign: PASS');

// 3. Persistence across reload.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const card2 = page.locator('div', { hasText: 'Gán bia cho form điểm' }).last();
const vals3 = await card2.locator('select').evaluateAll((els) => els.map((e) => e.value));
console.log('after reload:', JSON.stringify(vals3));
if (vals3[0] !== 'issf-rifle50') {
  throw new Error('assignment not persisted');
}
console.log('persist: PASS');

if (errors.length) {
  console.error('console errors:', errors);
  throw new Error('console errors present');
}

await browser.close();
console.log('target assignments UI check: PASS');
