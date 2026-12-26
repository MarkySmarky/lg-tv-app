import { appVersion } from '../scripts/release-notes.mjs';
import { test, expect, press, catalog } from './fixtures.mjs';

const focused = (page) => page.locator('.screen:visible .focused');
const screenTitle = (page) => page.locator('.screen:visible h1');
const browse = (page) => page.locator('.home .row.browse .tile .name');
const GREETING = /^Good (morning|afternoon|evening)$/;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('.screen:visible .focused')).toContainText('Kan 11'); // Home starts on the country's channels
  await press(page, 'ArrowDown');                          // most tests start from Browse: Israel
});

const playerState = (page) => page.locator('.player .state');
const played = (page) => page.evaluate(() => window.__played.slice());
// Full screen, on this channel: the one the last played address belongs to.
const watching = async (page, name, opts) => {
  await expect(page.locator('.screen.player')).toBeVisible();
  await expect.poll(async () => {
    const url = (await played(page)).pop();
    return (catalog.channels.find((c) => c.s.some((s) => s.u === url)) || {}).n;
  }, opts).toBe(name);
  await expect(playerState(page)).toHaveClass(/playing|buffering/);   // it answered
};

test('browse a country, watch, zap with CH+/CH-, and return with Back', async ({ page }) => {
  await press(page, 'Enter');                              // Browse -> Israel
  await expect(screenTitle(page)).toHaveText('Israel');
  await press(page, 'Enter');                               // first channel
  await watching(page, 'Kan 11');
  await press(page, 'PageUp');                              // CH+
  await watching(page, 'i24 News');
  await press(page, 'PageDown');                            // CH-
  await watching(page, 'Kan 11');
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'Escape');                              // hides the channel strip
  await expect(page.locator('.player .strip')).toHaveCount(0);
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText('Israel');
  await expect(focused(page)).toContainText('Kan 11');
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('.row').first()).toContainText('Kan 11'); // Recent
});

test('OK from a guide goes full screen without a second tune-in', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => played(page), { timeout: 3000 }).toEqual(['https://s/kan-ok.m3u8']);
  await page.waitForTimeout(200);
  await press(page, 'Enter');
  await watching(page, 'Kan 11');
  expect(await played(page)).toEqual(['https://s/kan-ok.m3u8']);
});

test('Back after zapping lands on the channel you ended on', async ({ page }) => {
  await page.evaluate(() => { App.config.stuckMs = 60000; });
  await page.evaluate(() => App.ctx.openList('category', 'news'));   // Kan 11, i24, France 24, Stall TV
  await press(page, 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'PageDown');                            // wraps to the last channel
  await watching(page, 'Stall TV');
  const before = (await played(page)).length;
  await press(page, 'Escape', 'Escape');                    // strip, then the player
  await expect(screenTitle(page)).toHaveText('News');
  await expect(focused(page)).toContainText('Stall TV');
  await page.waitForTimeout(300);
  expect((await played(page)).length).toBe(before);
});

test('a dead first source starts at once and is dropped as soon as the check answers', async ({ page }) => {
  await page.evaluate(() => { App.config.startTimeout = 20000; });   // the player alone would wait 20 s
  await press(page, 'Enter', 'ArrowDown', 'Enter');         // Israel -> i24 News
  await watching(page, 'i24 News', { timeout: 3000 });
  await expect(playerState(page)).toHaveClass(/playing/);
  expect(await played(page)).toEqual(['https://s/i24-silent-dead.m3u8', 'https://s/i24-ok.m3u8']);
  expect(page.probed).toContain('https://s/i24-silent-dead.m3u8');
});

test('a channel refused in this country says so', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'DE'));
  await expect(screenTitle(page)).toHaveText('Germany');
  await press(page, 'ArrowDown', 'Enter');                  // Das Erste, Geo TV
  await expect(page.locator('.player .state.offair')).toContainText("Geo TV isn't available in your country");
  await expect(page.locator('.player .state.offair')).toContainText('Its broadcaster only allows viewers in Germany.');
});

test('resting on a channel in a guide checks its neighbours too', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 focused
  await expect.poll(() => page.probed).toContain('https://s/i24-ok.m3u8');
  expect(await played(page)).not.toContain('https://s/i24-ok.m3u8');
});

test('off-air screen waits for a button', async ({ page }) => {
  await press(page, 'Enter', 'ArrowDown', 'ArrowDown', 'Enter');   // Gone TV: dead, then hangs
  await expect(page.locator('.player .state.offair')).toContainText("Gone TV isn't responding right now", { timeout: 5000 });
  await expect(page.locator('.player .state .plate .initials')).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.locator('.player .state.offair')).toBeVisible();
  await expect(page.locator('.player .obtn.focused')).toHaveText(/^Next channel: Kan 11/);
  await expect(page.locator('.player .obtn').last()).toHaveText('Back to list');
  await press(page, 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'Escape', 'Escape');                    // strip, then the player
  await expect(page.locator('.screen:visible .tile', { hasText: 'Gone TV' })).toContainText('May be off-air');
});

test('buffering badge appears on a stall and then reconnects', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('category', 'news'));
  await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); // Stall TV
  await expect(page.locator('.player .state.buffering')).toContainText('Buffering…');
  await expect(page.locator('.player .state.buffering')).toContainText('Reconnecting…', { timeout: 3000 });
});

test('playing from Home stops the video on Back', async ({ page }) => {
  await press(page, 'Enter', 'y', 'Escape');                // favorite Kan 11
  await expect(page.locator('.row h2').first()).toHaveText('Favorites');
  await press(page, 'ArrowUp', 'Enter');                    // focus comes back on Browse
  await watching(page, 'Kan 11');
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('#video')).not.toHaveAttribute('src', /.+/);
});

test('going to the background stops and resumes', async ({ page }) => {
  await press(page, 'Enter', 'Enter');
  await expect(playerState(page)).toHaveClass(/playing/);
  const setHidden = (h) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, h);
  await setHidden(true);
  await expect(page.locator('#video')).not.toHaveAttribute('src', /.+/);
  const n = (await played(page)).length;
  await setHidden(false);
  await expect.poll(async () => (await played(page)).slice(n)).toEqual(['https://s/kan-ok.m3u8']);
  await watching(page, 'Kan 11');
});

test('favorite a channel with Yellow; it appears on Home and survives a restart', async ({ page }) => {
  await press(page, 'Enter', 'ArrowDown', 'y');
  await expect(page.locator('#toast')).toHaveText('Added i24 News to Favorites');
  await expect(focused(page).locator('.badge.fav svg')).toBeVisible();
  await press(page, 'Escape');
  await expect(page.locator('.row h2').first()).toHaveText('Favorites');
  await page.reload();
  await expect(page.locator('.row h2').first()).toHaveText('Favorites');
  await expect(page.locator('.row.channels').nth(0)).toContainText('i24 News');
});

test("the TV's country is in Browse on the first start; unpinned, it stays away", async ({ page }) => {
  await expect(browse(page)).toHaveText(['Israel', 'All countries', 'All categories', 'Radio']);
  await press(page, 'y');
  await expect(page.locator('#toast')).toHaveText('Unpinned Israel');
  await page.reload();
  await expect(browse(page)).toHaveText(['All countries', 'All categories', 'Radio']);
});

test('pin a country from its page; Browse gets a tile for it', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'FR'));
  await expect(screenTitle(page)).toHaveText('France');
  await press(page, 'ArrowUp', 'ArrowRight');              // past the Categories button
  await expect(page.locator('.button.focused')).toContainText('Pin to Home');
  await press(page, 'Enter');
  await expect(page.locator('.button.focused')).toContainText('Unpin from Home');
  await press(page, 'Escape');
  await expect(browse(page)).toHaveText(['Israel', 'France', 'All countries', 'All categories', 'Radio']);
});

const toSearch = async (page) => {
  await press(page, 'ArrowLeft', 'ArrowDown', 'Enter');    // menu -> Search
  await expect(screenTitle(page)).toHaveText('Search');
};

test('search by name and play a result', async ({ page }) => {
  await toSearch(page);
  await page.keyboard.type('fra');
  const results = page.locator('.screen:visible .guide .grow');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText('France 24');
  await expect(results.first().locator('.where')).toHaveText('France');
  await expect(page.locator('.screen:visible .found .tile .name')).toHaveText(['France']);
  await expect(page.locator('.screen:visible .side')).toHaveText(['TV · 1', 'Radio in Israel']);
  await press(page, 'ArrowDown', 'ArrowDown', 'Enter');
  await watching(page, 'France 24');
});

test('search finds a channel by its name in another language', async ({ page }) => {
  await toSearch(page);
  await page.keyboard.type('כאן');
  const results = page.locator('.screen:visible .guide .grow');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText('Kan 11');
  await press(page, 'ArrowDown', 'Enter');
  await watching(page, 'Kan 11');
});

// Guides for two channels, which answer when the test says so. asked: how many were requested.
const guides = async (page) => {
  const t = Date.now(), at = (min) => new Date(t + min * 60000).toISOString(), g = { asked: 0 };
  const answered = new Promise((ok) => { g.answer = ok; });
  await page.route('https://web.freetv.tv/**', async (r) => {
    g.asked++;
    await answered;
    const kan = r.request().url().includes('=1&');
    await r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: kan
      ? [{ title: 'סרט', since: at(-30), till: at(30) }, { title: 'חדשות הערב', since: at(30), till: at(60) }]
      : [{ title: 'חדשות הבוקר', since: at(-10), till: at(10) }, { title: 'France', since: at(10), till: at(20) }] });
  });
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; App.Epg.ids['f24.fr'] = 2; });
  return g;
};
const rows = (page) => page.locator('.screen:visible .guide .grow');

test('search finds a show in the guides: its channel, with the title and when; the guides are asked for only then', async ({ page }) => {
  const g = await guides(page);
  await toSearch(page);
  expect(g.asked).toBe(0);
  await page.keyboard.type('חדש');
  await expect(page.locator('.screen:visible .empty')).toHaveText('Looking in the TV guides…');
  g.answer();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('France 24');
  await expect(rows(page).first().locator('.where')).toHaveText('חדשות הבוקר · Now');
  await expect(rows(page).last()).toContainText('Kan 11');
  await expect(rows(page).last().locator('.where')).toHaveText(/^חדשות הערב\s· \d\d:\d\d$/);
  await expect(page.locator('.screen:visible .side').first()).toHaveText('TV · 2');
  await page.keyboard.type('ות');
  await expect(rows(page)).toHaveCount(2);
  expect(g.asked).toBe(2);
  await press(page, 'ArrowDown', 'Enter');
  await watching(page, 'France 24');
});

test('search: a channel found by name keeps its place and is not repeated for its shows', async ({ page }) => {
  (await guides(page)).answer();
  await toSearch(page);
  await page.keyboard.type('fra');
  await page.waitForTimeout(700);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator('.where')).toHaveText('France');
});

test('search: guides that come while the focus is on the results wait, so nothing moves under it', async ({ page }) => {
  const g = await guides(page);
  await page.evaluate(() => { App.ctx.catalog.byId['i24.il'].an = ['חדשות']; });
  await toSearch(page);
  await page.keyboard.type('חדשות');
  await expect(rows(page)).toHaveCount(1);
  await press(page, 'ArrowDown');
  await expect(focused(page)).toContainText('i24 News');
  g.answer();
  await page.waitForTimeout(500);
  await expect(rows(page)).toHaveCount(1);
  await expect(focused(page)).toContainText('i24 News');
  await press(page, 'ArrowUp');
  await expect(rows(page)).toHaveCount(3);
});

test('search finds a country and opens it', async ({ page }) => {
  await toSearch(page);
  await page.keyboard.type('isr');
  await expect(page.locator('.screen:visible .found .tile')).toHaveCount(1);
  await press(page, 'ArrowDown');
  await expect(focused(page)).toContainText('Israel');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Israel');
});

test('search finds a category; Up from the results goes back to the row', async ({ page }) => {
  await toSearch(page);
  await page.keyboard.type('new');
  await expect(page.locator('.screen:visible .found .tile .name')).toHaveText([/News$/]);
  await expect(page.locator('.screen:visible .guide .grow')).toHaveCount(1);   // i24 News
  await press(page, 'ArrowDown', 'ArrowDown');
  await expect(focused(page)).toContainText('i24 News');
  await press(page, 'ArrowUp');
  await expect(focused(page)).toContainText('News');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('News');
});

test('Back on Home asks first, second Back exits', async ({ page }) => {
  await press(page, 'Escape');
  await expect(page.locator('#toast')).toHaveText('Press Back again to exit');
  expect(await page.evaluate(() => window.__closed)).toBe(false);
  await press(page, 'Escape');
  expect(await page.evaluate(() => window.__closed)).toBe(true);
});

test('Magic Remote pointer: hover focuses, click opens', async ({ page }) => {
  await page.evaluate(() => { App.ctx.store.togglePin('category', 'news'); App.ctx.goSection('home'); App.ctx.openCountries(); App.ctx.back(); });
  const cat = page.locator('.tile.round', { hasText: 'News' });
  await cat.hover();
  await expect(cat).toHaveClass(/focused/);
  await cat.click();
  await expect(screenTitle(page)).toHaveText('News');
});

test('logo plates show initials until the logo loads; one shared video', async ({ page }) => {
  await press(page, 'Enter');                              // Israel
  await expect(page.locator('.screen:visible .tile .plate .initials').first()).toBeVisible();
  await press(page, 'Enter');                               // watch Kan 11
  await expect(page.locator('video')).toHaveCount(1);
  await expect(page.locator('#video-layer #video')).toHaveCount(1);
  await press(page, 'Escape');
  await expect(page.locator('video')).toHaveCount(1);
});

test('Left from the first item opens the menu with labels', async ({ page }) => {
  await press(page, 'ArrowLeft');
  const menu = page.locator('#menu.open');
  await expect(menu).toBeVisible();
  await expect(menu.locator('.mi .label')).toHaveText(['Home', 'Search', 'Favorites', 'Countries', 'Categories', 'Radio', 'Settings']);
  await expect(menu.locator('.menu-name')).toHaveText('Live TV');
  await expect(menu.locator('.menu-ver')).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expect(menu.locator('.mi.focused')).toContainText('Home');
});

test('menu opens Countries', async ({ page }) => {
  await press(page, 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(screenTitle(page)).toHaveText('Countries');
  await expect(page.locator('#menu.open')).toHaveCount(0);
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
});

test('Right or Back closes the menu without moving', async ({ page }) => {
  const before = await focused(page).textContent();
  await press(page, 'ArrowLeft');
  await expect(page.locator('#menu.open')).toBeVisible();
  await press(page, 'ArrowRight');
  await expect(page.locator('#menu.open')).toHaveCount(0);
  await expect(focused(page)).toHaveText(before);
  await press(page, 'ArrowLeft', 'Escape');
  await expect(page.locator('#menu.open')).toHaveCount(0);
  await expect(screenTitle(page)).toHaveText(GREETING);
});

test('Recent tiles show where each channel is from', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // watch Kan 11
  await expect(page.locator('.player .state')).toHaveClass(/playing/);
  await press(page, 'Escape', 'Escape');                    // back to Home
  await expect(page.locator('.row').nth(0).locator('.where')).toHaveText(['Israel']);
});

test('rows never slide under the side menu', async ({ page }) => {
  for (const key of [null, 'ArrowUp', 'ArrowDown']) {
    if (key) await press(page, key);
    const box = await focused(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(180);
  }
  await expect(page.locator('#hints .hint').first()).toBeVisible();
  const hint = await page.locator('#hints .hint').first().boundingBox();
  const menu = await page.locator('.menu').boundingBox();
  expect(hint.x).toBeGreaterThan(menu.x + menu.width);
});

test('a long Home row stays inside its card, on both sides', async ({ page }) => {
  const outside = await page.locator('.row.browse').evaluate((row) => {
    const track = row.querySelector('.track'), card = row.getBoundingClientRect();
    for (let i = 0; i < 20; i++) track.appendChild(track.firstChild.cloneNode(true));
    track.style.transition = 'none';
    track.style.transform = 'translateX(-400px)';
    const art = track.lastChild.querySelector('.art').getBoundingClientRect(), hits = [];
    const y = art.top + art.height / 2;
    for (let x = 0; x < 1920; x += 5) {
      if ((x < card.left || x > card.right) && document.elementFromPoint(x, y).closest('.tile')) hits.push(x);
    }
    return hits;
  });
  expect(outside).toEqual([]);
});

const rowNames = (page) => page.locator('.screen:visible .grow .name');
// Guide rows are absolutely positioned (and re-added when refreshed): read them top to bottom.
const onScreen = (page, sel) => page.locator(sel).evaluateAll((els) =>
  els.map((e) => [e.getBoundingClientRect().top, e.textContent]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));

test("a category list shows each channel's country; a country list doesn't", async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('category', 'news'));
  await expect(screenTitle(page)).toHaveText('News');
  await expect.poll(() => onScreen(page, '.screen:visible .grow .where')).toEqual(['Israel', 'Israel', 'France', 'France']);
  await press(page, 'Escape', 'Enter');                     // Browse -> Israel
  await expect(screenTitle(page)).toHaveText('Israel');
  await expect(rowNames(page)).toHaveCount(3);
  await expect(page.locator('.screen:visible .grow .where')).toHaveCount(0);
});

test('preview starts only after focus rests (a quarter second)', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('category', 'news'));
  await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown');
  expect(await page.evaluate(() => window.__played)).toEqual([]);
  // While waiting, the same small card the tuning loader uses: no full-box logo that then shrinks.
  await expect(page.locator('.preview .pstate.idle .plate.mini')).toHaveCount(1);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__played)).toEqual(['https://s/f24-stall.m3u8']);
  await expect(page.locator('.preview-info .title > span').first()).toHaveText('Stall TV');
});

test('the preview in a list plays with sound', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => page.evaluate(() => window.__played.length), { timeout: 3000 }).toBe(1);
  expect(await page.evaluate(() => document.getElementById('video').muted)).toBe(false);
});

test('preview never adds to Recent', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => page.evaluate(() => window.__played.length), { timeout: 3000 }).toBe(1);
  await page.waitForTimeout(300);
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).toHaveText(['Israel', 'Browse']);
});

test('a dead preview marks the channel without reordering', async ({ page }) => {
  await press(page, 'Enter', 'ArrowDown', 'ArrowDown');     // Israel -> Gone TV
  await expect(page.locator('.preview .pstate.offair')).toContainText('Not responding right now', { timeout: 5000 });
  await expect(page.locator('.screen:visible .grow', { hasText: 'Gone TV' })).toContainText('May be off-air');
  expect(await onScreen(page, '.screen:visible .grow .name')).toEqual(['Kan 11', 'i24 News', 'Gone TV']);
});

test('empty Favorites shows a hint and Left still opens the menu', async ({ page }) => {
  await press(page, 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(screenTitle(page)).toHaveText('Favorites');
  await expect(page.locator('.screen:visible')).toContainText('No favorites yet');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Favorites');
  await press(page, 'ArrowLeft');
  await expect(page.locator('#menu.open')).toBeVisible();
});

test('OK while watching shows the channel bar along the bottom', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(page.locator('.player .state')).toHaveClass(/playing/);
  await press(page, 'Enter');
  const strip = page.locator('.player .strip');
  const settled = () => strip.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((x) => x.finished)));   // slides are over
  await expect(strip).toBeVisible();
  await expect(page.locator('#hints')).toBeEmpty();         // nothing over the bar
  await expect(strip.locator('.stile.focused .sname')).toHaveText('Kan 11');
  await expect(strip.locator('.stile.current .dot')).toBeVisible();                  // the playing channel
  await expect(strip.locator('.stile:not(.empty) .initials')).toHaveText(['Kan 11', 'i24 News', 'Gone TV']); // list order
  await expect(strip.locator('.stile .snum')).toHaveText(['11']);   // only channels that have a number
  await expect(strip.locator('.scards')).toBeHidden();      // no guide: nothing above the logos
  await settled();
  const box = await strip.boundingBox();
  expect(box.y + box.height).toBe(1080);
  expect(box.height).toBeLessThan(240);
  const mid = async () => { const b = await strip.locator('.stile.focused').boundingBox(); return b.x + b.width / 2; };
  expect(Math.abs(await mid() - 960)).toBeLessThan(3);      // the focus sits mid-screen
  await press(page, 'ArrowLeft');                           // the start of the list: stays, no wrap
  await expect(strip.locator('.stile.focused')).toContainText('Kan 11');
  await press(page, 'ArrowRight');                          // look at i24 without leaving Kan 11
  await expect(strip.locator('.stile.focused')).toContainText('i24 News');
  await settled();
  expect(Math.abs(await mid() - 960)).toBeLessThan(3);
  const foc = await strip.locator('.stile.focused').boundingBox(), cur = await strip.locator('.stile.current').boundingBox();
  expect(foc.x).toBeGreaterThan(cur.x);
  expect(await played(page)).toEqual(['https://s/kan-ok.m3u8']);
  await press(page, 'Enter');                               // switch to it
  await expect(strip).toBeHidden();
  await watching(page, 'i24 News');
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {   // every arrow opens it
    await press(page, key);
    await expect(strip).toBeVisible();
    await press(page, 'Escape');
    await expect(strip).toBeHidden();
  }
  await expect(page.locator('.screen.player')).toBeVisible();
  expect(await page.locator('#menu.open').count()).toBe(0);
});

test('the time stands on the top right of the channel bar, with and without a guide', async ({ page }) => {
  const t = Date.now(), at = (min) => new Date(t + min * 60000).toISOString();
  await page.route('https://web.freetv.tv/**', (r) => r.fulfill({ json: [{ title: 'On now', since: at(-10), till: at(10) }] }));
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; });
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await watching(page, 'Kan 11');
  const time = page.locator('.player .sclock'), bar = page.locator('.player .strip');
  await expect(time).toHaveCount(0);                        // only the picture
  const onTheBar = async () => {
    await bar.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((x) => x.finished)));   // slides are over
    const c = await time.boundingBox(), b = await bar.boundingBox();
    expect(c.x + c.width).toBe(1920);
    expect(Math.abs(c.y + c.height - b.y)).toBeLessThanOrEqual(1);   // joined to its top edge, clear of the programmes and logos
    return b.height;
  };
  await press(page, 'Enter');
  await expect(time).toHaveText(/^\d\d:\d\d$/);
  await expect(bar.locator('.scard.now')).toBeVisible();
  const tall = await onTheBar();
  await press(page, 'ArrowRight');                          // i24 News has no guide
  await expect(bar.locator('.scards')).toBeHidden();
  expect(await onTheBar()).toBeLessThan(tall);
  await press(page, 'Escape');
  await expect(time).toHaveCount(0);
});

test('the time on the channel bar follows the 12-hour setting, with a small PM', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 15, 21, 5));
  await page.evaluate(() => App.ctx.store.setSetting('h12', true));
  await press(page, 'Enter', 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'Enter');
  await expect(page.locator('.player .sclock')).toHaveText('9:05 PM');
  await expect(page.locator('.player .sclock small')).toHaveText('PM');
  expect((await page.locator('.player .sclock').boundingBox()).height).toBe(64);   // the PM doesn't make it taller
});

test('the channel bar shows the focused channel\'s programmes as picture cards', async ({ page }) => {
  const t = Date.now(), at = (min) => new Date(t + min * 60000).toISOString();
  await page.route('https://web.freetv.tv/**', (r) => r.fulfill({ json: [
    { title: 'Too early', since: at(-200), till: at(-130) },
    { title: 'Before 2', since: at(-130), till: at(-70) },
    { title: 'Before', since: at(-70), till: at(-10) },
    { title: 'חדשות הערב', since: at(-10), till: at(10), images: { '16x9': [{ templateUrl: '//pics.test/now.jpg?h={height:177}&w={width:315}' }] } },
    { title: 'Broken picture', since: at(10), till: at(60), images: { '16x9': [{ templateUrl: '//pics.test/broken.jpg' }] } },
  ] }));
  await page.route('https://pics.test/**', (r) => /now/.test(r.request().url())
    ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="202"/>' }) : r.abort());
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; });
  await press(page, 'Enter', 'Enter', 'Enter');             // Israel -> Kan 11 -> the bar
  const cards = page.locator('.player .scards');
  await expect(cards.locator('.scard:not(.empty) .show')).toHaveText(['Before 2', 'Before', 'חדשות הערב', 'Broken picture']);
  const now = cards.locator('.scard.now');
  await expect(now).toHaveClass(/has-pic/);
  await expect(now.locator('.stimes')).toHaveText(/^NOW\d\d:\d\d – \d\d:\d\d$/);
  await expect(now.locator('.prog i')).toHaveAttribute('style', /width: 50%/);
  const b = await now.boundingBox();
  expect(Math.abs(b.x + b.width / 2 - 960)).toBeLessThan(3);
  await expect(cards.locator('.scard').nth(3)).not.toHaveClass(/has-pic/);   // falls back to a title card
  await expect(cards.locator('.scard').nth(3).locator('img')).toHaveCount(0);
  await press(page, 'ArrowRight');                          // i24 has no guide
  await expect(cards).toBeHidden();
  await press(page, 'ArrowLeft');
  await expect(cards).toBeVisible();
});

const toCountries = (page) => press(page, 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');

test('Countries screen: mine first, then A–Z', async ({ page }) => {
  await toCountries(page);
  await expect(screenTitle(page)).toHaveText('Countries');
  await expect(page.locator('.screen:visible .mine .tile .name')).toHaveText(['Israel']);
  await expect(focused(page)).toContainText('Israel');
  await expect.poll(() => onScreen(page, '.screen:visible .cgrid .tile .name')).toEqual(['Brazil', 'France', 'Germany', 'Israel']);
});

test('CH+ and CH- jump by letter', async ({ page }) => {
  await toCountries(page);
  await press(page, 'ArrowDown');
  await expect(focused(page)).toContainText('Brazil');
  await expect(page.locator('.az .on')).toHaveText('B');
  await press(page, 'PageUp');
  await expect(focused(page)).toContainText('France');
  await press(page, 'PageUp');
  await expect(focused(page)).toContainText('Germany');
  await press(page, 'PageDown');
  await expect(focused(page)).toContainText('France');
  await expect(page.locator('.az .on')).toHaveText('F');
});

test('pin a country from the Countries screen', async ({ page }) => {
  await toCountries(page);
  await press(page, 'ArrowDown', 'ArrowRight', 'y');        // France
  await expect(page.locator('#toast')).toHaveText('Pinned France to Home');
  await expect(page.locator('.screen:visible .mine .tile .name')).toHaveText(['Israel', 'France']);
  await press(page, 'Escape');
  await expect(browse(page)).toHaveText(['Israel', 'France', 'All countries', 'All categories', 'Radio']);
});

test('Categories screen opens a category guide', async ({ page }) => {
  await press(page, 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(screenTitle(page)).toHaveText('Categories');
  await press(page, 'Enter');                              // starts on the TV's country (he-IL)
  await expect(screenTitle(page)).toHaveText('News · Israel');
});

test('Categories: the country picker narrows categories and their channels', async ({ page }) => {
  await press(page, 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  const picker = page.locator('.screen:visible .picker');
  const subs = page.locator('.screen:visible .tile.category .sub');
  await expect(picker).toContainText('Israel');
  await expect(subs).toHaveText(['2 channels']);           // News only
  await press(page, 'ArrowUp');
  await expect(picker).toHaveClass(/focused/);
  await press(page, 'ArrowLeft');                          // every country
  await expect(picker).toContainText('All countries');
  await expect(subs).toHaveText(['1 channel', '4 channels']);
  await press(page, 'ArrowRight', 'ArrowRight');           // Israel, then France (Brazil and Germany have no categories)
  await expect(picker).toContainText('France');
  await expect(subs).toHaveText(['1 channel', '2 channels']);
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter');   // News in France
  await expect(screenTitle(page)).toHaveText('News · France');
  await expect(page.locator('.screen:visible .grow .name')).toHaveText(['France 24', 'Stall TV']);
});

const videoSrc = (page) => page.evaluate(() => document.getElementById('video').getAttribute('src'));

test('a category list can be narrowed to a country', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('category', 'news'));
  await expect.poll(() => videoSrc(page), { timeout: 3000 }).toBeTruthy();   // previewing
  await press(page, 'ArrowUp');
  await expect(page.locator('.button.focused')).toContainText('Countries');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('News by country');
  await expect.poll(() => videoSrc(page)).toBeFalsy();     // no sound from the list underneath
  await expect(page.locator('.screen:visible .cgrid .tile .name')).toHaveText(['France', 'Israel']);
  await expect(page.locator('.screen:visible .cgrid .tile .sub')).toHaveText(['2 channels', '2 channels']);
  await press(page, 'ArrowDown', 'Enter');                 // Yours (Israel) -> France
  await expect(screenTitle(page)).toHaveText('News · France');
  await expect(page.locator('.screen:visible .header .button')).toHaveCount(1);   // Pin only: Back changes country
  await press(page, 'Escape', 'Escape');
  await expect(screenTitle(page)).toHaveText('News');
});

test('a country list can be narrowed to a category', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'FR'));
  await press(page, 'ArrowUp');
  await expect(page.locator('.button.focused')).toContainText('Categories');
  await press(page, 'ArrowRight', 'ArrowLeft', 'Enter');
  await expect(screenTitle(page)).toHaveText('Categories');
  await expect(page.locator('.screen:visible .picker')).toContainText('France');
  await press(page, 'ArrowRight', 'Enter');
  await expect(screenTitle(page)).toHaveText('News · France');
  await press(page, 'Escape', 'Escape');
  await expect(screenTitle(page)).toHaveText('France');
});

test('a channel going off-air while a header button is focused does not light its row up', async ({ page }) => {
  await press(page, 'Enter', 'ArrowDown', 'ArrowDown');    // Israel -> Gone TV
  await page.locator('.screen:visible .header .button').first().hover();
  await expect(page.locator('.screen:visible .grow .badge.off')).toBeVisible();
  await expect(focused(page)).toHaveText(['Categories']);
});

test('a country without categories has no Categories button', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'BR'));
  await expect(screenTitle(page)).toHaveText('Brazil');
  await expect(page.locator('.screen:visible .header .button')).toHaveText(['Pin to Home']);
});

const hintBar = (page) => page.locator('#hints');

test('▶ from any row of a country opens its categories; from a narrowed list it goes back to them', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'FR'));
  await press(page, 'ArrowDown');                          // second row
  await expect(hintBar(page)).toContainText('Categories');
  await expect.poll(() => videoSrc(page), { timeout: 3000 }).toBeTruthy();   // previewing
  await press(page, 'ArrowRight');
  await expect(screenTitle(page)).toHaveText('Categories');
  await expect(page.locator('.screen:visible .picker')).toContainText('France');
  await expect.poll(() => videoSrc(page)).toBeFalsy();
  await press(page, 'ArrowRight', 'Enter');
  await expect(screenTitle(page)).toHaveText('News · France');
  await expect(hintBar(page)).toContainText('Categories');
  await press(page, 'ArrowDown', 'ArrowRight');
  await expect(screenTitle(page)).toHaveText('Categories');
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText('France');
});

test('▶ from any row of a category opens its countries; from a narrowed list it goes back to them', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('category', 'news'));
  await press(page, 'ArrowDown');                          // second row
  await expect(hintBar(page)).toContainText('Countries');
  await press(page, 'ArrowRight');
  await expect(screenTitle(page)).toHaveText('News by country');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('News · Israel');
  await expect(hintBar(page)).toContainText('Countries');
  await press(page, 'ArrowRight');
  await expect(screenTitle(page)).toHaveText('News by country');
});

test('▶ does nothing in a list with nothing to narrow', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'BR'));
  await expect(hintBar(page)).not.toContainText(/Categories|Countries/);
  await press(page, 'ArrowRight');
  await expect(screenTitle(page)).toHaveText('Brazil');
});

// Many countries and categories, one with a long name.
const crowd = (page, pins) => page.evaluate((pins) => {
  const d = App.ctx.catalog.data;
  for (let i = 0; i < 60; i++) {
    const code = 'X' + i;
    d.countries.push({ code, name: i === 1 ? 'Bosnia and Herzegovina' : 'Aland ' + i, flag: '', count: 1 });
    d.categories.push({ id: 'c' + i, name: 'Category ' + i, count: 1 });
  }
  App.ctx.catalog = new App.Catalog(d, App.ctx.store);
  for (let i = 0; i < pins; i++) App.ctx.store.togglePin('country', 'X' + i);
}, pins);
// Tiles of the grid that are partly, but not wholly, inside what it shows (its clip and the hint bar).
const cutTiles = (page) => page.evaluate(() => {
  const grid = [...document.querySelectorAll('.vgrid')].find((g) => g.offsetParent);
  const box = grid.getBoundingClientRect(), clip = parseFloat((/inset\(\S+ \S+ (\S+?)px/.exec(getComputedStyle(grid).clipPath) || [0, 0])[1]);
  const end = Math.min(box.bottom - clip, document.getElementById('hints').getBoundingClientRect().top);
  return [...grid.querySelectorAll('.tile:not(.focused)')].filter((t) => {
    const r = t.getBoundingClientRect();
    return (r.top < end - 0.5 && r.bottom > end + 0.5) || (r.top < box.top - 0.5 && r.bottom > box.top + 0.5);
  }).length;
});

for (const [name, open] of [
  ['Countries', () => App.ctx.openCountries()],
  ['Countries with none of yours', () => { App.ctx.localCountry = ''; App.ctx.openCountries(); }],
  ['Categories', () => { App.ctx.localCountry = ''; App.ctx.openCategories(); }]]) {
  test(`${name}: every row shows whole, at the top and after scrolling`, async ({ page }) => {
    await crowd(page, 0);
    await page.evaluate(open);
    await expect.poll(() => cutTiles(page)).toBe(0);
    await press(page, ...Array(8).fill('ArrowDown'));
    await expect.poll(() => cutTiles(page)).toBe(0);
  });
}

test('Countries: a long name shows in full', async ({ page }) => {
  await crowd(page, 0);
  await page.evaluate(() => App.ctx.openCountries());
  const name = page.locator('.screen:visible .cgrid .name', { hasText: 'Bosnia' });
  await press(page, 'ArrowDown', ...Array(20).fill('ArrowDown'));
  await expect(name).toBeVisible();
  expect(await name.evaluate((n) => n.scrollWidth <= n.clientWidth && n.scrollHeight <= n.clientHeight + 1)).toBe(true);
  expect(await name.evaluate((n) => { const s = n.nextSibling.getBoundingClientRect(), t = n.parentNode.getBoundingClientRect(); return s.bottom <= t.bottom; })).toBe(true);
});

test('Countries: a very long name ends cleanly after two lines, and the pin never covers a name', async ({ page }) => {
  await crowd(page, 2);
  await page.evaluate(() => {
    App.ctx.catalog.countryByCode.X0.name = 'Democratic Republic of the Congo';
    App.ctx.openCountries();
  });
  const tile = page.locator('.mine .tile', { hasText: 'Democratic' });
  const box = (sel) => tile.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height, line: parseFloat(getComputedStyle(e).lineHeight) }; });
  const name = await box('.name'), badge = await box('.badge');
  expect(Math.round(name.height / name.line * 10) / 10).toBe(2);
  expect(badge.top).toBeGreaterThanOrEqual(name.bottom - 1);
});

test('Countries: pinning more than fit slides the row to the focused one', async ({ page }) => {
  await crowd(page, 7);                                    // Israel and seven pinned
  await page.evaluate(() => App.ctx.openCountries());
  await press(page, ...Array(7).fill('ArrowRight'));
  await expect.poll(() => focused(page).evaluate((t) => {
    const r = t.getBoundingClientRect(), m = t.closest('.mine').getBoundingClientRect();
    return r.left >= m.left && r.right <= m.right;
  })).toBe(true);
  await press(page, ...Array(7).fill('ArrowLeft'));
  await expect(focused(page)).toContainText('Israel');
  await expect.poll(() => focused(page).evaluate((t) => t.getBoundingClientRect().left > 190)).toBe(true);
});

test('a category keeps one calm colour, whatever its place in the grid', async ({ page }) => {
  await page.evaluate(() => { App.ctx.localCountry = ''; App.ctx.openCategories(); });
  const tiles = page.locator('.screen:visible .tile.category');
  expect(await tiles.nth(1).evaluate((t) => getComputedStyle(t).backgroundImage)).toBe('none');
});

test('search shows the preview only while the results are focused', async ({ page }) => {
  await toSearch(page);
  await page.keyboard.type('fra');
  await expect(page.locator('.screen:visible .found .tile')).toHaveCount(1);
  await expect(page.locator('.screen.search .preview')).toBeHidden();
  await press(page, 'ArrowDown');
  await expect(page.locator('.screen.search .preview')).toBeHidden();
  await press(page, 'ArrowDown');
  await expect(page.locator('.screen.search .preview')).toBeVisible();
});

test('nothing covers the picture when a channel starts; a click or OK opens the channel bar', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(playerState(page)).toHaveClass(/playing/);
  await expect(page.locator('.player > *')).toHaveCount(1);  // the (empty) state layer only
  await expect(playerState(page)).toBeEmpty();
  await page.mouse.click(900, 300);
  await expect(page.locator('.player .strip')).toBeVisible();
  await press(page, 'Enter');                               // OK on the channel playing: just hides the bar
  await expect(page.locator('.player > *')).toHaveCount(1);
});

test('the channel bar opens in a list of one channel too', async ({ page }) => {
  await page.evaluate(() => App.ctx.openList('country', 'BR'));
  await press(page, 'Enter');
  await watching(page, 'Brasil TV');
  await press(page, 'Enter');
  await expect(page.locator('.player .stile.focused .sname')).toHaveText('Brasil TV');
});

test('Blue flips back to the last channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await watching(page, 'Kan 11');
  await press(page, 'PageUp');                              // i24 News
  await watching(page, 'i24 News');
  await press(page, 'b');
  await watching(page, 'Kan 11');
  await press(page, 'b');
  await watching(page, 'i24 News');
});

test('the list preview shows what is on now', async ({ page }) => {
  const t = Date.now();
  await page.route('https://web.freetv.tv/**', (r) => r.fulfill({ json: [
    { title: 'חדשות הערב', since: new Date(t - 600000).toISOString(), till: new Date(t + 600000).toISOString() },
    { title: 'Next Show', since: new Date(t + 600000).toISOString(), till: new Date(t + 3600000).toISOString() },
    { title: 'Later Show', since: new Date(t + 3600000).toISOString(), till: new Date(t + 7200000).toISOString() },
    { title: 'Too Late Show', since: new Date(t + 7200000).toISOString(), till: new Date(t + 9000000).toISOString() },
  ] }));
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; });
  await press(page, 'Enter');                               // Israel list, Kan 11 focused
  await expect(page.locator('.preview-info .title > span:not(.flag-name)')).toHaveText('Kan 11');
  await expect(page.locator('.preview-info .sub')).not.toContainText(' of ');   // the row number says it
  const show = page.locator('.preview-info .onnow .show').first();
  await expect(show).toHaveText('חדשות הערב');
  await expect(show).toHaveAttribute('dir', 'auto');         // Hebrew and Arabic titles read right to left
  await expect(page.locator('.preview-info .onnow .times')).toHaveText(/^\d\d:\d\d – \d\d:\d\d$/);
  await expect(page.locator('.preview-info .onnow .prog i')).toHaveCount(1);
  await expect(page.locator('.preview-info .onnow .next .show')).toHaveText(['Next Show', 'Later Show']);
  const guide = await edges(page, '.preview-info .onnow'), card = await edges(page, '.preview-info');
  expect(guide.bottom).toBeLessThan(card.bottom);           // the programmes fit in the card
});

const edges = (page, sel) => page.locator(sel).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
});
// The card behind the rows is drawn by .guide::before: its box, from its own style.
const listCard = (page) => page.locator('.screen:visible .guide').evaluate((g) => {
  const s = getComputedStyle(g, '::before'), n = (k) => parseFloat(s[k]);
  return { left: n('left'), right: n('left') + n('width'), top: n('top'), bottom: n('top') + n('height') };
});

test('the list and the picture are two cards on the same lines, under the title and the clock', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => videoSrc(page), { timeout: 3000 }).toBeTruthy();
  const list = await listCard(page), picture = await edges(page, '.screen:visible .preview'), info = await edges(page, '.preview-info');
  expect(await edges(page, '#video')).toEqual(picture);     // the video is behind the page: it must sit in its card
  expect(Math.abs((picture.right - picture.left) / (picture.bottom - picture.top) - 16 / 9)).toBeLessThan(0.01);
  expect(list.top).toBe(picture.top);
  expect(list.bottom).toBe(info.bottom);
  expect([info.left, info.right, info.top]).toEqual([picture.left, picture.right, picture.bottom]);
  expect((await edges(page, '.screen:visible h1')).left).toBe(list.left);
  expect((await edges(page, '#hints .hint')).left).toBe(list.left);
  expect((await edges(page, '#clock')).right).toBe(picture.right);
});

test('the focused row stays in line with the others, and a long name stays on one line', async ({ page }) => {
  await page.evaluate(() => { App.ctx.catalog.listFor('country', 'IL')[1].n = 'A Channel With A Remarkably Long Name Indeed'; });
  await press(page, 'Enter');
  await expect(page.locator('.screen:visible .grow')).toHaveCount(3);
  await page.waitForTimeout(250);                           // any focus movement is over
  const lefts = (part) => page.locator('.screen:visible .grow ' + part).evaluateAll((els) => new Set(els.map((e) => e.getBoundingClientRect().left)).size);
  expect(await lefts('.num')).toBe(1);
  expect(await lefts('.plate')).toBe(1);
  const heights = await page.locator('.screen:visible .grow .name').evaluateAll((els) => els.map((e) => e.offsetHeight));
  expect(new Set(heights).size).toBe(1);
});

test('without a guide, or when it fails to load, the card shows the channel alone', async ({ page }) => {
  await page.route('https://web.freetv.tv/**', (r) => r.fulfill({ status: 500, body: '' }));
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; });
  await press(page, 'Enter');                               // Kan 11: its guide fails
  await expect(page.locator('.preview-info')).not.toHaveClass(/has-guide/);
  await expect(page.locator('.preview-info .title > span:not(.flag-name)')).toHaveText('Kan 11');
  await press(page, 'ArrowDown');                           // i24 News: no guide at all
  await expect(page.locator('.preview-info .title > span:not(.flag-name)')).toHaveText('i24 News');
  await expect(page.locator('.preview-info')).not.toHaveClass(/has-guide/);
  await expect(page.locator('.preview-info .onnow')).toHaveCount(0);
});

test('Search: matches and results are cards in the list column, ending with the picture card', async ({ page }) => {
  await page.evaluate(() => App.ctx.goSection('search'));
  await page.locator('.search-input').fill('fr');           // France, and France 24
  await expect(page.locator('.screen:visible .found .tile')).not.toHaveCount(0);
  await press(page, 'ArrowDown', 'ArrowDown');
  await expect(page.locator('.screen.search .preview')).toBeVisible();
  const found = await edges(page, '.search .found'), list = await listCard(page), picture = await edges(page, '.search .preview');
  expect([found.top, found.left, found.right]).toEqual([picture.top, list.left, list.right]);
  expect(list.top).toBeGreaterThan(found.bottom);
  expect(list.bottom).toBe((await edges(page, '.search .preview-info')).bottom);
  const rows = await page.locator('.screen:visible .grow').first().boundingBox();
  expect(rows.y).toBeGreaterThan(list.top);
});

test('typing a cable number jumps to that channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter', 'PageUp');            // Kan 11 -> i24 News
  await watching(page, 'i24 News');
  await press(page, '1', '1');
  await watching(page, 'Kan 11');
});

test('typing the number of a hidden channel says which setting hides it', async ({ page }) => {
  await page.evaluate(() => App.ctx.store.markFailed('kan.il'));
  await choose(page, HIDE, 'Hidden');
  await press(page, 'Enter', 'Enter');
  await watching(page, 'i24 News');
  await press(page, '1', '1');
  await expect(page.locator('#toast')).toHaveText("Channel 11 failed recently. Settings > Channels that didn't play shows it.");
  await press(page, '9', '9');
  await expect(page.locator('#toast')).toHaveText('No channel 99 in this list');
});

test('CH+/CH- in full screen: the strip stays up with a loader on the channel, no full-screen loader', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'PageDown');                            // wraps to Gone TV, which hangs
  const strip = page.locator('.player .strip');
  await expect(strip).toBeVisible();
  await expect(strip.locator('.stile.current')).toContainText('Gone TV');
  await expect(strip.locator('.stile.current .spinner')).toBeVisible();
  await expect(page.locator('.player .state .center')).toHaveCount(0);
  await expect(strip.locator('.stile.focused .sname')).toHaveText('Gone TV');
  await press(page, 'PageUp');                              // CH+ keeps switching while the list is up
  await expect(strip.locator('.stile.current')).toContainText('Kan 11');
});

test('Down while watching opens the channel bar without leaving the channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'ArrowDown');
  const strip = page.locator('.player .strip');
  await expect(strip).toBeVisible();
  await expect(strip.locator('.stile.focused .sname')).toHaveText('Kan 11');
  await press(page, 'ArrowRight', 'ArrowRight', 'ArrowLeft'); // browsing, still on Kan 11
  await expect(strip.locator('.stile.focused .sname')).toHaveText('i24 News');
  expect(await played(page)).toEqual(['https://s/kan-ok.m3u8']);
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'Enter');
  await watching(page, 'i24 News');
});

test('Recent is the first row on Home without favorites, in wide logo cards', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                     // Israel -> Kan 11
  await watching(page, 'Kan 11');
  await press(page, 'Escape', 'Escape', 'Escape');
  await expect(page.locator('.row h2').first()).toHaveText('Recent');
  await expect(page.locator('.row').first()).toContainText('Kan 11');
  await expect(page.locator('.row').first().locator('.tile.card')).toHaveCount(1);
  await expect(page.locator('.row').first().locator('.initials')).toHaveText('Kan 11');   // no logo: the name, not "K1"
  await press(page, 'Enter', 'ArrowDown', 'Enter');  // Israel -> i24 too
  await watching(page, 'i24 News');
  await press(page, 'Escape', 'Escape', 'Escape');
  await press(page, 'ArrowUp', 'ArrowRight');              // two cards fit: the row must not slide
  await expect(page.locator('.row').first().locator('.track')).toHaveAttribute('style', /translateX\(0px\)/);
});

async function openSettings(page) {
  await press(page, 'ArrowLeft');
  for (let i = 0; i < 6; i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Settings');
}
const settingValue = (page) => page.locator('.screen:visible .setting.focused .sval');
// Down to the line with this name.
async function toSetting(page, name) {
  const at = page.locator('.screen:visible .setting.focused .sname');
  for (let i = 0; i < 40 && await at.textContent() !== name; i++) await press(page, 'ArrowDown');
  await expect(at).toHaveText(name);
}
// From Home: change a setting until it shows this value, then back to Home.
async function choose(page, name, value) {
  await openSettings(page);
  await toSetting(page, name);
  for (let i = 0; i < 4 && await settingValue(page).textContent() !== value; i++) await press(page, 'Enter');
  await expect(settingValue(page)).toHaveText(value);
  await press(page, 'Escape');
}

test('Settings: grouped, and the focused line is always in view', async ({ page }) => {
  await openSettings(page);
  await expect(page.locator('.settings-list h2')).toHaveText(['Watching', 'Start', 'Home', 'Lists', 'History', 'Display', 'About']);
  const inView = (sel) => page.locator('.settings-list').evaluate((box, s) => {
    const b = box.getBoundingClientRect(), r = box.querySelector(s).getBoundingClientRect();
    return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
  }, sel);
  const lines = await page.locator('.setting').count();
  for (let i = 1; i < lines; i++) await press(page, 'ArrowDown');
  await expect(page.locator('.setting').last()).toHaveClass(/focused/);
  await expect.poll(() => inView('.setting.focused')).toBe(true);
  for (let i = 1; i < lines; i++) await press(page, 'ArrowUp');
  await expect(page.locator('.setting').first()).toHaveClass(/focused/);
  await expect.poll(() => inView('h2')).toBe(true);
});

test('Settings: every line but the clock and About says what it does, in one line', async ({ page }) => {
  await openSettings(page);
  const lines = await page.locator('.setting').evaluateAll((all) => all.map((el) => {
    const help = el.querySelector('.shelp');
    return { name: el.querySelector('.sname').textContent, help: !!help && !!help.textContent,
      fits: !help || (help.getClientRects().length === 1 && help.offsetHeight < 40 && el.scrollWidth <= el.clientWidth) };
  }));
  expect(lines.filter((l) => !l.help).map((l) => l.name)).toEqual(['Clock', 'Version', 'Channel list', 'Legal and privacy']);
  expect(lines.filter((l) => !l.fits)).toEqual([]);
});

test('Settings: scrolling never cuts a line at the top of the list', async ({ page }) => {
  await openSettings(page);
  await page.addStyleTag({ content: '.settings-inner { transition: none !important; }' });
  const cut = () => page.locator('.settings-list').evaluate((box) => {
    const top = box.getBoundingClientRect().top;
    return [...box.querySelectorAll('h2, .setting')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top < top - 1 && r.bottom > top + 1;
    }).map((el) => el.textContent);
  });
  const lines = await page.locator('.setting').count();
  for (const key of ['ArrowDown', 'ArrowUp']) {
    for (let i = 1; i < lines; i++) {
      await press(page, key);
      expect(await cut()).toEqual([]);
    }
  }
});

test('Settings: the bottom of the list never cuts through a text', async ({ page }) => {
  await openSettings(page);
  await page.addStyleTag({ content: '.settings-inner { transition: none !important; }' });
  const cut = () => page.locator('.settings-list').evaluate((box) => {
    const bottom = box.getBoundingClientRect().bottom, text = document.createRange();
    return [...box.querySelectorAll('h2, .sname, .shelp')].filter((el) => {
      text.selectNodeContents(el);
      const r = text.getBoundingClientRect();
      return getComputedStyle(el).visibility === 'visible' && r.top < bottom && r.bottom > bottom;
    }).map((el) => el.textContent);
  });
  const lines = await page.locator('.setting').count();
  for (const key of ['ArrowDown', 'ArrowUp']) {
    for (let i = 1; i < lines; i++) {
      await press(page, key);
      expect(await cut()).toEqual([]);
      await expect(page.locator('.setting.focused')).toBeVisible();
    }
  }
});

test('Settings, About: the version, the channel list\'s date, and the legal page', async ({ page }) => {
  await openSettings(page);
  await toSetting(page, 'Version');
  await expect(settingValue(page)).toHaveText(appVersion());
  await toSetting(page, 'Channel list');
  await expect(settingValue(page)).toHaveText('Updated 1 January 2026');
  await toSetting(page, 'Legal and privacy');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Legal and privacy');
  await expect(page.locator('.screen:visible h2')).toHaveText(['Channels', 'Names and logos', 'Privacy', 'License']);
  const end = await page.locator('.screen:visible p').last().evaluate((p) => p.getBoundingClientRect().bottom);
  expect(end).toBeLessThan(1016);                          // all of it above the button hints: it doesn't scroll
  await press(page, 'Escape');
  await expect(focused(page)).toContainText('Legal and privacy');
});

test('Settings: 12-hour clock changes the clock on Home', async ({ page }) => {
  await openSettings(page);
  await expect(page.locator('.screen:visible .setting .sname')).toHaveText(
    ['Preview in channel lists', 'Show the channel name for', 'CH+ button goes to', 'When the app opens, show', 'Favorites row', 'Recent row', 'Browse row', 'Background light', 'Reset home rows', 'Your country', "Channels that didn't play", 'Update the channel list', 'Try failed channels again',
      'Remember what I watch', 'Clear history', 'Clear favorites', 'Theme', 'Clock', 'Animations', 'Button hints', 'Version', 'Channel list', 'Legal and privacy']);
  await toSetting(page, 'Clock');
  await press(page, 'Enter');
  await expect(page.locator('.screen:visible .setting.focused .sval')).toHaveText('12-hour');
  await expect(page.locator('#clock')).toHaveText(/^\d{1,2}:\d{2} (AM|PM)$/, { timeout: 1000 });   // at once, on Settings too
  await press(page, 'Escape');
  await expect(page.locator('#clock')).toHaveText(/^\d{1,2}:\d{2} (AM|PM)$/);
});

test('the clock is on every screen, level with the title, and gone in full screen', async ({ page }) => {
  const clock = page.locator('#clock');
  const middle = async (l) => { const b = await l.boundingBox(); return b.y + b.height / 2; };
  await expect(clock).toHaveText(/^\d\d:\d\d$/);
  const hi = page.locator('.hero-hi'), card = await page.locator('.home .row').first().boundingBox(), hiBox = await hi.boundingBox();
  expect(Math.abs(await middle(clock) - await middle(hi))).toBeLessThan(2);
  const box = await clock.boundingBox();
  expect(Math.abs(box.x + box.width - (card.x + card.width))).toBeLessThan(2);   // ends where the cards end
  expect((await page.locator('.home .rows').boundingBox()).y - (hiBox.y + hiBox.height)).toBeGreaterThan(30);   // the date keeps off the cards
  for (const s of ['search', 'favorites', 'countries', 'categories', 'settings']) {
    await page.evaluate((name) => window.App.ctx.goSection(name), s);
    await expect(clock).toBeVisible();
    expect(Math.abs(await middle(clock) - await middle(screenTitle(page)))).toBeLessThan(2);
  }
  await page.evaluate(() => window.App.ctx.goSection('home'));
  await press(page, 'Enter', 'Enter');
  await watching(page, 'Kan 11');
  await expect(clock).toBeHidden();
});

test('Settings: start on the last channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'Escape', 'Escape', 'Escape');
  await choose(page, 'When the app opens, show', 'Last channel');
  await page.reload();
  await watching(page, 'Kan 11');
  await press(page, 'Escape', 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
});

test('Settings: open on Favorites, or on Home when there are none', async ({ page }) => {
  await choose(page, 'When the app opens, show', 'Favorites');
  await page.reload();
  await expect(screenTitle(page)).toHaveText(GREETING);
  await page.evaluate(() => App.ctx.store.toggleFav('kan.il'));
  await page.reload();
  await expect(screenTitle(page)).toHaveText('Favorites');
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
});

const muted = (page) => page.evaluate(() => document.getElementById('video').muted);

test('Silent preview: the list is muted, full screen is not', async ({ page }) => {
  await choose(page, 'Preview in channel lists', 'Silent');
  await press(page, 'Enter');                              // Israel: Kan 11 previews
  await expect.poll(() => played(page)).toEqual(['https://s/kan-ok.m3u8']);
  expect(await muted(page)).toBe(true);
  await press(page, 'Enter');
  await watching(page, 'Kan 11');
  expect(await muted(page)).toBe(false);
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText('Israel');
  expect(await muted(page)).toBe(true);
});

test('Preview off: nothing plays until OK, and Back stops the sound', async ({ page }) => {
  await choose(page, 'Preview in channel lists', 'Off');
  await press(page, 'Enter');
  await page.waitForTimeout(600);
  expect(await played(page)).toEqual([]);
  await press(page, 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText('Israel');
  await expect.poll(() => page.evaluate(() => App.ctx.tuner.state.type)).toBe('idle');
  await expect(page.locator('.screen:visible .pstate.idle')).toBeVisible();
});

test('CH+ can go to the previous channel; in a list it still pages down', async ({ page }) => {
  await choose(page, 'CH+ button goes to', 'Previous channel');
  await press(page, 'Enter', 'PageUp');                    // the last of Israel's three
  await expect(focused(page)).toContainText('Gone TV');
  await press(page, 'ArrowUp', 'Enter');
  await watching(page, 'i24 News');
  await press(page, 'PageUp');
  await watching(page, 'Kan 11');
  await page.waitForTimeout(400);                          // a second press sooner would only skip along
  await press(page, 'PageDown');
  await watching(page, 'i24 News');
});

test('The channel bar closes after the chosen time', async ({ page }) => {
  await choose(page, 'Show the channel name for', '3 seconds');
  await press(page, 'Enter', 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'Enter');
  await page.waitForTimeout(2000);
  await expect(page.locator('.player .strip')).toHaveCount(1);
  await expect(page.locator('.player .strip')).toHaveCount(0, { timeout: 2000 });
});

const HIDE = "Channels that didn't play";

test('A favorite that failed still opens itself when such channels are hidden', async ({ page }) => {
  await page.evaluate(() => { App.ctx.store.toggleFav('i24.il'); App.ctx.store.markFailed('i24.il'); });
  await choose(page, HIDE, 'Hidden');
  await press(page, 'ArrowUp');                            // Favorites
  await expect(focused(page)).toContainText('i24 News');
  await press(page, 'Enter');
  await watching(page, 'i24 News');
});

test('A list with every channel hidden says why', async ({ page }) => {
  await page.evaluate(() => ['erste.de', 'geo.de'].forEach((id) => App.ctx.store.markFailed(id)));
  await choose(page, HIDE, 'Hidden');
  await page.evaluate(() => App.ctx.openList('country', 'DE'));
  await expect(page.locator('.screen:visible .empty'))
    .toHaveText("Every channel here failed recently. Settings > Channels that didn't play shows them.");
});

test('History off: Recent goes away and the app opens on Home', async ({ page }) => {
  await press(page, 'Enter', 'Enter');
  await watching(page, 'Kan 11');
  await press(page, 'Escape', 'Escape', 'Escape');
  await expect(page.locator('.home .row h2').first()).toHaveText('Recent');
  await choose(page, 'When the app opens, show', 'Last channel');
  await choose(page, 'Remember what I watch', 'Off');
  await expect(page.locator('.home .row h2')).toHaveText(['Israel', 'Browse']);
  await page.reload();
  await expect(screenTitle(page)).toHaveText(GREETING);
});

test('Settings: with history off, Recent says so and OK leaves it alone', async ({ page }) => {
  await choose(page, 'Remember what I watch', 'Off');
  await openSettings(page);
  await toSetting(page, 'Recent row');
  await expect(settingValue(page)).toHaveText('History is off');
  await press(page, 'Enter');
  await expect(page.locator('#toast')).toHaveText('Turn on "Remember what I watch" to see this row');
  expect(await page.evaluate(() => App.ctx.store.isHidden('recent'))).toBe(false);
});

test('Clear history asks for a second OK', async ({ page }) => {
  await page.evaluate(() => App.ctx.store.addRecent('kan.il'));
  await openSettings(page);
  await toSetting(page, 'Clear history');
  await press(page, 'Enter');
  await expect(settingValue(page)).toHaveText('Press OK again to clear');
  await press(page, 'Enter');
  await expect(page.locator('#toast')).toHaveText('History cleared');
  await press(page, 'Escape');
  await expect(page.locator('.home .row h2')).toHaveText(['Israel', 'Browse']);
});

test('Settings: clearing favorites asks for a second OK', async ({ page }) => {
  await press(page, 'Enter', 'y', 'Escape');
  await openSettings(page);
  await toSetting(page, 'Clear favorites');
  await press(page, 'Enter');
  await expect(settingValue(page)).toHaveText('Press OK again to clear');
  await press(page, 'Enter');
  await expect(page.locator('#toast')).toHaveText('Favorites cleared');
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).not.toContainText(['Favorites']);
});

test('Blue edits Home rows: Up moves a row, and the order survives a restart', async ({ page }) => {
  await page.evaluate(() => { App.ctx.store.addRecent('kan.il'); App.ctx.openCountries(); App.ctx.back(); });
  await expect(page.locator('#hints')).toContainText('Edit rows');
  await press(page, 'b');                                  // edit Browse
  await expect(page.locator('#hints')).toContainText('Move row');
  await press(page, 'ArrowUp', 'Enter');
  await expect(page.locator('.row h2')).toHaveText(['Browse', 'Recent']);
  await expect(focused(page)).toContainText('Israel');
  await page.evaluate(() => App.ctx.store.flush());
  await page.reload();
  await expect(page.locator('.row h2')).toHaveText(['Browse', 'Recent']);
});

test('the edit outline goes away even when the pointer moved to another row', async ({ page }) => {
  await press(page, 'b');                                  // edit Browse
  await expect(page.locator('.home .row.editing')).toHaveCount(1);
  await page.locator('.home .row').first().locator('.track > *').first().hover();
  await expect(page.locator('.home .row.editing .focused')).toHaveCount(0);
  await press(page, 'Enter');
  await expect(page.locator('.home .row.editing')).toHaveCount(0);
});

test('Yellow hides a Home row while editing; Settings brings it back', async ({ page }) => {
  await press(page, 'b', 'y');                             // hide Browse
  await expect(page.locator('#toast')).toContainText('Settings > Home shows it again');
  await expect(page.locator('.row h2')).toHaveText(['Israel']);
  await openSettings(page);
  await toSetting(page, 'Reset home rows');
  await press(page, 'Enter');
  await expect(page.locator('#toast')).toHaveText('Home rows reset');
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).toHaveText(['Israel', 'Browse']);
});

test('Settings: hide and show a Home row', async ({ page }) => {
  await choose(page, 'Browse row', 'Hidden');
  await expect(page.locator('.row h2')).toHaveText(['Israel']);
  await choose(page, 'Browse row', 'Shown');
  await expect(page.locator('.row h2')).toHaveText(['Israel', 'Browse']);
});

test('Settings: plain background light lasts', async ({ page }) => {
  await choose(page, 'Background light', 'Plain');
  await expect(page.locator('body')).toHaveClass(/sky-plain/);
  await page.reload();
  await expect(page.locator('body')).toHaveClass(/sky-plain/);
  expect(await page.locator('.screen.home').evaluate((el) => getComputedStyle(el, '::before').display)).toBe('none');
});

test('Motion off: focus jumps, spinners still turn, and it lasts', async ({ page }) => {
  await choose(page, 'Animations', 'Off');
  const look = () => page.evaluate(() => {
    const spin = document.getElementById('app').appendChild(App.UI.spinner());
    const out = [getComputedStyle(document.querySelector('.home .tile.focused')).transitionDuration, getComputedStyle(spin).animationName];
    spin.remove();
    return out;
  });
  expect(await look()).toEqual(['0s', 'spin']);
  await page.reload();
  await expect(screenTitle(page)).toHaveText(GREETING);
  expect(await look()).toEqual(['0s', 'spin']);
});

test('Motion off: the loading screen still shows it is working', async ({ page }) => {
  await choose(page, 'Animations', 'Off');
  expect(await page.locator('.splash-wave').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('wave');
});

test('clicking another line calls off a clear', async ({ page }) => {
  await openSettings(page);
  const line = (name) => page.locator('.setting', { has: page.locator('.sname', { hasText: name }) });
  await line('Clear favorites').click();
  await expect(line('Clear favorites')).toContainText('Press OK again');
  await line('Clock').click();
  await expect(line('Clear favorites')).not.toContainText('Press OK again');
});

test('a channel that only stopped answering is marked as such', async ({ page }) => {
  await press(page, 'Enter', 'ArrowDown', 'ArrowDown');    // Gone TV: dead, then hangs
  await expect.poll(() => page.evaluate(() => (App.ctx.store.d.failed['gone.il'] || {}).why), { timeout: 5000 }).toBe('down');
});

test('Button hints off hides the bar, on brings it back', async ({ page }) => {
  await openSettings(page);
  await toSetting(page, 'Button hints');
  await press(page, 'Enter');
  await expect(page.locator('#hints')).toBeHidden();
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
  await page.evaluate(() => App.ctx.tick());               // the clock's own update keeps the choice
  await expect(page.locator('#hints')).toBeHidden();
  await choose(page, 'Button hints', 'On');
  await expect(page.locator('#hints')).toBeVisible();
});

test('moving a row skips rows that are not shown (no empty Favorites in between)', async ({ page }) => {
  await page.evaluate(() => { App.ctx.store.addRecent('kan.il'); App.ctx.openCountries(); App.ctx.back(); });
  await press(page, 'b', 'ArrowUp', 'ArrowUp', 'Enter');   // Browse up: straight past the empty Favorites
  await expect(page.locator('.row h2')).toHaveText(['Browse', 'Recent']);
  await press(page, 'b', 'ArrowDown', 'Enter');
  await expect(page.locator('.row h2')).toHaveText(['Recent', 'Browse']);
});

test('Settings: choosing another country puts its channels on Home and survives a restart', async ({ page }) => {
  await openSettings(page);
  await toSetting(page, 'Your country');
  await expect(settingValue(page)).toHaveText('Israel (from the TV)');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Choose your country');
  await expect(page.locator('#hints')).not.toContainText('Pin to Home');
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter');   // France
  await expect(screenTitle(page)).toHaveText('Settings');
  await expect(settingValue(page)).toHaveText('France');
  await press(page, 'Enter', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter'); // A–Z: Israel, the TV's own
  await expect(settingValue(page)).toHaveText('Israel (from the TV)');
  await press(page, 'Enter', 'ArrowDown', 'ArrowRight', 'y');
  await expect(page.locator('#toast')).not.toHaveText(/Pinned/); // Yellow doesn't pin while choosing
  await press(page, 'Enter');
  await page.reload();
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('.row h2')).toHaveText(['France', 'Browse']);
  await expect(browse(page)).toHaveText(['Israel', 'France', 'All countries', 'All categories', 'Radio']);   // pinned too
});

// A list long enough to scroll the channel bar; every channel has a logo.
async function watchLongList(page, n, at) {
  await page.route('https://logos.test/**', (r) => r.fulfill({ path: 'app/icon.png' }));
  await page.evaluate(([count, start]) => {
    const list = [];
    for (let i = 0; i < count; i++) list.push({ id: 't' + i, n: 'Test ' + i, c: 'IL', k: [], l: 'https://logos.test/' + i + '.png', s: [{ u: 'https://s/t' + i + '-ok.m3u8', q: '' }] });
    App.ctx.play(list, start, null, 'Test list');
  }, [n, at]);
  await expect(playerState(page)).toHaveClass(/playing/);
}

for (const [where, n, at, key, kept] of [
  ['in the middle', 20, 10, 'ArrowRight', 8], ['at the start', 20, 0, 'ArrowRight', 8],
  ['at the end', 20, 19, 'ArrowLeft', 8], ['in a list of one', 1, 0, 'ArrowRight', 9]]) {
  test(`the channel bar keeps its logos while moving: ${where}`, async ({ page }) => {
    await watchLongList(page, n, at);
    await press(page, 'Enter');
    const tiles = page.locator('.player .stile');
    await expect(tiles).toHaveCount(9);
    await tiles.evaluateAll((els) => els.forEach((el) => { el.kept = true; }));
    await press(page, key);
    const to = n === 1 ? at : key === 'ArrowRight' ? at + 1 : at - 1;
    await expect(page.locator('.player .stile.focused .sname')).toHaveText('Test ' + to);
    expect(await tiles.evaluateAll((els) => els.filter((el) => el.kept).length)).toBe(kept);
    expect(await tiles.evaluateAll((els) => els.findIndex((el) => el.classList.contains('focused')))).toBe(4);   // the middle slot
    await expect(page.locator('.player .stile .sname')).toHaveCount(1);     // the old focus lost its name
    const empty = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((s) => to - 4 + s < 0 || to - 4 + s >= n);
    expect(await tiles.evaluateAll((els) => els.map((el) => el.classList.contains('empty')))).toEqual(empty);
  });
}

test('logos in the channel bar carry no filter (slow to draw on a TV)', async ({ page }) => {
  await watchLongList(page, 20, 10);
  await press(page, 'Enter');
  await expect(page.locator('.player .stile .logo').first()).toHaveCSS('filter', 'none');
});

const quickly = (page, key, times, repeat) => page.evaluate(([code, n, held]) => {
  for (let i = 0; i < n; i++) {
    const e = new Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { value: code });
    Object.defineProperty(e, 'repeat', { value: held });
    document.dispatchEvent(e);
  }
}, [key, times, !!repeat]);
const CH_UP = 33, CH_DOWN = 34;
const url = (i) => 'https://s/t' + i + '-ok.m3u8';

test('fast CH+ tunes the first and the last channel only', async ({ page }) => {
  await watchLongList(page, 20, 10);
  await quickly(page, CH_UP, 5);
  expect(await page.locator('.player .stile.current .spinner').count()).toBe(1);        // loading, already on the last one
  await expect(page.locator('.player .stile.focused .sname')).toHaveText('Test 15');
  await expect.poll(() => played(page)).toEqual([url(10), url(11), url(15)]);
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'Escape', 'b');                         // Blue: the channel watched before, not a skipped one
  await expect.poll(async () => (await played(page)).pop()).toBe(url(10));
});

test('CH+ then CH- at once: Blue still goes to the other channel', async ({ page }) => {
  await watchLongList(page, 20, 10);
  await quickly(page, CH_UP, 1);
  await quickly(page, CH_DOWN, 1);
  await expect.poll(() => played(page)).toEqual([url(10), url(11), url(10)]);
  await press(page, 'Escape', 'b');
  await expect.poll(async () => (await played(page)).pop()).toBe(url(11));
});

test('Back during fast CH+: nothing starts playing afterwards', async ({ page }) => {
  await watchLongList(page, 20, 10);
  await quickly(page, CH_UP, 4);
  await page.evaluate(() => App.ctx.back());
  await page.waitForTimeout(500);
  expect(await played(page)).toEqual([url(10), url(11)]);
  await expect(page.locator('.screen.home')).toBeVisible();
});

test('going to the background during fast CH+: nothing plays until the return', async ({ page }) => {
  await watchLongList(page, 20, 10);
  await quickly(page, CH_UP, 4);
  const hide = (on) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  await hide(true);
  await page.waitForTimeout(500);
  expect(await played(page)).toEqual([url(10), url(11)]);
  await hide(false);
  await expect.poll(() => played(page)).toEqual([url(10), url(11), url(14)]);
});

test('Home is built once at launch', async ({ page }) => {
  await page.addInitScript(() => window.addEventListener('DOMContentLoaded', () => {
    const build = App.Screens.Home.prototype.build;
    window.__builds = 0;
    App.Screens.Home.prototype.build = function () { window.__builds++; return build.apply(this, arguments); };
  }));
  await page.reload();
  await expect(focused(page)).toContainText('Kan 11');
  expect(await page.evaluate(() => window.__builds)).toBe(1);
});

const markHome = (page) => page.locator('.home .tile').evaluateAll((els) => els.forEach((el) => { el.kept = true; }));
const newTiles = (page) => page.locator('.home .tile').evaluateAll((els) => els.filter((el) => !el.kept).length);

test('returning to an unchanged Home keeps its tiles and its place', async ({ page }) => {
  await press(page, 'ArrowRight');                          // All countries
  await markHome(page);
  await page.evaluate(() => App.ctx.openCountries());
  await expect(screenTitle(page)).toHaveText('Countries');
  await press(page, 'Escape');
  await expect(focused(page)).toContainText('All countries');
  expect(await newTiles(page)).toBe(0);
});

for (const [what, change, seen] of [
  ['a favorite', () => App.ctx.store.toggleFav('kan.il'), 'Favorites'],
  ['a pin', () => App.ctx.store.togglePin('country', 'FR'), 'France'],
  ['a watched channel', () => App.ctx.store.addRecent('f24.fr'), 'Recent'],
]) {
  test(`Home shows ${what} added on another screen`, async ({ page }) => {
    await page.evaluate(() => App.ctx.openCountries());
    await page.evaluate(change);
    await press(page, 'Escape');
    await expect(page.locator('.home .row h2, .home .tile.round .name', { hasText: seen })).toBeVisible();
  });
}

test('Home follows a hidden row and a country changed on another screen', async ({ page }) => {
  await page.evaluate(() => App.ctx.openCountries());
  await page.evaluate(() => { App.ctx.store.hideRow('browse'); App.ctx.setCountry('DE'); });
  await press(page, 'Escape');
  await expect(page.locator('.home .row h2')).toHaveText(['Germany']);
});

const homeTile = (page) => page.locator('.home .row.browse .tile').evaluateAll((els) => els.findIndex((el) => el.classList.contains('focused')));

test('a held arrow moves at most once per frame; separate presses all count', async ({ page }) => {
  await quickly(page, 39, 10, true);
  expect(await homeTile(page)).toBe(1);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await quickly(page, 39, 1, true);                         // the next frame moves on
  expect(await homeTile(page)).toBe(2);
  await quickly(page, 37, 2);
  expect(await homeTile(page)).toBe(0);
});

test('holding Back goes back one screen and never exits', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(playerState(page)).toHaveClass(/playing/);
  await quickly(page, 27, 1);
  await quickly(page, 27, 5, true);
  await expect(screenTitle(page)).toHaveText('Israel');
  expect(await page.evaluate(() => window.__closed)).toBe(false);
});

test('programme cards wait until the focus rests; opening the bar shows them at once', async ({ page }) => {
  await page.evaluate(() => {
    window.__asked = [];
    App.Epg.lookup = (id, cb) => { window.__asked.push(id); cb(null); };
    App.ctx.play(['Kan11.il', 'Keshet12.il', 'Channel13.il', 'Now14.il'].map((id) => (
      { id, n: id, c: 'IL', k: [], l: '', s: [{ u: 'https://s/' + id + '-ok.m3u8', q: '' }] })), 0, null, 'Test list');
  });
  await expect(playerState(page)).toHaveClass(/playing/);
  await quickly(page, 39, 1);
  const asked = () => page.evaluate(() => window.__asked.slice());
  expect(await asked()).toEqual(['Kan11.il']);              // opening
  await quickly(page, 39, 3);                               // past two channels, resting on the last
  await page.waitForTimeout(500);
  expect(await asked()).toEqual(['Kan11.il', 'Now14.il']);
});

test('nothing animates on a resting Home or guide', async ({ page }) => {
  const moving = () => page.evaluate(() => document.getAnimations().map((a) => a.animationName || a.transitionProperty));
  await expect.poll(moving).toEqual([]);
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect(page.locator('.screen:visible .pstate')).toHaveClass(/playing/);
  await expect.poll(moving).toEqual([]);
  await press(page, 'ArrowLeft');                           // the open menu may move
  await expect(page.locator('#menu.open')).toBeVisible();
  expect(await moving()).toContain('breathe');
});

test('all focus movement shares one timing; the focused Home card has no blurred shadow', async ({ page }) => {
  await page.evaluate(() => { App.ctx.store.addRecent('kan.il'); App.ctx.openCountries(); App.ctx.back(); });
  const timing = (sel) => page.locator(sel).first().evaluate((el) => { const s = getComputedStyle(el); return s.transitionDuration + ' ' + s.transitionTimingFunction; });
  for (const sel of ['.rows-inner', '.track', '.tile.round .art', '.tile.card']) expect(await timing('.home ' + sel), sel).toBe('0.16s cubic-bezier(0.2, 0.8, 0.2, 1)');
  await press(page, 'ArrowUp');                             // Recent
  await expect(page.locator('.home .track').first()).toHaveCSS('will-change', 'transform');   // drawn once, then only moved
  const blurs = await page.locator('.home .tile.card.focused .art').evaluate((el) => getComputedStyle(el).boxShadow.split(/,(?![^(]*\))/).map((s) => s.match(/(-?\d+)px/g)[2]));
  expect(blurs.every((b) => b === '0px')).toBe(true);
});

test('opening Categories does not count every category of every country', async ({ page }) => {
  expect(await page.evaluate(() => {
    let n = 0; const count = App.Catalog.prototype.categoriesIn;
    App.Catalog.prototype.categoriesIn = function () { n++; return count.apply(this, arguments); };
    App.ctx.openCategories();
    return n;
  })).toBe(1);                                              // the country on screen
  await expect(page.locator('.screen:visible .picker')).toContainText('Israel');
});

test.describe('touch screen', () => {
  test.use({ hasTouch: true });
  const swipe = async (page, x0, y0, x1, y1) => {
    const c = await page.context().newCDPSession(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= 5; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 5, y: y0 + (y1 - y0) * i / 5 }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  test('swiping moves through rows and lists, and opens nothing', async ({ page }) => {
    const box = await page.locator('.home .tile.round').first().boundingBox(), x = box.x + 60, y = box.y + 60;
    await swipe(page, x + 200, y, x, y);                    // finger to the left: on to the next
    await expect(focused(page)).toContainText('All countries');
    await expect(screenTitle(page)).toHaveText(GREETING);
    await swipe(page, 900, 500, 900, 700);                  // finger down: back up a row
    await expect(page.locator('.home .row.channels .focused')).toBeVisible();
    await page.locator('.tile.round', { hasText: 'Israel' }).tap();
    await expect(screenTitle(page)).toHaveText('Israel');
    await swipe(page, 500, 700, 500, 390);                  // 310 px: two channels down
    await expect(focused(page)).toContainText('Gone TV');
    await expect(page.locator('.screen.player')).toHaveCount(0);
  });

  test('a small slip of the finger is no swipe', async ({ page }) => {
    await swipe(page, 700, 500, 660, 500);
    await expect(focused(page)).toContainText('Israel');
  });

  test('a long swipe at the start of a row opens the menu and stops there', async ({ page }) => {
    await swipe(page, 400, 500, 1300, 500);
    await expect(page.locator('#menu.open')).toBeVisible();
    await swipe(page, 900, 500, 600, 500);
    await expect(page.locator('#menu.open')).toHaveCount(0);
  });

  test('tapping a logo in the channel bar switches to it', async ({ page }) => {
    await watchLongList(page, 20, 10);
    await page.locator('.screen.player').tap({ position: { x: 900, y: 300 } });
    await page.locator('.player .stile', { hasText: 'Test 12' }).locator('.plate').tap();
    await expect.poll(() => played(page)).toEqual([url(10), url(12)]);
    await expect(page.locator('.player .strip')).toHaveCount(0);
  });
});

test('the wheel moves through a long list, wherever the pointer rests', async ({ page }) => {
  await page.evaluate(() => {
    const ch = App.ctx.catalog.data.channels[0], il = App.ctx.catalog.byCountry.IL;
    for (let i = 0; i < 30; i++) il.push(Object.assign({}, ch, { id: 'w' + i, n: 'Wheel ' + i }));
    App.ctx.openList('country', 'IL');
  });
  await page.mouse.move(500, 400);
  const at = () => page.locator('.screen:visible .grow.focused .num').textContent().then(Number);
  const from = await at();
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60); }
  await expect.poll(at).toBe(from + 12);
  await page.mouse.move(500, 420);                          // the pointer still works once it moves
  await page.mouse.move(500, 200);
  await expect.poll(at).toBeLessThan(from + 12);
});

for (const [w, h] of [[1920, 720], [1280, 480], [1024, 600], [1024, 560], [1920, 1080]]) {
  test.describe(`a ${w}x${h} screen`, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    test('the whole app fits, centred', async ({ page }) => {
      const spot = (sel) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: innerWidth - r.right, bottom: innerHeight - r.bottom }; });
      const body = await spot('body');
      expect(Math.abs(body.left - body.right)).toBeLessThanOrEqual(1);
      expect(body.left).toBeGreaterThanOrEqual(0);
      expect((await spot('#menu')).bottom).toBeGreaterThanOrEqual(-1);
      expect((await spot('#hints')).bottom).toBeGreaterThanOrEqual(-1);
      if (w * 9 === h * 16) expect(await page.evaluate(() => innerWidth)).toBe(1920);   // an ordinary TV: untouched
      await watchLongList(page, 20, 10);
      await press(page, 'Enter');
      await expect(page.locator('.player .strip')).toBeVisible();
      await page.locator('.player .strip').evaluate((el) => Promise.all(el.getAnimations().map((x) => x.finished)));   // it has slid in
      expect((await spot('.player .strip')).bottom).toBeGreaterThanOrEqual(-1);
      const resizes = await page.evaluate(() => new Promise((done) => {   // the page width has settled
        let n = 0; addEventListener('resize', () => n++); setTimeout(() => done(n), 500);
      }));
      expect(resizes).toBe(0);
    });
  });
}

test('a pinned category shows its pin inside the badge', async ({ page }) => {
  await page.evaluate(() => { App.ctx.togglePin('category', 'news'); App.ctx.openCategories('IL'); });
  const badge = page.locator('.screen:visible .badge.fav');
  const [b, i] = [await badge.boundingBox(), await badge.locator('svg').boundingBox()];
  expect(i.x >= b.x && i.x + i.width <= b.x + b.width && i.y >= b.y && i.y + i.height <= b.y + b.height).toBe(true);
});
