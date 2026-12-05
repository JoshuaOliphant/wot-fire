// Smoke check: build, open dist/index.html in Chromium at phone width, start a game as Andor
// and wait until the turn order reaches one of the player's provinces. Exits non-zero on any
// page error or if the player's turn never comes.
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

// Playwright is not a dependency of the game: use a global install (npm i -g playwright).
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), execSync('npm root -g').toString().trim()] }));

execSync('node build.mjs', { stdio: 'inherit' });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('westlands-aflame-fast', '1'));
await page.goto('file://' + resolve('dist/index.html'));
let timedOut = null;
try {
  await page.click('[data-act=start][data-f=andor]');
  await page.waitForSelector('.feed.mine', { timeout: 60000 });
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
console.log('smoke ok: the player got a turn with no page errors');
