// Home: Favorites, Recent, Browse. Each channel shows once, and the focus starts where you left off.
import { test, expect, press } from './fixtures.mjs';

const focused = (page) => page.locator('.screen:visible .focused');
const titles = (page) => page.locator('.home .row h2');
const row = (page, title) => page.locator('.home .row', { has: page.locator('h2', { hasText: title }) });
const names = (page, title) => row(page, title).locator('.tile .name');
const screenTitle = (page) => page.locator('.screen:visible h1');
const played = (page) => page.evaluate(() => window.__played.slice());
const playing = (page) => expect(page.locator('.player .state')).toHaveClass(/playing/);

// Open the app as someone who has used it: what the TV remembers, unless a test changed it since.
async function open(page, saved) {
  await page.addInitScript((d) => {
    if (d && !localStorage.getItem('livetv.v1')) localStorage.setItem('livetv.v1', JSON.stringify(d));
  }, saved && Object.assign({ settings: { autoPinned: 'IL' }, pins: [{ type: 'country', id: 'IL' }] }, saved));
  await page.goto('/');
  await expect(page.locator('.home .focused')).toHaveCount(1);
}

test('first launch: the country\'s channels come first, then Browse', async ({ page }) => {
  await open(page);
  await expect(titles(page)).toHaveText(['Israel', 'Browse']);
  await expect(names(page, 'Israel')).toHaveText(['Kan 11', 'i24 News', 'Gone TV', 'See all']);
  await expect(names(page, 'Browse')).toHaveText(['Israel', 'All countries', 'All categories', 'Radio']);
  await expect(focused(page)).toContainText('Kan 11');
  await press(page, 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter');
  await expect(screenTitle(page)).toHaveText('Israel');
});

test('the first-launch row goes away once there is something of your own', async ({ page }) => {
  await open(page);
  await press(page, 'ArrowRight', 'y');                    // i24 News, a favorite
  await expect(titles(page)).toHaveText(['Favorites', 'Browse']);
  await expect(focused(page)).toContainText('i24 News');
  await press(page, 'y');                                  // and back
  await expect(titles(page)).toHaveText(['Israel', 'Browse']);
  await expect(focused(page)).toContainText('i24 News');
});

test('three rows, and no channel or country twice', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'f24.fr'], recent: ['kan.il', 'i24.il', 'tv.br'],
    pins: [{ type: 'country', id: 'IL' }, { type: 'category', id: 'news' }, { type: 'country', id: 'ZZ' }] });
  await expect(titles(page)).toHaveText(['Favorites', 'Recent', 'Browse']);
  await expect(names(page, 'Favorites')).toHaveText(['Kan 11', 'France 24']);
  await expect(names(page, 'Recent')).toHaveText(['i24 News', 'Brasil TV']);
  await expect(names(page, 'Browse')).toHaveText(['Israel', 'News', 'All countries', 'All categories', 'Radio']);
});

test('the focus starts on the channel watched last, in whichever row it is', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'f24.fr'], recent: ['i24.il', 'kan.il'] });
  await expect(row(page, 'Recent').locator('.focused')).toContainText('i24 News');
  await page.evaluate(() => { App.ctx.store.addRecent('f24.fr'); App.ctx.store.flush(); });
  await page.reload();
  await expect(row(page, 'Favorites').locator('.focused')).toContainText('France 24');
});

test('nothing watched yet: the focus starts on the first favorite', async ({ page }) => {
  await open(page, { favorites: ['f24.fr', 'kan.il'] });
  await expect(focused(page)).toContainText('France 24');
});

test('after watching from Home the focus is on the channel you ended on', async ({ page }) => {
  await open(page, { favorites: ['kan.il'] });
  await press(page, 'Enter');
  await playing(page);
  await press(page, 'PageUp');                             // on to i24 News
  await expect.poll(async () => (await played(page)).pop()).toContain('i24');
  await playing(page);
  await press(page, 'Escape', 'Escape');                   // the channel bar, then the player
  await expect(row(page, 'Recent').locator('.focused')).toContainText('i24 News');
});

test('opening the app on the last channel, Back lands on that channel', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'f24.fr'], recent: ['f24.fr'], settings: { startOn: 'last', autoPinned: 'IL' } });
  await playing(page);
  await press(page, 'Escape', 'Escape');
  await expect(page.locator('.home .focused')).toContainText('France 24');
});

test('after watching from a Browse tile the focus is still on that tile', async ({ page }) => {
  await open(page, { favorites: ['f24.fr'] });
  await press(page, 'ArrowDown', 'Enter', 'Enter');        // Israel -> Kan 11
  await playing(page);
  await press(page, 'Escape', 'Escape');
  await expect(names(page, 'Recent')).toHaveText(['Kan 11']);
  await expect(row(page, 'Browse').locator('.focused')).toContainText('Israel');
});

test('Browse opens a pinned category and both full screens', async ({ page }) => {
  await open(page, { favorites: ['f24.fr'], pins: [{ type: 'category', id: 'news' }] });
  for (const title of ['News', 'Countries', 'Categories']) {
    await press(page, title === 'News' ? 'ArrowDown' : 'ArrowRight', 'Enter');
    await expect(screenTitle(page)).toHaveText(title);
    await press(page, 'Escape');
  }
});

test('Yellow makes a recent channel a favorite and the focus goes along; again undoes it', async ({ page }) => {
  await open(page, { favorites: ['kan.il'], recent: ['i24.il', 'tv.br'] });
  await press(page, 'y');
  await expect(row(page, 'Favorites').locator('.focused')).toContainText('i24 News');
  await expect(names(page, 'Recent')).toHaveText(['Brasil TV']);
  await press(page, 'y');
  await expect(row(page, 'Recent').locator('.focused')).toContainText('i24 News');
  await expect(names(page, 'Favorites')).toHaveText(['Kan 11']);
});

test('Yellow on a Browse tile unpins it; on All it does nothing', async ({ page }) => {
  await open(page, { favorites: ['kan.il'], pins: [{ type: 'country', id: 'IL' }, { type: 'country', id: 'FR' }] });
  await press(page, 'ArrowDown', 'y');
  await expect(page.locator('#toast')).toHaveText('Unpinned Israel');
  await expect(names(page, 'Browse')).toHaveText(['France', 'All countries', 'All categories', 'Radio']);
  await expect(focused(page)).toContainText('France');
  await press(page, 'ArrowRight', 'y');
  await expect(names(page, 'Browse')).toHaveText(['France', 'All countries', 'All categories', 'Radio']);
  await expect(focused(page)).toContainText('All countries');
});

test('the hint bar says what Yellow does here', async ({ page }) => {
  await open(page, { favorites: ['kan.il'], recent: ['i24.il'] });
  const hints = page.locator('#hints');
  await expect(hints).toContainText('Favorite');
  await press(page, 'ArrowUp');
  await expect(hints).toContainText('Remove favorite');
  await press(page, 'ArrowDown', 'ArrowDown');
  await expect(hints).toContainText('Unpin');
  await expect(hints).not.toContainText(/favorite/i);
  await press(page, 'ArrowRight');
  await expect(hints).not.toContainText('Unpin');
  await expect(hints).toContainText('Edit rows');
});

test('Blue, then Left and Right put the favorites in your order, and it lasts', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'gone.xx', 'f24.fr', 'tv.br'] });   // gone.xx left the channel list
  await press(page, 'b');
  await expect(page.locator('#hints')).toContainText('Move channel');
  await press(page, 'ArrowRight', 'ArrowRight', 'ArrowRight');                 // to the end, where it stays
  await expect(names(page, 'Favorites')).toHaveText(['France 24', 'Brasil TV', 'Kan 11']);
  await expect(focused(page)).toContainText('Kan 11');
  await press(page, 'ArrowLeft', 'Enter');
  await page.reload();
  await expect(names(page, 'Favorites')).toHaveText(['France 24', 'Kan 11', 'Brasil TV']);
  expect(await page.evaluate(() => App.ctx.store.isFav('gone.xx'))).toBe(true);
});

test('Left and Right do nothing while editing another row', async ({ page }) => {
  await open(page, { recent: ['kan.il', 'i24.il'] });
  await press(page, 'b');
  await expect(page.locator('#hints')).not.toContainText('Move channel');
  await press(page, 'ArrowRight');
  await expect(names(page, 'Recent')).toHaveText(['Kan 11', 'i24 News']);
  await expect(focused(page)).toContainText('Kan 11');
  await expect(page.locator('.home .row.editing')).toHaveCount(1);
});

test('a layout saved by an older version keeps its order and what it hid', async ({ page }) => {
  await open(page, { favorites: ['kan.il'], recent: ['i24.il'],
    home: { order: ['countries', 'recent', 'pin:country:IL', 'favorites', 'categories'], hidden: ['categories', 'pin:country:IL'] } });
  await expect(titles(page)).toHaveText(['Recent', 'Favorites', 'Browse']);
  await page.evaluate(() => App.ctx.store.hideRow('favorites'));
  await page.reload();
  await expect(titles(page)).toHaveText(['Recent', 'Browse']);
});

test('with Favorites hidden, a favorite watched lately shows in Recent', async ({ page }) => {
  await open(page, { favorites: ['kan.il'], recent: ['kan.il'], home: { order: [], hidden: ['favorites'] } });
  await expect(names(page, 'Recent')).toHaveText(['Kan 11']);
});

test('resting on a channel checks its stream; passing over one does not, and nothing plays', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'tv.br', 'f24.fr'] });
  await press(page, 'ArrowRight', 'ArrowRight');
  await expect.poll(() => page.probed).toContain('https://s/f24-ok.m3u8');
  expect(page.probed).not.toContain('https://s/br-ok.m3u8');
  expect(await played(page)).toEqual([]);
});

test('all three rows fit on one screen, so moving down never scrolls', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'f24.fr'], recent: ['i24.il'] });
  const bottom = async () => { const b = await row(page, 'Browse').boundingBox(); return b.y + b.height; };
  const hints = await page.locator('#hints').boundingBox();
  expect(await bottom()).toBeLessThan(hints.y);
  await press(page, 'ArrowDown', 'ArrowDown');
  await expect(row(page, 'Browse').locator('.focused')).toHaveCount(1);
  await expect(page.locator('.home .rows-inner')).toHaveAttribute('style', /translateY\((-)?0px\)/);
});

test('the focused card touches neither its row title nor the next card, and editing moves nothing', async ({ page }) => {
  await open(page, { favorites: ['kan.il', 'f24.fr'], recent: ['i24.il', 'tv.br'], settings: { motion: 'off', autoPinned: 'IL' } });
  const RING = 8;
  for (const [title, key] of [['Recent', null], ['Favorites', 'ArrowUp']]) {
    if (key) await press(page, key);
    const card = await row(page, title).locator('.focused .art').boundingBox();
    const text = await row(page, title).locator('h2').boundingBox(), next = await row(page, title).locator('.tile .art').nth(1).boundingBox();
    expect(card.y - RING, title).toBeGreaterThanOrEqual(text.y + text.height);
    expect(card.x + card.width + RING, title).toBeLessThan(next.x);
  }
  const before = await row(page, 'Browse').boundingBox();
  await press(page, 'b');
  expect(await row(page, 'Browse').boundingBox()).toEqual(before);
});

test('every row hidden: one tile brings them all back', async ({ page }) => {
  await open(page, { home: { order: [], hidden: ['favorites', 'recent', 'browse'] } });
  await expect(focused(page)).toContainText('Show all rows');
  await press(page, 'Enter');
  await expect(titles(page)).toHaveText(['Israel', 'Browse']);
});

test('Home and Radio: the title and the hints start where the cards start, as the clock ends where they end', async ({ page }) => {
  await open(page);
  // Measured in one go, and again until it settles: Radio draws its rows anew when its stations arrive.
  const offsets = () => page.evaluate(() => {
    const screen = [...document.querySelectorAll('.screen')].find((e) => e.offsetWidth);
    const box = (e) => e.getBoundingClientRect(), card = box(screen.querySelector('.row'));
    const starts = [...screen.querySelectorAll('h1, .hero-date'), document.querySelector('#hints .hint')];
    return { width: card.width, starts: starts.map((e) => box(e).left - card.left), clock: box(document.querySelector('#clock')).right - card.right };
  });
  await expect(screenTitle(page)).toHaveText(/Good/);
  await expect.poll(offsets).toEqual({ width: 1730, starts: [0, 0, 0], clock: 0 });   // the greeting, the date, the hints
  await press(page, 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter');   // Browse: Radio
  await expect(screenTitle(page)).toHaveText('Radio');
  await expect.poll(offsets).toEqual({ width: 1730, starts: [0, 0, 0], clock: 0 });   // its title, the line below it, the hints
});
