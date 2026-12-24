// Speed checks, run by `npm run perf` one at a time so other tests don't disturb the timings.
// They catch the app getting slower between versions; they don't predict the speed of a real TV.
import { readdirSync, statSync } from 'node:fs';
import { test, expect } from './fixtures.mjs';

const CPU_SLOWDOWN = 6;
const RUNS = 5;                 // each timing is the median of these

// Timings are about twice the slowest run seen on GitHub, whose machines differ by up to 2.5 times;
// counts and size don't depend on the machine, so they are tighter: about 1.2 times.
// Raise one only for a slowdown you accept, and say why in the pull request.
const LIMITS = {
  'launch to a usable Home (ms)': 1500,
  'open Countries (ms)': 240,
  'open Categories (ms)': 100,
  'open a long list (ms)': 90,
  'key press to the next frame (ms)': 55,
  'slow frames while holding Down (ms)': 80,
  'switch theme (ms)': 80,
  'layouts per key press': 2.7,
  'page elements on Home': 180,
  'page elements in a long list': 755,
  'JS and CSS (KB)': 320,       // raised from 230 for radio: its station list, screens, dial, Home player and the player's audio mode
};

function check(name, value, where = '') {
  const line = `${name}${where && ' in ' + where}: ${Math.round(value * 10) / 10}, limit ${LIMITS[name]}`;
  console.log(line);
  expect.soft(value, line).toBeLessThanOrEqual(LIMITS[name]);
}

// As big as the real list, but invented: 180 countries, 29 categories, 10,000 channels.
function bigCatalog() {
  const countries = [{ code: 'IL', name: 'Israel', flag: '', count: 0 }];
  for (let i = 1; i < 180; i++) countries.push({ code: 'X' + i, name: 'Country ' + i, flag: '', count: 0 });
  const categories = Array.from({ length: 29 }, (_, i) => ({ id: 'c' + i, name: 'Category ' + i, count: 0 }));
  const channels = Array.from({ length: 10000 }, (_, i) => {
    const country = countries[i % 6 ? i % 180 : 0], category = categories[i % 29];   // Israel gets the long list
    country.count++; category.count++;
    return { id: 'perf' + i, n: 'Channel ' + i, c: country.code, k: [category.id], l: '', s: [{ u: `https://s/p${i}-ok.m3u8`, q: '' }] };
  });
  return { updated: new Date().toISOString(), countries, categories, channels };
}

const median = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
async function medianOf(measure) {
  const times = [];
  for (let i = 0; i < RUNS; i++) times.push(await measure());
  return median(times);
}

async function launch(page) {
  await page.goto('/');
  const ready = await page.waitForFunction(() => document.querySelector('.home .tile.focused') && performance.now());
  return ready.jsonValue();     // counted from the start of the navigation
}

// Runs act in the page and waits until the browser has drawn the result.
const drawn = (page, act) => page.evaluate(`new Promise((done) => {
  const start = performance.now();
  (${act})();
  requestAnimationFrame(() => setTimeout(() => done(performance.now() - start)));
})`);

const elements = (page) => page.evaluate(() => document.querySelectorAll('*').length);
const openLongList = () => App.ctx.openList('country', 'IL');

let cdp;
test.beforeEach(async ({ page }) => {
  const json = bigCatalog();
  await page.route('**/data/catalog.json', (r) => r.fulfill({ json }));
  await page.addInitScript(() => {
    window.__down = (repeat) => {
      const e = new Event('keydown', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'keyCode', { value: 40 });
      Object.defineProperty(e, 'repeat', { value: repeat });
      document.dispatchEvent(e);
    };
  });
  cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
});

test('launch', async ({ page }) => {
  check('launch to a usable Home (ms)', await medianOf(() => launch(page)));
  check('page elements on Home', await elements(page));
});

test('opening screens', async ({ page }) => {
  await launch(page);
  for (const [name, open] of [
    ['open Countries (ms)', () => App.ctx.openCountries()],
    ['open Categories (ms)', () => App.ctx.openCategories()],
    ['open a long list (ms)', openLongList]]) {
    check(name, await medianOf(async () => {
      const ms = await drawn(page, open);
      await drawn(page, () => App.ctx.back());
      return ms;
    }));
  }
});

test('moving through a long list', async ({ page }) => {
  test.setTimeout(60000);       // a slow app must reach its limits and say so, not time out
  await launch(page);
  await drawn(page, openLongList);
  await expect(page.locator('.screen:visible h1')).toHaveText('Israel');
  check('page elements in a long list', await elements(page));

  check('key press to the next frame (ms)', await medianOf(() => drawn(page, () => window.__down(false))));

  const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;
  await cdp.send('Performance.enable');
  const before = await layouts();
  for (let i = 0; i < 20; i++) await drawn(page, () => window.__down(false));
  check('layouts per key press', (await layouts() - before) / 20);

  const position = () => page.locator('.screen:visible .focused').innerText();
  const from = await position();
  // The 95th percentile of 60 frames: the slowest ones, without a single hiccup of the machine.
  check('slow frames while holding Down (ms)', await medianOf(() => page.evaluate(() => new Promise((done) => {
    const frames = []; let last = performance.now();
    requestAnimationFrame(function next() {
      const now = performance.now();
      frames.push(now - last); last = now;
      if (frames.length === 60) return done(frames.sort((a, b) => a - b)[56]);
      window.__down(true);
      requestAnimationFrame(next);
    });
  }))));
  expect(await position()).not.toBe(from);        // it really moved
});

// Themes only change colours, so each must be as fast as the first: the same limit for all.
test('themes', async ({ page }) => {
  test.setTimeout(60000);
  await launch(page);
  const themes = await page.evaluate(() => App.Theme.all.map((t) => t.id));
  await drawn(page, () => App.ctx.openThemes());
  let next = 0;
  check('switch theme (ms)', await medianOf(async () => {
    await page.evaluate((id) => { window.__next = id; }, themes[next = (next + 1) % themes.length]);
    return drawn(page, () => App.Theme.apply(window.__next));
  }));
  await drawn(page, () => App.ctx.back());
  await drawn(page, openLongList);
  for (const id of themes) {
    await page.evaluate((t) => App.Theme.apply(t), id);
    await drawn(page, () => {});
    check('key press to the next frame (ms)', await medianOf(() => drawn(page, () => window.__down(false))), id);
  }
});

test('app size', () => {
  const dir = 'dist/browser';
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(js|css)$/.test(f) && !f.startsWith('data'));
  check('JS and CSS (KB)', files.reduce((sum, f) => sum + statSync(`${dir}/${f}`).size, 0) / 1024);
});
