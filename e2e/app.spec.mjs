import { test, expect, press } from './fixtures.mjs';

const focused = (page) => page.locator('.screen:visible .focused');
const screenTitle = (page) => page.locator('.screen:visible h1');
const GREETING = /^Good (morning|afternoon|evening)$/;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('.screen:visible .focused')).toContainText('Kids'); // Home starts on Categories
  await press(page, 'ArrowDown');                          // most tests start from Countries
});

test('home shows browse rows and no Favorites/Recent rows on first launch', async ({ page }) => {
  const rows = page.locator('.row h2');
  await expect(rows).toHaveText(['Categories', 'Countries']);
  await expect(focused(page)).toContainText('Israel');
  await expect(page.locator('#hints')).toContainText('Favorite / Pin');
});

const info = (page) => page.locator('.player .infobar .title');
const playerState = (page) => page.locator('.player .state');
const played = (page) => page.evaluate(() => window.__played.slice());

test('browse a country, watch, zap with CH+/CH-, and return with Back', async ({ page }) => {
  await press(page, 'Enter');                              // Countries row -> Israel (first by size)
  await expect(screenTitle(page)).toHaveText('Israel');
  await press(page, 'Enter');                               // first channel
  await expect(info(page)).toHaveText('Kan 11');
  await press(page, 'PageUp');                              // CH+
  await expect(info(page)).toHaveText('i24 News');
  await press(page, 'PageDown');                            // CH-
  await expect(info(page)).toHaveText('Kan 11');
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'Escape');                              // hides the channel strip
  await expect(page.locator('.player .strip')).toHaveCount(0);
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText('Israel');
  await expect(focused(page)).toContainText('Kan 11');
  await press(page, 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('.row').first()).toContainText('Kan 11'); // Continue watching
});

test('OK from a guide goes full screen without a second tune-in', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => played(page), { timeout: 3000 }).toEqual(['https://s/kan-ok.m3u8']);
  await page.waitForTimeout(200);
  await press(page, 'Enter');
  await expect(info(page)).toHaveText('Kan 11');
  expect(await played(page)).toEqual(['https://s/kan-ok.m3u8']);
});

test('Back after zapping lands on the channel you ended on', async ({ page }) => {
  await page.evaluate(() => { App.config.stuckMs = 60000; });
  await press(page, 'ArrowUp', 'ArrowRight', 'Enter');     // News: Kan 11, i24, France 24, Stall TV
  await press(page, 'Enter');
  await expect(info(page)).toHaveText('Kan 11');
  await press(page, 'PageDown');                            // wraps to the last channel
  await expect(info(page)).toHaveText('Stall TV');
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
  await expect(info(page)).toHaveText('i24 News', { timeout: 3000 });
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
  await expect(info(page)).toHaveText('Kan 11');
  await press(page, 'Escape', 'Escape');                    // strip, then the player
  await expect(page.locator('.screen:visible .tile', { hasText: 'Gone TV' })).toContainText('May be off-air');
});

test('buffering badge appears on a stall and then reconnects', async ({ page }) => {
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); // Stall TV
  await expect(page.locator('.player .state.buffering')).toContainText('Buffering…');
  await expect(page.locator('.player .state.buffering')).toContainText('Reconnecting…', { timeout: 3000 });
});

test('playing from Home stops the video on Back', async ({ page }) => {
  await press(page, 'Enter', 'y', 'Escape');                // favorite Kan 11
  await expect(page.locator('.row h2').first()).toHaveText('Favorites');
  await press(page, 'ArrowUp', 'ArrowUp', 'Enter');         // focus comes back on Countries
  await expect(info(page)).toHaveText('Kan 11');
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
  await expect(info(page)).toHaveText('Kan 11');
});

test('favorite a channel with Yellow; it appears on Home and survives a restart', async ({ page }) => {
  await press(page, 'Enter', 'ArrowDown', 'y');
  await expect(page.locator('#toast')).toHaveText('Added i24 News to Favorites');
  await expect(focused(page).locator('.badge.fav')).toHaveText('★');
  await press(page, 'Escape');
  await expect(page.locator('.row h2').first()).toHaveText('Favorites');
  await page.reload();
  await expect(page.locator('.row h2').first()).toHaveText('Favorites');
  await expect(page.locator('.row.channels').nth(0)).toContainText('i24 News');
});

test('pin a country from its page; Home gets a row for it', async ({ page }) => {
  await press(page, 'ArrowRight', 'Enter');                // France
  await expect(screenTitle(page)).toHaveText('France');
  await press(page, 'ArrowUp');
  await expect(page.locator('.button.focused')).toContainText('Pin to Home');
  await press(page, 'Enter');
  await expect(page.locator('.button.focused')).toContainText('Unpin from Home');
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).toHaveText(['Categories', 'Countries', 'France']);
  await expect(page.locator('.row').last()).toContainText('France 24');
});

test('pin a category straight from Home with Yellow', async ({ page }) => {
  await press(page, 'ArrowUp', 'y');                       // Categories -> Kids
  await expect(page.locator('#toast')).toHaveText('Pinned Kids to Home');
  await expect(page.locator('.row h2')).toHaveText(['Categories', 'Countries', 'Kids']);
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
  await expect(page.locator('.screen:visible .count')).toHaveText('1 channel');
  await press(page, 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(info(page)).toHaveText('France 24');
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
  const cat = page.locator('.tile.category', { hasText: 'News' });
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
  await expect(menu.locator('.mi .label')).toHaveText(['Home', 'Search', 'Favorites', 'Countries', 'Categories', 'Settings']);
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

test('Countries row ends with an All tile that opens the Countries screen', async ({ page }) => {
  await press(page, 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight');
  await expect(focused(page)).toContainText('All 4');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Countries');
});

test('Continue watching tiles show where each channel is from', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // watch Kan 11
  await expect(page.locator('.player .state')).toHaveClass(/playing/);
  await press(page, 'Escape', 'Escape');                    // back to Home
  await expect(page.locator('.row').nth(0).locator('.where')).toHaveText(['Israel']);
});

test('rows never slide under the side menu', async ({ page }) => {
  for (const key of [null, 'ArrowDown', 'ArrowUp']) {
    if (key) await press(page, key);
    const box = await focused(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(180);
  }
  await expect(page.locator('#hints .hint').first()).toBeVisible();
  const hint = await page.locator('#hints .hint').first().boundingBox();
  expect(hint.x).toBeGreaterThanOrEqual(180);
});

const rowNames = (page) => page.locator('.screen:visible .grow .name');
// Guide rows are absolutely positioned (and re-added when refreshed): read them top to bottom.
const onScreen = (page, sel) => page.locator(sel).evaluateAll((els) =>
  els.map((e) => [e.getBoundingClientRect().top, e.textContent]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));

test("a category list shows each channel's country; a country list doesn't", async ({ page }) => {
  await press(page, 'ArrowUp', 'ArrowRight', 'Enter');     // Categories -> News
  await expect(screenTitle(page)).toHaveText('News');
  await expect.poll(() => onScreen(page, '.screen:visible .grow .where')).toEqual(['Israel', 'Israel', 'France', 'France']);
  await press(page, 'Escape', 'ArrowDown', 'Enter');        // Countries -> Israel
  await expect(screenTitle(page)).toHaveText('Israel');
  await expect(rowNames(page)).toHaveCount(3);
  await expect(page.locator('.screen:visible .grow .where')).toHaveCount(0);
});

test('preview starts only after focus rests (a quarter second)', async ({ page }) => {
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowDown');
  expect(await page.evaluate(() => window.__played)).toEqual([]);
  // While waiting, the same small card the tuning loader uses: no full-box logo that then shrinks.
  await expect(page.locator('.preview .pstate.idle .plate.mini')).toHaveCount(1);
  await expect(page.locator('.preview .pstate .plate.bg')).toHaveCount(0);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__played)).toEqual(['https://s/f24-stall.m3u8']);
  await expect(page.locator('.preview-info .title')).toHaveText('Stall TV');
});

test('the preview in a list plays with sound', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => page.evaluate(() => window.__played.length), { timeout: 3000 }).toBe(1);
  expect(await page.evaluate(() => document.getElementById('video').muted)).toBe(false);
});

test('preview never adds to Continue watching', async ({ page }) => {
  await press(page, 'Enter');                               // Israel: Kan 11 previews
  await expect.poll(() => page.evaluate(() => window.__played.length), { timeout: 3000 }).toBe(1);
  await page.waitForTimeout(300);
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).toHaveText(['Categories', 'Countries']);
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

test('OK while watching shows the channel bar and the guide strip together', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(page.locator('.player .state')).toHaveClass(/playing/);
  await page.evaluate(() => document.querySelector('.player .infobar').classList.remove('show'));
  await press(page, 'Enter');
  const strip = page.locator('.player .strip');
  await expect(strip).toBeVisible();
  await expect(page.locator('.player .infobar')).not.toHaveClass(/show/);   // one panel, not two
  await expect(strip.locator('.stile.focused .sname')).toHaveText('Kan 11');
  await expect(strip.locator('.live, .peek, .sglow, .snow.watching')).toHaveCount(0); // calm: no badges or pills
  await expect(strip.locator('.stile.current .dot')).toBeVisible();                  // the playing channel: a gold dot
  await expect(strip.locator('.shdr .stitle')).toHaveText('Israel');
  await expect(strip.locator('.shdr .scount')).toHaveText('3 channels');
  await expect(strip.locator('.shdr .sclock')).toHaveText(/^\d\d:\d\d$/);
  const mid = async () => { const b = await strip.locator('.stile.focused').boundingBox(); return b.y + b.height / 2; };
  expect(Math.abs(await mid() - 540)).toBeLessThan(80);       // the card sits mid-screen
  await expect(strip.locator('.stile.current')).toContainText('Kan 11');
  const box = await strip.boundingBox();
  expect(box.height).toBeGreaterThan(box.width);            // a column: switching is Up/Down
  await expect(strip.locator('.stile:not(.empty) .sname')).toHaveText(['Kan 11', 'i24 News', 'Gone TV']); // list order, top down
  await expect(strip.locator('.num')).toHaveCount(0);       // no channel numbers: the list order is the order
  await press(page, 'ArrowUp');                             // the top of the list: stays, no wrap to the bottom
  await expect(strip.locator('.stile.focused')).toContainText('Kan 11');
  await press(page, 'ArrowDown');                           // look at i24 (the next one, below) without leaving Kan 11
  await expect(strip.locator('.stile.focused')).toContainText('i24 News');
  expect(Math.abs(await mid() - 540)).toBeLessThan(80);       // ...and stays there, even in a short list
  const below = await strip.locator('.stile.focused').boundingBox(), cur = await strip.locator('.stile.current').boundingBox();
  expect(below.y).toBeGreaterThan(cur.y);
  expect(await played(page)).toEqual(['https://s/kan-ok.m3u8']);
  await press(page, 'Enter');                               // switch to it
  await expect(strip).toBeHidden();
  await expect(strip.locator('.stile.current')).toHaveCount(0);
  await expect(info(page)).toHaveText('i24 News');
  await press(page, 'ArrowLeft');                           // Left opens it too
  await expect(strip).toBeVisible();
  await press(page, 'Escape');
  await expect(strip).toBeHidden();
  await expect(page.locator('.screen.player')).toBeVisible();
  expect(await page.locator('#menu.open').count()).toBe(0);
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
  await expect(page.locator('.row h2').last()).toHaveText('France');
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

test('the details bar does not pop up again after reconnecting', async ({ page }) => {
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); // Stall TV
  await expect(page.locator('.player .infobar')).toHaveClass(/show/);
  await page.evaluate(() => document.querySelector('.player .infobar').classList.remove('show'));
  await expect(page.locator('.player .state.buffering')).toContainText('Reconnecting…', { timeout: 3000 });
  await page.evaluate(() => { var v = document.getElementById('video'); v.dispatchEvent(new Event('playing')); });
  await expect(page.locator('.player .state')).toHaveClass(/playing/);
  await expect(page.locator('.player .infobar')).not.toHaveClass(/show/, { timeout: 500 }); // it would stay 4s
});

test('Blue flips back to the last channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(page.locator('.player .infobar .title')).toHaveText('Kan 11');
  await press(page, 'PageUp');                              // i24 News
  await expect(page.locator('.player .infobar .title')).toHaveText('i24 News');
  await expect(page.locator('.player .infobar .nav .last')).toContainText('Kan 11');
  await press(page, 'b');
  await expect(page.locator('.player .infobar .title')).toHaveText('Kan 11');
  await press(page, 'b');
  await expect(page.locator('.player .infobar .title')).toHaveText('i24 News');
});

test('the info bar shows the cable number and what is on now', async ({ page }) => {
  const t = Date.now();
  await page.route('https://web.freetv.tv/**', (r) => r.fulfill({ json: [
    { title: 'חדשות הערב', since: new Date(t - 600000).toISOString(), till: new Date(t + 600000).toISOString() },
    { title: 'Next Show', since: new Date(t + 600000).toISOString(), till: new Date(t + 3600000).toISOString() },
  ] }));
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; });
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(page.locator('.player .infobar .num')).toHaveText('11');
  await expect(page.locator('.player .infobar .epg')).toContainText('חדשות הערב');
  await expect(page.locator('.player .infobar .epg')).toContainText('Next Show');
  await press(page, 'Enter');                               // the panel's card: show times too
  await expect(page.locator('.stile.focused .stimes')).toHaveText(/^\d\d:\d\d – \d\d:\d\d$/);
});

test('the list preview shows what is on now', async ({ page }) => {
  const t = Date.now();
  await page.route('https://web.freetv.tv/**', (r) => r.fulfill({ json: [
    { title: 'חדשות הערב', since: new Date(t - 600000).toISOString(), till: new Date(t + 600000).toISOString() },
    { title: 'Next Show', since: new Date(t + 600000).toISOString(), till: new Date(t + 3600000).toISOString() },
  ] }));
  await page.evaluate(() => { App.Epg.ids['kan.il'] = 1; });
  await press(page, 'Enter');                               // Israel list, Kan 11 focused
  await expect(page.locator('.preview-info .title')).toHaveText('Kan 11');
  await expect(page.locator('.preview-info .sub')).not.toContainText(' of ');   // the row number says it
  const show = page.locator('.preview-info .onnow .show').first();
  await expect(show).toHaveText('חדשות הערב');
  await expect(show).toHaveAttribute('dir', 'auto');         // Hebrew and Arabic titles read right to left
  await expect(page.locator('.preview-info .onnow .times')).toHaveText(/^\d\d:\d\d – \d\d:\d\d$/);
  await expect(page.locator('.preview-info .onnow .prog i')).toHaveCount(1);
  await expect(page.locator('.preview-info .onnow .next')).toContainText('Next Show');
});

test('no guide: the info bar has no programme line', async ({ page }) => {
  await press(page, 'Enter', 'Enter');
  await expect(info(page)).toHaveText('Kan 11');
  await expect(page.locator('.player .infobar .epg')).toHaveCount(0);
});

test('typing a cable number jumps to that channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter', 'PageUp');            // Kan 11 -> i24 News
  await expect(info(page)).toHaveText('i24 News');
  await press(page, '1', '1');
  await expect(info(page)).toHaveText('Kan 11');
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

test('Up/Down while watching opens the channel list without leaving the channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                      // Israel -> Kan 11
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'ArrowDown');
  const strip = page.locator('.player .strip');
  await expect(strip).toBeVisible();
  await expect(strip.locator('.stile.focused .sname')).toHaveText('Kan 11');
  await press(page, 'ArrowDown', 'ArrowDown', 'ArrowUp');   // browsing, still on Kan 11
  await expect(strip.locator('.stile.focused .sname')).toHaveText('i24 News');
  expect(await played(page)).toEqual(['https://s/kan-ok.m3u8']);
  await expect(playerState(page)).toHaveClass(/playing/);
  await press(page, 'Enter');
  await expect(info(page)).toHaveText('i24 News');
});

test('Continue watching is the first row on Home, in wide logo cards', async ({ page }) => {
  await press(page, 'Enter', 'Enter');                     // Israel -> Kan 11
  await expect(info(page)).toHaveText('Kan 11');
  await press(page, 'Escape', 'Escape', 'Escape');
  await expect(page.locator('.row h2').first()).toHaveText('Continue watching');
  await expect(page.locator('.row').first()).toContainText('Kan 11');
  await expect(page.locator('.row.channels .tile.card')).toHaveCount(1);
  await expect(page.locator('.tile.card .initials')).toHaveText('Kan 11');   // no logo: the name, not "K1"
  await press(page, 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowDown', 'Enter');  // Israel -> i24 too
  await expect(info(page)).toHaveText('i24 News');
  await press(page, 'Escape', 'Escape', 'Escape');
  await press(page, 'ArrowUp', 'ArrowUp', 'ArrowRight');   // two cards fit: the row must not slide
  await expect(page.locator('.row').first().locator('.track')).toHaveAttribute('style', /translateX\(0px\)/);
});

async function openSettings(page) {
  await press(page, 'ArrowLeft');
  for (let i = 0; i < 5; i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Settings');
}

test('Settings: 12-hour clock changes the clock on Home', async ({ page }) => {
  await openSettings(page);
  await expect(page.locator('.screen:visible .setting .sname')).toHaveText(
    ['Start on the last channel', 'Clock', 'Get the channel list again', 'Forget off-air channels', 'Clear favorites', 'Reset home rows', 'Your country']);
  await expect(page.locator('.screen:visible .about')).toContainText('Live TV v');
  await press(page, 'ArrowDown', 'Enter');
  await expect(page.locator('.screen:visible .setting.focused .sval')).toHaveText('12-hour');
  await press(page, 'Escape');
  await expect(page.locator('.screen:visible .hero-clock')).toHaveText(/^\d{1,2}:\d{2} (AM|PM)$/);
});

test('Settings: start on the last channel', async ({ page }) => {
  await press(page, 'Enter', 'Enter');
  await expect(info(page)).toHaveText('Kan 11');
  await press(page, 'Escape', 'Escape', 'Escape');
  await openSettings(page);
  await press(page, 'Enter');
  await expect(page.locator('.screen:visible .setting.focused .sval')).toHaveText('On');
  await page.reload();
  await expect(info(page)).toHaveText('Kan 11');
  await press(page, 'Escape', 'Escape');
  await expect(screenTitle(page)).toHaveText(GREETING);
});

test('Settings: clearing favorites asks for a second OK', async ({ page }) => {
  await press(page, 'Enter', 'y', 'Escape');
  await openSettings(page);
  await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(page.locator('.screen:visible .setting.focused .sval')).toHaveText('Press OK again to clear');
  await press(page, 'Enter');
  await expect(page.locator('#toast')).toHaveText('Favorites cleared');
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).not.toContainText(['Favorites']);
});

test('Blue edits Home rows: Up moves a row, and the order survives a restart', async ({ page }) => {
  await expect(page.locator('#hints')).toContainText('Edit rows');
  await press(page, 'b');                                  // edit the Countries row
  await expect(page.locator('#hints')).toContainText('Move');
  await press(page, 'ArrowUp', 'Enter');
  await expect(page.locator('.row h2')).toHaveText(['Countries', 'Categories']);
  await expect(focused(page)).toContainText('Israel');
  await page.reload();
  await expect(page.locator('.row h2')).toHaveText(['Countries', 'Categories']);
});

test('Yellow hides a Home row while editing; Settings brings it back', async ({ page }) => {
  await press(page, 'ArrowUp', 'b', 'y');                  // hide Categories
  await expect(page.locator('.row h2')).toHaveText(['Countries']);
  await openSettings(page);
  await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(page.locator('#toast')).toHaveText('Home rows reset');
  await press(page, 'Escape');
  await expect(page.locator('.row h2')).toHaveText(['Categories', 'Countries']);
});

test('moving a row skips rows that are not shown (no empty Favorites in between)', async ({ page }) => {
  await press(page, 'b', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'Enter'); // Countries up (top), then down
  await expect(page.locator('.row h2')).toHaveText(['Categories', 'Countries']);
});

test('hiding every Home row leaves one tile that brings them all back', async ({ page }) => {
  await press(page, 'b', 'y');                             // hide Countries
  await expect(page.locator('#toast')).toContainText('Reset home rows');
  await press(page, 'b', 'y');                             // hide Categories: nothing left
  await expect(focused(page)).toContainText('Show all rows');
  await press(page, 'Enter');
  await expect(page.locator('.row h2')).toHaveText(['Categories', 'Countries']);
});

test('Settings: choosing another country puts it first on Home and survives a restart', async ({ page }) => {
  await openSettings(page);
  await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown');
  await expect(focused(page)).toHaveText(/Your country\s*Israel \(from the TV\)/);
  await press(page, 'Enter');
  await expect(screenTitle(page)).toHaveText('Choose your country');
  await expect(page.locator('#hints')).not.toContainText('Pin to Home');
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter');   // France
  await expect(screenTitle(page)).toHaveText('Settings');
  await expect(focused(page)).toHaveText(/Your country\s*France$/);
  await press(page, 'Enter', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter'); // A–Z: Israel, the TV's own
  await expect(focused(page)).toHaveText(/Your country\s*Israel \(from the TV\)/);
  await press(page, 'Enter', 'ArrowDown', 'ArrowRight', 'y');
  await expect(page.locator('#toast')).not.toHaveText(/Pinned/); // Yellow doesn't pin while choosing
  await press(page, 'Enter');
  await page.reload();
  await expect(screenTitle(page)).toHaveText(GREETING);
  await expect(page.locator('.row.countries .tile .name').first()).toHaveText('France');
});
