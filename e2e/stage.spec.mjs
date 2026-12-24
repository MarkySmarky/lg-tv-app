// The Screen: Signal's Home. The focused channel plays inside the icon's frame, its name beside it.
import { test, expect, press } from './fixtures.mjs';

const saved = { recent: ['kan.il', 'f24.fr'], settings: { theme: 'signal' } };
const name = (page) => page.locator('.stage:visible .stage-info .title > span').first();
const src = (page) => page.evaluate(() => document.getElementById('video').getAttribute('src') || '');

test.beforeEach(async ({ page }) => {
  await page.addInitScript((d) => { if (!localStorage.getItem('livetv.v1')) localStorage.setItem('livetv.v1', JSON.stringify(d)); }, saved);
  await page.goto('/');
  await expect(page.locator('.stage .focused')).toHaveCount(1);
});

test('the channel watched last plays silently, exactly inside the frame', async ({ page }) => {
  await expect(name(page)).toHaveText('Kan 11');
  await expect(page.locator('.stage .pstate')).toHaveClass(/playing/);
  expect(await src(page)).toContain('kan-ok');
  expect(await page.evaluate(() => document.getElementById('video').muted)).toBe(true);
  const [ring, video] = [await page.locator('.stage-ring').boundingBox(), await page.locator('#video').boundingBox()];
  for (const [a, b] of [[video.x - ring.x, 16], [video.y - ring.y, 16], [ring.x + ring.width - video.x - video.width, 16], [ring.y + ring.height - video.y - video.height, 16]]) expect(a).toBeCloseTo(b, 0);
});

test('Right changes the name at once and the picture after a rest', async ({ page }) => {
  await press(page, 'ArrowRight');
  await expect(name(page)).toHaveText('France 24');
  await expect.poll(() => src(page)).toContain('f24-ok');
});

test('OK opens full screen with sound; Back returns to the same channel, silent again', async ({ page }) => {
  await press(page, 'ArrowRight', 'Enter');
  await expect(page.locator('.player')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('video').muted)).toBe(false);
  await expect(page.locator('.player .state')).toHaveClass(/playing/);
  await press(page, 'Escape');
  if (await page.locator('.player').count()) await press(page, 'Escape');   // the first one closed the bar
  await expect(name(page)).toHaveText('France 24');
  expect(await page.evaluate(() => document.getElementById('video').muted)).toBe(true);
});

test('Down reaches the links; opening one stops the picture, Back brings it back', async ({ page }) => {
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter');
  await expect(page.locator('.countries-screen')).toBeVisible();
  expect(await src(page)).toBe('');
  await press(page, 'Escape');
  await expect(page.locator('.stage .focused')).toHaveText('Countries');
  await expect.poll(() => src(page)).toContain('kan-ok');
});

test('choosing another theme brings the other Home, and back', async ({ page }) => {
  for (const [id, stage] of [['sunset', 0], ['signal', 1]]) {
    await page.evaluate((t) => { App.ctx.openThemes(); App.ctx.store.setChoice('theme', t); App.Theme.apply(t); App.ctx.back(); }, id);
    await expect(page.locator('.screen.home:visible .focused')).toHaveCount(1);
    await expect(page.locator('.stage')).toHaveCount(stage);
  }
});

test('what is on now and next shows for the focused channel, without opening it', async ({ page }) => {
  await page.evaluate(() => {
    const at = (m) => new Date(Date.now() + m * 60000).toISOString();
    const list = [['Now Show', -30, 30], ['Next Show', 30, 60], ['Later Show', 60, 90]].map(([title, a, b]) => ({ title, since: at(a), till: at(b) }));
    App.Epg.ids['f24.fr'] = 1;
    App.Epg.lookup = (id, cb) => cb(id === 'f24.fr' ? App.Epg.nowNext(list, Date.now()) : null);
  });
  await press(page, 'ArrowRight');
  const info = page.locator('.stage-info');
  await expect(info.locator('.now .show')).toHaveText('Now Show');
  await expect(info.locator('.times')).toHaveText(/^\d\d:\d\d – \d\d:\d\d$/);
  await expect(info.locator('.prog i')).toHaveCount(1);
  await expect(info.locator('.next .show')).toHaveText(['Next Show', 'Later Show']);
  const text = await info.locator('.onnow').boundingBox(), box = await info.boundingBox();
  expect(text.y + text.height).toBeLessThanOrEqual(box.y + box.height);
  await press(page, 'ArrowLeft');
  await expect(info.locator('.onnow')).toHaveCount(0);
});

test('keeps what the other Home has: pins, the off-air mark, hidden rows and their order', async ({ page }) => {
  const restart = async (more) => {
    await page.evaluate((d) => localStorage.setItem('livetv.v1', JSON.stringify(d)), { ...saved, ...more });
    await page.reload();
    await expect(page.locator('.stage .focused')).toHaveCount(1);
  };
  await restart({ favorites: ['erste.de'], pins: [{ type: 'country', id: 'BR' }], home: { order: ['favorites', 'recent', 'browse'], hidden: [] } });
  await expect(name(page)).toHaveText('Das Erste');            // favorites first, as they chose
  await page.locator('.stage-links .tile', { hasText: 'Brazil' }).click();
  await expect(page.locator('.screen.list h1')).toHaveText('Brazil');
  await restart({ favorites: ['erste.de'], home: { order: [], hidden: ['recent'] } });
  await expect(name(page)).toHaveText('Das Erste');            // Recent is hidden
  await restart({ recent: ['gone.il'] });
  await expect(page.locator('.stage-channels .focused .badge.off')).toHaveText('May be off-air', { timeout: 15000 });
});
