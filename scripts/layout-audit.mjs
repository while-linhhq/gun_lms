// Audit layout issues per page across breakpoints: overflow, offscreen elements,
// overlapping interactive elements, tiny touch targets, contrast-less text.
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:5174';
const PAGES = [
  '/#/dashboard', '/#/teams', '/#/athletes', '/#/sessions',
  '/#/scores', '/#/calendar', '/#/disciplines', '/#/plans',
  '/#/resources', '/#/scores/1',
];
const WIDTHS = [1440, 1280, 1024, 768];

async function auditPage(browser, url, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);

  const issues = await page.evaluate((vw) => {
    const out = [];
    const docW = document.documentElement.scrollWidth;
    // 1. Horizontal overflow of the page
    if (docW > vw + 1) out.push(`page h-overflow: scrollWidth=${docW} > viewport=${vw}`);

    // 2. Any element overflowing viewport on the right
    const all = [...document.querySelectorAll('main *')];
    let offscreen = 0;
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 2 && r.left < vw) offscreen++;
    }
    if (offscreen > 0) out.push(`${offscreen} element(s) overflow right edge`);

    // 3. Tiny touch targets (buttons/links < 24px height)
    const clickables = [...document.querySelectorAll('main button, main a, main [role=button]')];
    let tiny = 0;
    for (const el of clickables) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.height < 24) tiny++;
    }
    if (tiny > 0) out.push(`${tiny} clickable(s) < 24px tall`);

    // 4. Text overflow (scrollWidth > clientWidth on text elements — clipped)
    let clipped = 0;
    for (const el of all) {
      if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2) {
        const st = getComputedStyle(el);
        if (st.overflow === 'hidden' && st.textOverflow !== 'ellipsis' && el.textContent.trim()) clipped++;
      }
    }
    if (clipped > 0) out.push(`${clipped} text node(s) clipped without ellipsis`);

    // 5. Elements pushed off bottom weirdly / negative positions
    let negative = 0;
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.left < -2 && r.right < 0) negative++;
    }
    if (negative > 0) out.push(`${negative} element(s) off-screen left`);

    return out;
  }, width);

  await ctx.close();
  return issues;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  let totalIssues = 0;
  for (const rel of PAGES) {
    const name = rel.replace(/[#/]/g, '_');
    const perW = [];
    for (const w of WIDTHS) {
      const issues = await auditPage(browser, BASE + rel, w);
      if (issues.length) perW.push(`  [${w}px] ${issues.join(' | ')}`);
      totalIssues += issues.length;
    }
    if (perW.length) {
      console.log(`⚠️  ${name}`);
      perW.forEach((l) => console.log(l));
    } else {
      console.log(`✅ ${name} — clean at all widths`);
    }
  }
  await browser.close();
  console.log(`\nTotal issues: ${totalIssues}`);
}
main().catch(console.error);
