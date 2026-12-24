// The radio plays on while the person browses, with a player on Home and the Radio page (js/radio-bar.js).
import { test, expect, press, station, radioBrowser } from './fixtures.mjs';

const IL = ['Alef', 'Bet', 'Gimel', 'Dalet'].map((n) => station(n, { tags: 'news' }));
const answer = (url) => url.endsWith('/servers') ? [{ name: 'a1.api.radio-browser.info' }] : url.includes('countrycode=IL') ? IL : [];

const bar = (page) => page.locator('#radiobar');
const name = (page) => page.locator('#radiobar .rb-name > span');
const focused = (page) => page.locator('.screen:visible .focused');
const played = (page) => page.evaluate(() => window.__played.length);
const sound = (page) => page.evaluate(() => { const v = document.getElementById('video'); return v.paused || v.muted ? '' : v.getAttribute('src') || ''; });
const section = (page, s) => page.evaluate((n) => App.ctx.goSection(n), s);
const watching = (page) => expect(page.locator('.player:not(.radio) .state')).toHaveClass(/playing/);

async function open(page, saved, stations = answer) {
  await page.addInitScript((d) => { if (!localStorage.getItem('livetv.v1')) localStorage.setItem('livetv.v1', JSON.stringify(d)); },
    { settings: { autoPinned: 'IL' }, pins: [{ type: 'country', id: 'IL' }], favorites: ['kan.il'], ...saved });
  await radioBrowser(page, stations);
  await page.goto('/');
  await expect(page.locator('.home .focused')).toHaveCount(1);
}
// OK on the country's first station, then Back to the Radio page and to Home.
async function listen(page) {
  await section(page, 'radio');
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'Enter');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
  await press(page, 'Escape');
}
async function home(page) {
  await listen(page);
  await press(page, 'Escape');
  await expect(page.locator('.home:visible h1')).toContainText('Good');
}

// Up from wherever the focus is: the player is above every row.
async function toBar(page) {
  while (!(await page.locator('#radiobar .focused').count())) await press(page, 'ArrowUp');
  await expect(page.locator('.rb-play')).toHaveClass(/focused/);
}

test('a station plays on without a break, on the Radio page, on Home and through the menu', async ({ page }) => {
  await open(page);
  await expect(bar(page)).toBeHidden();
  await listen(page);
  const n = await played(page), src = await sound(page);
  expect(src).toContain('Alef');
  await expect(bar(page)).toHaveClass('playing');
  await expect(name(page)).toHaveText('Alef');
  await press(page, 'Escape');
  await expect(bar(page)).toBeVisible();
  for (const s of ['search', 'countries', 'categories', 'settings', 'favorites']) {
    await section(page, s);
    await expect(bar(page)).toBeHidden();
    await expect(page.locator('#menu .mi.onair')).toBeVisible();
  }
  await page.waitForTimeout(500);
  expect(await sound(page)).toBe(src);
  expect(await played(page)).toBe(n);
});

test('the player on Home: Up reaches it, OK stops and plays, the arrows and CH+ change station, Down goes back', async ({ page }) => {
  await open(page);
  await home(page);
  await toBar(page);
  await expect(focused(page)).toHaveCount(0);
  await press(page, 'Enter');
  await expect(bar(page)).toHaveClass('stopped');
  expect(await sound(page)).toBe('');
  await expect(page.locator('#hints')).toContainText('Play');
  await press(page, 'Enter');
  await expect(bar(page)).toHaveClass('playing');
  const n = await played(page);
  await press(page, 'ArrowRight', 'Enter', 'Enter');
  await expect(name(page)).toHaveText('Gimel');
  await expect(bar(page)).toHaveClass('playing');
  expect(await played(page)).toBe(n + 1);                           // Bet was skipped, not loaded
  await press(page, 'ArrowDown');
  await expect(focused(page)).toHaveCount(1);
  await press(page, 'PageDown');
  await expect(name(page)).toHaveText('Bet');
  await toBar(page);
  await press(page, 'ArrowLeft', 'ArrowLeft', 'ArrowLeft');
  await expect(page.locator('#menu')).toHaveClass(/open/);
});

test('from the player to the dial and back, with the focus on a tile again', async ({ page }) => {
  await open(page);
  await listen(page);
  const n = await played(page);
  await toBar(page);
  await press(page, 'ArrowLeft', 'ArrowLeft', 'Enter');
  await expect(page.locator('.dial .dname > span:first-child')).toHaveText('Alef');
  await expect(bar(page)).toBeHidden();
  await press(page, 'Escape');
  await expect(focused(page)).toHaveCount(1);
  await expect(page.locator('#radiobar .focused')).toHaveCount(0);
  expect(await played(page)).toBe(n);
  await toBar(page);
  await press(page, 'y');
  await expect(page.locator('#radiobar .focused')).toHaveCount(1);
  await expect(page.locator('#hints')).toContainText('Remove favorite');
});

test('the menu opens the station from any screen, and Back returns there', async ({ page }) => {
  await open(page);
  await home(page);
  await section(page, 'categories');
  await press(page, 'ArrowLeft');
  await expect(page.locator('#menu .mi.focused')).toContainText('Categories');     // opens where you are, as before
  await expect(page.locator('#menu .mi').first()).toHaveText('Now playing');        // on top, above Home
  await press(page, ...Array(8).fill('ArrowUp'));
  await expect(page.locator('#menu .mi.focused')).toHaveText('Now playing');
  await press(page, 'Enter');
  await expect(page.locator('.dial .dname > span:first-child')).toHaveText('Alef');
  await press(page, 'Escape');
  await expect(page.locator('.categories-screen')).toBeVisible();
});

test('TV lists don\'t preview while the radio plays; a TV channel in full screen stops it for good', async ({ page }) => {
  await open(page);
  await home(page);
  const src = await sound(page), n = await played(page);
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await expect(page.locator('.pstate')).toContainText('Radio is playing: Alef');
  await press(page, 'ArrowDown', 'ArrowUp');
  await page.waitForTimeout(700);
  expect(await sound(page)).toBe(src);
  expect(await played(page)).toBe(n);
  await press(page, 'Enter');
  await watching(page);
  expect(await sound(page)).toContain('kan');
  await press(page, 'Escape');                                      // back in the list: its preview, not the radio
  await expect(page.locator('.pstate')).toHaveClass(/playing/);
  await section(page, 'home');
  await expect(bar(page)).toHaveClass('stopped');
  await expect(name(page)).toHaveText('Alef');
  await page.waitForTimeout(500);
  expect(await sound(page)).toBe('');
  await page.evaluate(() => App.ctx.bar.toggle());
  await expect(bar(page)).toHaveClass('playing');
});

// While the radio is on, a TV preview says why it has no picture, and the red button (or a click) stops the radio.
const radioOn = (page) => page.evaluate(() => App.ctx.bar.on);

test('a TV preview says that the radio plays; red stops it and the preview starts at once', async ({ page }) => {
  await open(page);
  await home(page);
  const radio = await sound(page);
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await expect(page.locator('.preview .pstate')).toContainText('Radio is playing: Alef');
  await expect(page.locator('.preview .stop-radio')).toHaveText('Stop radio');
  await page.evaluate(() => App.ctx.bar.onState({ type: 'buffering' }));           // a radio hiccup: the box keeps its words
  await expect(page.locator('.preview .stop-radio')).toHaveCount(1);
  expect(await sound(page)).toBe(radio);
  await press(page, 'r');
  await expect(page.locator('.pstate')).toHaveClass(/playing/);
  await expect(page.locator('.stop-radio')).toHaveCount(0);
  expect(await radioOn(page)).toBe(false);
  expect(await sound(page)).toContain('kan');
  await section(page, 'home');
  await expect(bar(page)).toHaveClass('stopped');                                  // only the person starts it again
});

test('Stop radio also works with a pointer, and in Search', async ({ page }) => {
  await open(page);
  await home(page);
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await page.locator('.stop-radio').click();
  await expect(page.locator('.pstate')).toHaveClass(/playing/);
  expect(await radioOn(page)).toBe(false);
  await page.evaluate(() => { App.ctx.bar.play(); App.ctx.goSection('search'); });
  await page.locator('.search-input').fill('Kan');
  await press(page, 'ArrowDown');
  while (!(await page.locator('.search.in-list').count())) await press(page, 'ArrowDown');
  await expect(page.locator('.search .stop-radio')).toBeVisible();
  await press(page, 'r');
  await expect(page.locator('.search .pstate')).toHaveClass(/playing/);
});

test('a station that goes off-air while a TV list is open gives the picture back', async ({ page }) => {
  await open(page);
  await home(page);
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await expect(page.locator('.stop-radio')).toBeVisible();
  await page.evaluate(() => App.ctx.bar.onState({ type: 'offair', reason: 'down' }));
  await expect(page.locator('.pstate')).toHaveClass(/playing/);
});

test('on the dial OK stops and plays; stopped, it stays stopped on Home', async ({ page }) => {
  await open(page);
  await section(page, 'radio');
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'Enter');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
  await press(page, 'Enter');
  await expect(page.locator('.dial .dsub')).toContainText('Press OK to play this station.');
  expect(await sound(page)).toBe('');
  await press(page, 'Escape');
  await expect(bar(page)).toHaveClass('stopped');
  expect(await sound(page)).toBe('');
  await press(page, 'Enter', 'Enter', 'Enter');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
});

test('in a list of stations, the one that plays goes on until OK on another', async ({ page }) => {
  await open(page);
  await home(page);
  await page.evaluate(() => App.ctx.show(new App.Screens.Stations(App.ctx, App.ctx.catalog.countryByCode.IL)));
  const needle = page.locator('.dial .dname > span:first-child');
  await expect(needle).toHaveText('Alef');
  await press(page, 'ArrowRight');
  await page.waitForTimeout(600);
  expect(await sound(page)).toContain('Alef');
  await press(page, 'Enter');
  await expect(needle).toHaveText('Bet');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
  expect(await sound(page)).toContain('Bet');
});

test('a station that stops by itself says so, and Play tries again', async ({ page }) => {
  await open(page);
  await home(page);
  await page.evaluate(() => { const b = App.ctx.bar; b.onState({ type: 'offair', reason: 'down' }); });
  await expect(bar(page)).toHaveClass('gone');
  await expect(bar(page)).toContainText('Not on air right now');
  await expect(page.locator('#toast')).toHaveText('Alef stopped playing');
});

test('nobody touches the remote while browsing: the screen rests, and the first button goes back to where they were', async ({ page }) => {
  await open(page);
  await home(page);
  const at = await focused(page).textContent(), n = await played(page);
  await page.evaluate(() => { App.config.restAfter = 400; });
  await press(page, 'ArrowLeft', 'ArrowRight');
  await expect(page.locator('.rest .rname')).toHaveText('Alef');
  await page.evaluate(() => { App.config.restAfter = 60000; });
  await press(page, 'ArrowDown');
  await expect(page.locator('.rest')).toHaveCount(0);
  await expect(focused(page)).toHaveText(at);
  await expect(bar(page)).toHaveClass('playing');
  expect(await played(page)).toBe(n);
});

test('out of sight the radio is silent, and plays again on return', async ({ page }) => {
  await open(page);
  await home(page);
  const hide = (on) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  await hide(true);
  expect(await sound(page)).toBe('');
  await hide(false);
  await expect(bar(page)).toHaveClass('playing');
  expect(await sound(page)).toContain('Alef');
});

test('Daylight: the page covers the video, which is dark there', async ({ page }) => {
  await open(page);
  await home(page);
  await page.evaluate(() => App.Theme.apply('daylight'));
  const { default: sharp } = await import('sharp');
  const { channels } = await sharp(await page.screenshot({ clip: { x: 1700, y: 900, width: 60, height: 60 } })).stats();
  expect(channels[0].mean).toBeGreaterThan(200);
});

test('once stopped, a station starts again only when asked: not by a list\'s preview, on any screen', async ({ page }) => {
  await open(page, { favorites: [] });
  await section(page, 'radio');
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'y');                                           // a favorite, so it is in Favorites too
  await press(page, 'Enter');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
  await press(page, 'Escape');
  const quiet = async (where = '.pstate') => {
    await page.waitForTimeout(700);
    expect(await sound(page)).toBe('');
    await expect(page.locator('.screen:visible ' + where)).toContainText('Press OK to play this station');
  };
  await page.evaluate(() => App.ctx.bar.stop());
  await section(page, 'favorites');
  await quiet();
  await page.evaluate(() => App.ctx.show(new App.Screens.Stations(App.ctx, App.ctx.catalog.countryByCode.IL)));
  await quiet('.dsub');                                             // the station they stopped, in the radio section too
  await press(page, 'Enter', 'Enter');                              // OK: play, OK: stop
  await quiet('.dsub');
  await press(page, 'Enter');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
});

test('Signal\'s Home: the player sits beside the picture, which stays off until the radio stops', async ({ page }) => {
  await open(page, { settings: { autoPinned: 'IL', theme: 'signal' } });
  await listen(page);
  const src = await sound(page), n = await played(page);
  await section(page, 'home');
  await expect(bar(page)).toHaveClass(/playing on-stage/);
  await page.waitForTimeout(700);
  expect(await sound(page)).toBe(src);
  expect(await played(page)).toBe(n);
  await expect(page.locator('.stage .pstate')).toContainText('Radio is playing: Alef');
  await toBar(page);
  await press(page, 'Enter');
  await expect(bar(page)).toHaveClass(/stopped/);
  await expect(page.locator('.stage .pstate')).toHaveClass(/playing/);       // the silent picture is back
  await press(page, 'Enter');
  await expect(bar(page)).toHaveClass(/playing/);
  await press(page, 'ArrowDown', 'ArrowRight', 'ArrowLeft');
  await page.waitForTimeout(700);
  expect(await sound(page)).toContain('Alef');
  await press(page, 'Enter');
  await watching(page);
});

test('while a station plays on, turning the dial leaves it playing; OK changes station', async ({ page }) => {
  await open(page);
  await home(page);
  await section(page, 'radio');
  await expect(focused(page)).toHaveCount(1);
  await page.evaluate(() => App.ctx.radio.load('IL').then((cat) => App.stationsCtx(App.ctx, cat).openList('country', 'IL')));
  const line = page.locator('.dial .dsub'), needle = page.locator('.dial .dname > span:first-child');
  await expect(needle).toHaveText('Alef');
  const n = await played(page), src = await sound(page);
  await press(page, 'ArrowRight');
  await expect(needle).toHaveText('Bet');
  await expect(line).toContainText('Press OK to play this station.');
  await page.waitForTimeout(600);
  expect(await sound(page)).toBe(src);
  expect(await played(page)).toBe(n);
  await press(page, 'Enter');
  await expect(needle).toHaveText('Bet');
  await expect(page.locator('.dial')).toHaveClass(/onair/);
  await expect(line).not.toContainText('Press OK');
  expect(await sound(page)).toContain('Bet');
});

test('a stopped radio stays stopped on the dial until the person turns it', async ({ page }) => {
  await open(page);
  await listen(page);
  await page.evaluate(() => App.ctx.bar.stop());
  const n = await played(page);
  await page.evaluate(() => App.ctx.radio.load('IL').then((cat) => App.stationsCtx(App.ctx, cat).openList('country', 'IL')));
  await expect(page.locator('.dial .dsub')).toContainText('Press OK to play this station.');
  await page.waitForTimeout(600);
  expect(await played(page)).toBe(n);
  await press(page, 'ArrowRight');                                  // the person tunes on in the Radio section: that one plays
  await expect.poll(() => sound(page)).toContain('Bet');
});
