// Check actual loaded fonts on remote vs local + pixel diff per page.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import fs from 'fs';

const REMOTE = 'https://gun-lms.aivo.io.vn';
const LOCAL = 'http://127.0.0.1:5174';
const PAGES = ['/#/dashboard', '/#/teams', '/#/athletes', '/#/scores', '/#/calendar', '/#/scores/1'];

async function shot(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  const fontInfo = await page.evaluate(() => ({
    body: getComputedStyle(document.body).fontFamily,
    interLoaded: [...document.fonts].some((f) => f.family.includes('Inter') && f.status === 'loaded'),
    interCount: [...document.fonts].filter((f) => f.family.includes('Inter')).length,
  }));
  const buf = await page.screenshot({ fullPage: false }); // viewport only for stable diff
  await ctx.close();
  return { fontInfo, buf };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  for (const rel of PAGES) {
    const name = rel.replace(/[#/]/g, '_');
    const r = await shot(browser, REMOTE + rel);
    const l = await shot(browser, LOCAL + rel);
    const rp = PNG.sync.read(r.buf);
    const lp = PNG.sync.read(l.buf);
    const { width, height } = rp;
    let diffPx = 'size-mismatch';
    if (lp.width === width && lp.height === height) {
      const diff = new PNG({ width, height });
      diffPx = pixelmatch(rp.data, lp.data, diff.data, width, height, { threshold: 0.15 });
      fs.writeFileSync(`/tmp/diff${name}.png`, PNG.sync.write(diff));
    }
    const pct = typeof diffPx === 'number' ? ((diffPx / (width * height)) * 100).toFixed(2) + '%' : diffPx;
    console.log(`${name}`);
    console.log(`  remote: inter=${r.fontInfo.interLoaded} count=${r.fontInfo.interCount} | ${r.fontInfo.body.slice(0, 40)}`);
    console.log(`  local : inter=${l.fontInfo.interLoaded} count=${l.fontInfo.interCount} | ${l.fontInfo.body.slice(0, 40)}`);
    console.log(`  pixel diff: ${diffPx} (${pct})  -> /tmp/diff${name}.png`);
  }
  await browser.close();
}
main().catch(console.error);
