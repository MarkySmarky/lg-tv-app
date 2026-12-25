// Draws the README's pictures (npm run screenshots): builds the desktop preview, drives it with the
// keyboard as the remote, with invented channels and stations (screenshots/demo.mjs), hangs its screens on
// the TV of a rendered room (screenshots/room.mjs), and lays them out with screenshots/*.html. Offline: every
// request the app makes is answered here.
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { light } from './screenshots/room.mjs';

export const OUTPUTS = ['hero.png', 'living-room.webp', 'moments.webp', 'remote.png'].map((name) => `docs/screenshots/${name}`);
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
  const sharp = (await import('sharp')).default;
  const { mediaStub } = await import('../e2e/fixtures.mjs');
  const demo = await import('./screenshots/demo.mjs');
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, locale: 'en-DE', baseURL: `http://localhost:${PORT}` });
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const image = (r, body) => r.fulfill({ contentType: 'image/svg+xml', headers: cors, body });
  const programmes = {};
  for (const [name, { picture, over }] of Object.entries(demo.programmes)) {
    const jpeg = await sharp(at(`scripts/screenshots/room/${picture}`)).resize(1920, 1080).composite([{ input: Buffer.from(over) }]).jpeg({ quality: 95 }).toBuffer();
    programmes[name] = `url("data:image/jpeg;base64,${jpeg.toString('base64')}") center / cover`;
  }
  await page.clock.setFixedTime(new Date(2026, 0, 15, 20, 30));
  await page.addInitScript(mediaStub);
  await page.addInitScript(({ favorites, recent }) => {
    if (!localStorage.getItem('livetv.v1')) localStorage.setItem('livetv.v1', JSON.stringify({ settings: { autoPinned: 'DE' }, pins: [{ type: 'country', id: 'DE' }], favorites, recent }));
    window.addEventListener('DOMContentLoaded', () => { App.config.minChannels = 1; });
  }, { favorites: demo.favorites, recent: demo.recent });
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

  // From here the channels play: each screen starts the app again, in a theme, with a programme on.
  const start = async (theme, programme, hour = 20) => {
    await page.clock.setFixedTime(new Date(2026, 0, 15, hour, 30));
    await page.goto('/none');                                // away from the app first: it saves its own state when it closes
    await page.evaluate(([t, favorites]) => {
      const d = JSON.parse(localStorage.getItem('livetv.v1'));
      d.settings.theme = t;
      d.favorites = favorites;                               // no stations: Radio then opens on the country's
      d.recentRadio = [];
      localStorage.setItem('livetv.v1', JSON.stringify(d));
    }, [theme, demo.favorites]);
    await page.goto('/');
    await focused.first().waitFor();
    if (programme) await page.addStyleTag({ content: `#video { background: ${programmes[programme]}; }` });
  };
  const fullScreen = async (id, programme) => {
    await page.addStyleTag({ content: `#video-layer { background: ${programmes[programme]}; } #video { opacity: 0; }` });
    await page.evaluate((channel) => {
      const list = App.ctx.catalog.listFor('country', 'DE');
      App.ctx.play(list, list.findIndex((c) => c.id === channel));
    }, id);
    await page.locator('.player .state.playing').waitFor({ state: 'attached' });
    await press('Enter');                                    // the channel bar
  };

  await start('sunset');
  await fullScreen('travel', 'balloons');
  await shot('player');
  await start('black', null, 23);
  await fullScreen('music', 'concert');
  await shot('concert');
  await start('sunset', 'sailing');
  await page.evaluate(() => App.ctx.openList('country', 'DE'));
  await page.locator('.screen:visible .pstate.playing').waitFor({ state: 'attached' });
  while (!/Kestrel Sport/.test(await focused.textContent())) await press('ArrowDown');
  await page.locator('.screen:visible .pstate.playing').waitFor({ state: 'attached' });
  await shot('list');
  await start('daylight', null, 8);
  await page.evaluate(() => App.ctx.goSection('radio'));
  await focused.filter({ hasText: 'Harbor FM' }).waitFor();
  await press('ArrowRight', 'ArrowRight', 'Enter');
  await page.locator('.dial.onair').waitFor();
  await shot('daylight');
  await page.close();
}

// Each view of the room (screenshots/room/, rendered by screenshots/blender/), and the screen that is on in it.
const ON_THE_TV = { evening: 'player', sofa: 'list', side: 'home', morning: 'daylight', night: 'concert' };

// Saved as room-<room>.png in dir.
async function hang(dir, room, screen) {
  const sharp = (await import('sharp')).default;
  const raw = async (file, size) => {
    const { data, info } = await sharp(file).resize(size).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  };
  const { corners, ...settings } = JSON.parse(await readFile(at('scripts/screenshots/room/rooms.json'), 'utf8'))[room];
  const base = await raw(at(`scripts/screenshots/room/${room}-base.webp`)), glow = await raw(at(`scripts/screenshots/room/${room}-glow.webp`));
  const lit = light({ ...settings, base, glow, corners: corners.map(([x, y]) => [x * base.width, y * base.height]) }, await raw(join(dir, `${screen}.png`)));
  await sharp(lit.data, { raw: { width: lit.width, height: lit.height, channels: 3 } }).png().toFile(join(dir, `room-${room}.png`));
}

// One of screenshots/*.html, as a picture in docs/screenshots/: a PNG for drawings, a WebP for photo-like rooms.
async function compose(browser, dir, file, width, height) {
  const sharp = (await import('sharp')).default, [name, type] = file.split('.');
  await copyFile(at(`scripts/screenshots/${name}.html`), join(dir, `${name}.html`));
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(pathToFileURL(join(dir, `${name}.html`)).href);
  const png = await page.screenshot({ omitBackground: true });
  const picture = type === 'webp' ? sharp(png).webp({ quality: 88, effort: 6 }) : sharp(png).png({ palette: true, quality: 95, effort: 8 });
  await writeFile(at(`docs/screenshots/${file}`), await picture.toBuffer());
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
    for (const [room, screen] of Object.entries(ON_THE_TV)) await hang(dir, room, screen);
    await compose(browser, dir, 'hero.png', 1600, 840);
    await compose(browser, dir, 'living-room.webp', 1600, 880);
    await compose(browser, dir, 'moments.webp', 1600, 1048);
    await compose(browser, dir, 'remote.png', 1600, 1080);
    await compose(browser, dir, 'social.png', 1280, 640);
    console.log(`Drew ${[...OUTPUTS, SOCIAL].join(', ')}`);
    if (process.argv.includes('--keep')) console.log(`The screens they were made from: ${dir}`);
    else await rm(dir, { recursive: true });
  } finally {
    await browser?.close();
    server.kill();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
