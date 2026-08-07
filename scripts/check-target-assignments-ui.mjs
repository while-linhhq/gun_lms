import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:5173/#/selection/targets', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const card = page.locator('div', { hasText: 'Gán bia cho form điểm' }).last();
const selects = card.locator('select');

// 1. Seed state: 4 rows, defaults, all "mặc định".
const vals = await selects.evaluateAll((els) => els.map((e) => e.value));
console.log('select values:', JSON.stringify(vals));
if (JSON.stringify(vals) !== JSON.stringify(['issf-ap10', 'issf-pp25', 'issf-pp25', 'issf-rfp25'])) {
  throw new Error('seed state wrong');
}
if ((await card.locator('text=mặc định').count()) !== 4) {
  throw new Error('expected 4 default badges');
}
console.log('seed: PASS');

// 2. Assign APM (first select) -> RIF50.
await selects.nth(0).selectOption('issf-rifle50');
await page.waitForTimeout(500);

const vals2 = await selects.evaluateAll((els) => els.map((e) => e.value));
console.log('after assign:', JSON.stringify(vals2));
if (vals2[0] !== 'issf-rifle50' || vals2[1] !== 'issf-pp25' || vals2[2] !== 'issf-pp25' || vals2[3] !== 'issf-rfp25') {
  throw new Error('assignment did not apply');
}
if ((await card.locator('text=mặc định').count()) !== 3) {
  throw new Error('expected 3 default badges after APM change');
}
console.log('assign: PASS');

// 3. Persistence across reload.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const card2 = page.locator('div', { hasText: 'Gán bia cho form điểm' }).last();
const vals3 = await card2.locator('select').evaluateAll((els) => els.map((e) => e.value));
if (vals3[0] !== 'issf-rifle50') {
  throw new Error('assignment did not persist after reload');
}
console.log('reload persist: PASS');

// Reset APM (first select) back to default so web state stays clean.
await card2.locator('select').nth(0).selectOption('issf-ap10');
await page.waitForTimeout(400);

await browser.close();
if (errors.length) console.log('console errors:', errors);
else console.log('UI check: PASS');
