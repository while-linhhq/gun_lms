// Deep dive: list overflowing elements with tag + first class + text snippet
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:5174';
const TARGETS = ['/#/athletes', '/#/calendar', '/#/scores/1'];

async function main() {
  const browser = await chromium.launch({ headless: true });
  for (const rel of TARGETS) {
    const ctx = await browser.newContext({ viewport: { width: 768, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + rel, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);

    const overflowers = await page.evaluate(() => {
      const vw = window.innerWidth;
      const out = [];
      const all = [...document.querySelectorAll('main *')];
      for (const el of all) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > vw + 2 && r.left < vw) {
          const tag = el.tagName;
          const cls = el.className?.slice(0, 60) || '';
          const text = (el.textContent || '').slice(0, 50);
          out.push({ tag, cls, text, overflowRight: Math.round(r.right - vw), width: Math.round(r.width) });
        }
      }
      return out.slice(0, 30); // cap
    });
    console.log(`\n=== ${rel} (768px) ===`);
    if (overflowers.length === 0) { console.log('  no overflow'); continue; }
    for (const o of overflowers) {
      console.log(`  <${o.tag}> class="${o.cls}" text="${o.text}" overflow=${o.overflowRight}px width=${o.width}px`);
    }
    await ctx.close();
  }
  await browser.close();
}
main().catch(console.error);
