// Snapshot all pages from remote (Windows) and local (Ubuntu), compare layout metrics.
import { chromium } from 'playwright';

const REMOTE = 'https://gun-lms.aivo.io.vn';
const LOCAL = 'http://127.0.0.1:5174';
const PAGES = [
  '/#/dashboard', '/#/teams', '/#/athletes', '/#/sessions',
  '/#/scores', '/#/calendar', '/#/disciplines', '/#/plans',
  '/#/resources', '/#/scores/1',   // detail page
];

async function snapshotOne(browser, url, label) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  // Wait extra for fonts to render
  await page.waitForTimeout(2000);

  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const main = document.querySelector('main');
    const sidebar = document.querySelector('aside');

    // Computed font on body
    const fs = getComputedStyle(body).fontFamily;
    const loadedFonts = [...document.fonts].map((f) => `${f.family} ${f.weight}`).slice(0, 10);

    return {
      title: document.title,
      url: location.href,
      viewport: { w: innerWidth, h: innerHeight },
      dpr: devicePixelRatio,
      body: { w: body.scrollWidth, h: body.scrollHeight },
      root: { w: doc.scrollWidth, h: doc.scrollHeight },
      sidebarW: sidebar ? sidebar.getBoundingClientRect().width : null,
      mainW: main ? main.getBoundingClientRect().width : null,
      fontFamily: fs,
      loadedFonts,
      textNodes: body.innerText.length,
    };
  });

  // Take a full-page screenshot
  const pngPath = `/tmp/${label.replace(/[^a-z0-9]/g, '_')}.png`;
  await page.screenshot({ path: pngPath, fullPage: true });

  await ctx.close();
  return { label, path: pngPath, metrics };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const results = { remote: [], local: [] };

  for (const rel of PAGES) {
    const name = rel.replace(/^\//, '').replace(/[#/]/g, '_');
    console.log(`=== ${name} ===`);
    const rm = await snapshotOne(browser, REMOTE + rel, `remote-${name}`);
    results.remote.push(rm);
    const lc = await snapshotOne(browser, LOCAL + rel, `local-${name}`);
    results.local.push(lc);

    // Compare
    const r = rm.metrics;
    const l = lc.metrics;
    const diffs = [];
    if (r.sidebarW !== l.sidebarW) diffs.push(`sidebarW: remote=${r.sidebarW} local=${l.sidebarW}`);
    if (r.mainW !== l.mainW) diffs.push(`mainW: remote=${r.mainW} local=${l.mainW}`);
    if (r.dpr !== l.dpr) diffs.push(`DPR: remote=${r.dpr} local=${l.dpr}`);
    if (r.body.w !== l.body.w) diffs.push(`body.w: remote=${r.body.w} local=${l.body.w}`);
    if (r.body.h !== l.body.h) diffs.push(`body.h: remote=${r.body.h} local=${l.body.h}`);
    // font family loaded check
    if (l.fontFamily.includes('Inter') && !r.fontFamily.includes('Inter')) {
      diffs.push('Inter NOT loaded on remote!');
    }
    if (diffs.length) console.log('  DIFFS:', diffs.join('; '));
    else console.log('  OK — no metric differences');
  }

  await browser.close();
  console.log('\n=== DONE ===');
  console.log('Screenshots:');
  for (const side of ['remote', 'local']) {
    for (const r of results[side]) {
      console.log(`  ${r.label}: ${r.path}`);
    }
  }
}

main().catch(console.error);
