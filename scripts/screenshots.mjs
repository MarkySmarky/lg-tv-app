// Draws the README's pictures (npm run screenshots): builds the desktop preview, drives it with the
// keyboard as the remote, with invented channels and stations (screenshots/demo.mjs), and lays the
// screens out with screenshots/*.html. Offline: every request the app makes is answered here.
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const OUTPUTS = ['docs/screenshots/hero.png', 'docs/screenshots/remote.png', 'docs/screenshots/tour.png'];
// Shown where someone shares a link to the repo. GitHub has no API for it: upload it in Settings → Social preview.
export const SOCIAL = 'docs/screenshots/social.png';
const PORT = 8766;   // not the tests' port: both can run at once
const root = fileURLToPath(new URL('..', import.meta.url));
const at = (p) => join(root, p);

const run = (args) => new Promise((done, fail) => spawn(process.execPath, args, { cwd: root, stdio: 'inherit' })
  .on('exit', (code) => (code ? fail(new Error(`${args.join(' ')} exited ${code}`)) : done())));

async function listening(url) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Nothing answers at ${url}`);
}

// The screens of the app, saved as PNG files in dir.
async function capture(browser, dir) {
  const { mediaStub } = await import('../e2e/fixtures.mjs');
  const demo = await import('./screenshots/demo.mjs');
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, locale: 'en-DE', baseURL: `http://localhost:${PORT}` });
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const image = (r, body) => r.fulfill({ contentType: 'image/svg+xml', headers: cors, body });
  await page.clock.setFixedTime(new Date(2026, 0, 15, 20, 30));
  await page.addInitScript(mediaStub);
  await page.addInitScript(() => {
    if (!localStorage.getItem('livetv.v1')) localStorage.setItem('livetv.v1', JSON.stringify({ settings: { autoPinned: 'DE' }, pins: [{ type: 'country', id: 'DE' }], favorites: ['news24', 'docs', 'fun'], recent: ['news24', 'kids'] }));
    window.addEventListener('DOMContentLoaded', () => { App.config.minChannels = 1; });
  });
  await page.route((url) => url.hostname !== 'localhost', (r) => r.abort());
  await page.route('**/data/catalog.json', (r) => r.fulfill({ json: demo.catalog }));
  await page.route('https://img.demo/**', (r) => image(r, demo.images[r.request().url().split('/').pop()]));
  await page.route('https://flagcdn.com/**', (r) => image(r, demo.flag));
  await page.route('https://s/**', (r) => r.fulfill({ headers: cors, contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXTINF:6,\na.ts\n' }));
  await page.route(/radio-browser\.info/, (r) => {
    const url = r.request().url();
    r.fulfill({ headers: cors, json: url.endsWith('/servers') ? [{ name: 'a1.api.radio-browser.info' }]
      : url.includes('/countries?') ? [{ iso_3166_1: 'DE', name: 'Germany', stationcount: demo.stations.length }] : demo.stations });
  });

  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  const focused = page.locator('.screen:visible .focused');
  // Once every picture on screen has loaded and nothing is still moving.
  const shot = async (name) => {
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    await page.waitForTimeout(900);
    await page.evaluate(() => { document.getElementById('toast').style.display = 'none'; });   // a passing message isn't the picture
    await page.screenshot({ path: join(dir, `${name}.png`) });
  };

  await page.goto('/');
  await page.locator('.home .focused').waitFor();
  await page.evaluate(() => App.ctx.goSection('radio'));
  await focused.filter({ hasText: 'Harbor FM' }).waitFor();
  await press('y', 'ArrowRight', 'y', 'Enter');            // two favorite stations, then play the second
  await page.locator('.dial.onair').waitFor();
  await shot('dial');
  await press('Escape', 'Escape');                         // Home, with the station still playing
  await page.locator('#radiobar.playing').waitFor();
  await shot('home');

  // TV full screen: it takes over from the radio.
  await page.addStyleTag({ content: `#video-layer { background: url("data:image/svg+xml,${encodeURIComponent(demo.picture)}"); } #video { opacity: 0; }` });
  await page.evaluate(() => App.ctx.play(App.ctx.catalog.listFor('country', 'DE'), 0));
  await page.locator('.player .state.playing').waitFor({ state: 'attached' });
  await press('Enter');                                    // the channel bar
  await shot('player');

  // The tour: a list with its preview, Signal's Home, the Theme screen, and the dial in Daylight.
  const restart = async (theme) => {
    await page.evaluate((t) => {
      const d = JSON.parse(localStorage.getItem('livetv.v1'));
      d.settings.theme = t;
      d.favorites = ['news24', 'docs', 'fun'];                // no stations: Radio then opens on the country's
      d.recentRadio = [];
      localStorage.setItem('livetv.v1', JSON.stringify(d));
    }, theme);
    await page.reload();
    await focused.first().waitFor();
  };
  const showVideo = () => page.addStyleTag({ content: `#video { background: url("data:image/svg+xml,${encodeURIComponent(demo.picture)}") center / cover; }` });
  await restart('sunset');
  await showVideo();
  await page.evaluate(() => App.ctx.openList('country', 'DE'));
  await page.locator('.screen:visible .pstate.playing').waitFor({ state: 'attached' });
  await shot('list');
  await restart('sunset');
  await page.evaluate(() => App.ctx.goSection('settings'));
  const setting = page.locator('.screen:visible .setting.focused .sname');
  for (let i = 0; i < 40 && await setting.textContent() !== 'Theme'; i++) await press('ArrowDown');
  await press('Enter');
  await page.locator('.themes-screen .focused').waitFor();
  await shot('themes');
  await restart('signal');
  await showVideo();
  await page.locator('.stage .pstate.playing').waitFor({ state: 'attached' });
  await shot('signal');
  await restart('daylight');
  await page.evaluate(() => App.ctx.goSection('radio'));
  await focused.filter({ hasText: 'Harbor FM' }).waitFor();
  await press('ArrowRight', 'ArrowRight', 'Enter');
  await page.locator('.dial.onair').waitFor();
  await shot('daylight');
  await page.close();
}

// One of screenshots/*.html, as a PNG in docs/screenshots/.
async function compose(browser, dir, name, width, height) {
  const sharp = (await import('sharp')).default;
  await copyFile(at(`scripts/screenshots/${name}.html`), join(dir, `${name}.html`));
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(pathToFileURL(join(dir, `${name}.html`)).href);
  const png = await page.screenshot({ omitBackground: true });
  await writeFile(at(`docs/screenshots/${name}.png`), await sharp(png).png({ palette: true, quality: 95, effort: 8 }).toBuffer());
  await page.close();
}

async function main() {
  const { chromium } = await import('@playwright/test');
  const preinstalled = '/opt/pw-browsers/chromium';
  const dir = await mkdtemp(join(tmpdir(), 'livetv-shots-'));
  await run(['scripts/build.mjs', 'browser']);
  const server = spawn(process.execPath, ['scripts/serve.mjs', String(PORT), 'dist/browser'], { cwd: root, stdio: 'ignore' });
  let browser;
  try {
    await listening(`http://localhost:${PORT}`);
    browser = await chromium.launch(existsSync(preinstalled) ? { executablePath: preinstalled } : {});
    await capture(browser, dir);
    await copyFile(at('assets/icon.svg'), join(dir, 'icon.svg'));
    await compose(browser, dir, 'hero', 1600, 840);
    await compose(browser, dir, 'remote', 1600, 1080);
    await compose(browser, dir, 'tour', 1600, 1080);
    await compose(browser, dir, 'social', 1280, 640);
    console.log(`Drew ${[...OUTPUTS, SOCIAL].join(', ')}`);
    if (process.argv.includes('--keep')) console.log(`The screens they were made from: ${dir}`);
    else await rm(dir, { recursive: true });
  } finally {
    await browser?.close();
    server.kill();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
