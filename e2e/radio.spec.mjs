// The radio station list in a real browser: IndexedDB, the network and the app's start. Its rules are in test/radio.test.mjs.
import { test, expect } from './fixtures.mjs';

const station = (name, o) => ({ stationuuid: name, name, url_resolved: `https://s/${name}-ok.m3u8`, homepage: '', favicon: '', tags: 'news', countrycode: 'IL', codec: 'MP3', bitrate: 128, hls: 0, lastcheckok: 1, ...o });

// Radio Browser as the TV sees it. answer(url) → JSON, or null for a server that never answers.
async function radioBrowser(page, answer) {
  const asked = [];
  await page.route(/radio-browser\.info/, (r) => {
    const url = r.request().url(), json = answer(url);
    asked.push(url);
    if (json) return r.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  return asked;
}
const working = (url) => (url.endsWith('/servers') ? [{ name: 'a1.api.radio-browser.info' }] : [station('kol'), station('gal')]);
const load = (page, code) => page.evaluate((c) => App.ctx.radio.load(c).then((cat) => cat.listFor('country', c).map((ch) => ch.n)), code);

test('TV starts and plays without asking for radio, and while radio hangs', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const asked = await radioBrowser(page, () => null);
  await page.goto('/');
  await expect(page.locator('.home .tile.focused')).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);

  await page.evaluate(() => { App.ctx.radio.load('IL'); });          // never answered
  await expect.poll(() => asked.length).toBe(1);
  await page.evaluate(() => App.ctx.play(App.ctx.catalog.listFor('country', 'IL'), 0));
  await expect.poll(() => page.evaluate(() => window.__played)).toContain('https://s/kan-ok.m3u8');
  expect(errors).toEqual([]);
});

test('with every radio server down, loading fails and the TV list stays as it was', async ({ page }) => {
  await page.route(/radio-browser\.info/, (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('.home .tile.focused')).toBeVisible();
  expect(await page.evaluate(() => App.ctx.radio.load('IL').then(() => 'loaded', () => 'failed'))).toBe('failed');
  expect(await page.evaluate(() => App.ctx.catalog.data.channels.length)).toBe(8);
});

test('a country is downloaded once and is there after a restart, with the saved stations', async ({ page }) => {
  const asked = await radioBrowser(page, working);
  await page.goto('/');
  await expect(page.locator('.home .tile.focused')).toBeVisible();
  expect(await load(page, 'IL')).toEqual(['kol', 'gal']);
  await page.evaluate(() => { App.ctx.toggleFav(App.ctx.radio.current.data.channels[1]); });
  asked.length = 0;

  await page.reload();
  await expect(page.locator('.home .tile.focused')).toBeVisible();
  expect(await page.evaluate(() => App.ctx.catalog.listFor('favorites').map((ch) => ch.n))).toEqual(['gal']);
  expect(await load(page, 'IL')).toEqual(['kol', 'gal']);
  expect(await page.evaluate(() => App.ctx.radio.recentCountries())).toEqual(['IL']);
  expect(asked).toEqual([]);
});
