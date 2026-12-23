// Smoke check: build, open dist/index.html in Chromium at phone width, start a game as Andor
// and wait until the turn order reaches one of the player's provinces. Then load a save
// whose nation has fallen and check the end screen offers a new game. Exits non-zero on any
// page error or if the player's turn never comes.
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

// Playwright is not a dependency of the game: use a global install (npm i -g playwright).
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), execSync('npm root -g').toString().trim()] }));

execSync('node build.mjs', { stdio: 'inherit' });
const browser = await chromium.launch();
const SAVE_KEY = 'westlands-aflame-save-v1';
const errors = [];
/** Open the game at phone width in its own storage, holding `entries` before it loads. */
async function open(entries = []) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((kv) => kv.forEach(([k, v]) => localStorage.setItem(k, v)), [['westlands-aflame-fast', '1'], ...entries]);
  await page.goto('file://' + resolve('dist/index.html'));
  return page;
}
let timedOut = null;
try {
  const page = await open();
  await page.click('[data-act=start][data-f=andor]');
  await page.waitForSelector('.feed.mine', { timeout: 60000 });
  const save = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY));
  for (const p of Object.values(save.provinces)) if (p.owner === 'andor') p.owner = 'cairhien';
  save.factions.andor.alive = false;
  // a fresh page, since Chromium can drop file:// storage across a reload
  const fallen = await open([[SAVE_KEY, JSON.stringify(save)]]);
  await fallen.click('[data-act=continue]');
  await fallen.click('[data-act=new]', { timeout: 10000 });
  await fallen.waitForSelector('[data-act=start]', { timeout: 10000 });
} catch (e) {
  timedOut = e;
} finally {
  await browser.close();
}
if (timedOut) errors.unshift(timedOut.message);
if (errors.length) {
  console.error('page errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('smoke ok: the player got a turn and a fallen nation got its end screen, with no page errors');
