// The channel list comes straight from iptv-org, built on the TV in a background worker.
import { test, expect } from './fixtures.mjs';

// A tiny iptv-org API: one fresh channel.
const RAW = {
  channels: [{ id: 'fresh.il', name: 'Fresh TV', country: 'IL', categories: ['news'], is_nsfw: false, closed: null }],
  streams: [{ channel: 'fresh.il', url: 'https://s/fresh-ok.m3u8', quality: '720p', labels: [] }],
  logos: [], countries: [{ code: 'IL', name: 'Israel', flag: '' }], categories: [{ id: 'news', name: 'News' }], blocklist: [],
};
async function iptvOrg(page) {
  const asked = [];
  await page.route('https://iptv-org.github.io/api/*.json', (r) => {
    const f = r.request().url().split('/').pop().replace('.json', '');
    asked.push(f);
    return r.fulfill({ json: RAW[f], headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  return asked;
}
// The list the TV remembers, from its IndexedDB (null when none).
const cached = (page) => page.evaluate(() => new Promise((resolve) => {
  const r = indexedDB.open('livetv', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => {
    const g = r.result.transaction('kv').objectStore('kv').get('livetv.catalog');
    g.onsuccess = () => { r.result.close(); resolve(g.result ? JSON.parse(g.result) : null); };
  };
}));
// What the TV does when the person switches to another app (and back).
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('with no list in the package, the TV builds one from iptv-org', async ({ page }) => {
  await iptvOrg(page);
  await page.route('**/data/catalog.json', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await expect(page.locator('.row h2').first()).toHaveText('Israel', { timeout: 10000 });
  await expect(page.locator('.screen:visible')).toContainText('Fresh TV');
  expect((await cached(page)).channels.map((c) => c.n)).toEqual(['Fresh TV']);
});

test('an old list is refreshed from iptv-org in the background and remembered', async ({ page }) => {
  const asked = await iptvOrg(page);
  const workers = [];
  page.on('worker', (w) => workers.push(w));
  await page.goto('/');                                   // the packaged list is from 2026-01-01: stale
  await expect.poll(async () => (await cached(page)) && (await cached(page)).channels.length, { timeout: 10000 }).toBe(1);
  expect(asked.sort()).toEqual(['blocklist', 'categories', 'channels', 'countries', 'logos', 'streams']);
  expect(workers.length).toBe(1);                        // built off the screen's thread
});

test('the remembered list is used on the next launch, without asking iptv-org again', async ({ page }) => {
  const asked = await iptvOrg(page);
  await page.goto('/');
  await expect.poll(async () => !!(await cached(page)), { timeout: 10000 }).toBe(true);
  asked.length = 0;
  await page.reload();
  await expect(page.locator('.screen:visible h1')).toHaveText(/^Good /);
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);                              // fresh (just built): no new download
});

test('a refreshed list waits until the app is out of sight, so the screen never jumps', async ({ page }) => {
  await iptvOrg(page);
  await page.goto('/');                                   // packaged list: Kan 11, i24 News, …
  await expect.poll(async () => !!(await cached(page)), { timeout: 10000 }).toBe(true);
  await page.waitForTimeout(200);
  await expect(page.locator('.screen:visible')).toContainText('Kan 11');   // still the list on screen
  await setHidden(page, true);
  await setHidden(page, false);
  await expect(page.locator('.screen:visible')).not.toContainText('Kan 11'); // fresh list: one channel
  await expect(page.locator('.screen:visible')).toContainText('Fresh TV');
});

test('a list an earlier version left in localStorage is removed (it crowded out favorites)', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('livetv.catalog', 'x'.repeat(1000)); } });
  await page.goto('/');
  await expect(page.locator('.screen:visible h1')).toHaveText(/^Good /);
  expect(await page.evaluate(() => localStorage.getItem('livetv.catalog'))).toBe(null);
});

// First launch with no list anywhere and iptv-org out of reach (TV offline): never a dead end.
async function firstLaunchOffline(page) {
  await page.route('**/data/catalog.json', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/');                                    // iptv-org is unreachable (fixtures)
  await expect(page.locator('#splash')).toContainText('Press OK to try again', { timeout: 10000 });
}

test('first launch offline: the message has no address or file name in it', async ({ page }) => {
  await page.addInitScript(() => { window.Worker = undefined; });   // built on the page: its errors carry the full address
  await firstLaunchOffline(page);
  await expect(page.locator('#splash .splash-text')).toHaveText('Could not get the channel list. Check that the TV is online. Press OK to try again.');
});

test('first launch offline: OK tries again once the TV is online', async ({ page }) => {
  await firstLaunchOffline(page);
  await iptvOrg(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('.screen:visible')).toContainText('Israel', { timeout: 10000 });
  await expect(page.locator('#splash')).toBeHidden();
});

test('first launch offline: coming back to the app tries again', async ({ page }) => {
  await firstLaunchOffline(page);
  await iptvOrg(page);
  await setHidden(page, true);
  await setHidden(page, false);
  await expect(page.locator('.screen:visible')).toContainText('Israel', { timeout: 10000 });
});

test('a remembered list from an older app version is rebuilt at launch, not shown', async ({ page }) => {
  const asked = await iptvOrg(page);
  await page.goto('/');
  await expect.poll(async () => !!(await cached(page)), { timeout: 10000 }).toBe(true);
  await page.evaluate(() => new Promise((resolve) => {    // fresh, but without the format number
    const r = indexedDB.open('livetv', 1);
    r.onsuccess = () => {
      const old = { updated: new Date().toISOString(), countries: [{ code: 'FR', name: 'France', flag: '', count: 1 }],
        categories: [], channels: [{ id: 'old.fr', n: 'Old TV', c: 'FR', k: [], l: '', s: [{ u: 'https://s/x', q: '' }] }] };
      const t = r.result.transaction('kv', 'readwrite');
      t.objectStore('kv').put(JSON.stringify(old), 'livetv.catalog');
      t.oncomplete = () => { r.result.close(); resolve(); };
    };
  }));
  asked.length = 0;
  await page.reload();
  await expect(page.locator('.screen:visible h1')).toHaveText(/^Good /, { timeout: 10000 });
  await expect(page.locator('.screen:visible')).toContainText('Israel');
  await expect(page.locator('.screen:visible')).not.toContainText('France');
  expect(asked.length).toBe(6);
});

test('the opening screen shows the name and a moving loader; the loader stops when it waits on the person', async ({ page }) => {
  await page.route('**/data/catalog.json', (r) => r.fulfill({ status: 404, body: '' }));
  // Hold the download until the loader is checked, else it can fail first and stop the loader.
  let release;
  const held = new Promise((res) => { release = res; });
  await page.route('**/iptv-org.github.io/**', async (r) => { await held; await r.abort(); });
  await page.goto('/');
  await expect(page.locator('#splash .splash-title')).toHaveText('Live TV');
  await expect(page.locator('body')).toHaveClass(/^sky-\w+$/);   // lit like Home, by the time of day
  await expect(page.locator('#splash .splash-shine')).toBeVisible();   // the icon itself is the loader
  await expect(page.locator('#splash .splash-text')).toBeHidden();     // no status text while loading
  release();
  await expect(page.locator('#splash')).toContainText('Press OK to try again', { timeout: 10000 });
  await expect(page.locator('#splash .splash-text')).toBeVisible();
  await expect(page.locator('#splash')).toHaveClass(/waiting/);        // shine and pulse stop
});
