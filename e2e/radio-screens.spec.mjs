// The Radio section, with the keyboard as the remote. Its station list is in radio.spec.mjs, how it looks in design.spec.mjs.
import { test, expect, press, station, radioBrowser } from './fixtures.mjs';

const IL = ['Alef', 'Bet', 'Gimel', 'Dalet', 'He', 'Vav', 'Zayin', 'Het', 'Tet', 'Yod'].map((n, i) => station(n, { tags: i < 2 ? 'jazz' : 'news' }));
const FR = [station('Paris', { tags: 'rock' }), station('Lyon', { tags: 'rock' })];
const answer = (url) => url.endsWith('/servers') ? [{ name: 'a1.api.radio-browser.info' }]
  : url.includes('/countries?') ? [['IL', 'Israel', 10], ['FR', 'France', 2], ['GB', 'The United Kingdom', 1]].map(([iso, name, n]) => ({ iso_3166_1: iso, name, stationcount: n }))
  : url.includes('countrycode=IL') ? IL : url.includes('countrycode=FR') ? FR : [];

const title = (page) => page.locator('.screen:visible h1');
const focused = (page) => page.locator('.screen:visible .focused');
const row = (page, name) => page.locator('.screen:visible .row', { has: page.locator('h2', { hasText: name }) });
const names = (page, name) => row(page, name).locator('.tile .name');
const now = (page) => page.locator('.dial .dname > span:first-child');   // the station under the needle
const played = (page) => page.evaluate(() => window.__played.slice());
const right = (n) => Array(n).fill('ArrowRight');
const hearing = async (page, name) => {
  await expect(page.locator('.dial')).toHaveClass(/onair/);
  await expect(now(page)).toHaveText(name);
};

let answers;
async function open(page, saved) {
  answers = answer;
  await page.addInitScript((d) => { if (d && !localStorage.getItem('livetv.v1')) localStorage.setItem('livetv.v1', JSON.stringify(d)); },
    { settings: { autoPinned: 'IL' }, pins: [{ type: 'country', id: 'IL' }], ...saved });
  const asked = await radioBrowser(page, (url) => answers(url));
  await page.goto('/');
  await expect(page.locator('.home .focused')).toHaveCount(1);
  return asked;
}
const toRadio = async (page) => {
  await page.evaluate(() => App.ctx.goSection('radio'));
  await expect(title(page)).toHaveText('Radio');
};
const toStations = async (page) => {
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, ...right(8), 'Enter');
  await expect(title(page)).toHaveAccessibleName('Israel');
};

test('the menu and Home both open Radio, which shows the country\'s stations', async ({ page }) => {
  await open(page);
  await press(page, 'ArrowDown', ...right(3));
  await expect(focused(page)).toHaveText('Radio');
  await press(page, 'Enter');
  await expect(names(page, 'Israel')).toHaveText(['Alef', 'Bet', 'Gimel', 'Dalet', 'He', 'Vav', 'Zayin', 'Het', 'See all']);
  await expect(names(page, 'Countries')).toHaveText(['Israel', 'All countries']);
  await expect(page.locator('.screen:visible .hero-date')).toHaveText('10 stations in Israel');
  await press(page, 'ArrowLeft');
  await expect(page.locator('#menu .mi.focused')).toContainText('Radio');
});

test('while the stations load, and when they don\'t come, the rest of the page works; OK tries again', async ({ page }) => {
  await open(page);
  answers = () => null;
  await toRadio(page);
  await expect(focused(page)).toContainText('Getting the stations…');
  await press(page, 'ArrowDown');
  await expect(focused(page)).toContainText('Israel');
  await page.unroute(/radio-browser\.info/);
  await page.route(/radio-browser\.info/, (r) => r.abort());
  await page.reload();
  await expect(page.locator('.home .focused')).toHaveCount(1);
  await toRadio(page);
  await expect(focused(page)).toContainText('Try again');
  await page.unroute(/radio-browser\.info/);
  await radioBrowser(page, answer);
  await press(page, 'Enter');
  await expect(focused(page)).toContainText('Alef');
});

test('played and favorite stations come first, the focus stays, and Recent on Home stays TV only', async ({ page }) => {
  await open(page, { recent: ['i24.il'] });
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'ArrowRight', 'y');
  await expect(names(page, 'Your stations')).toHaveText(['Bet']);
  await expect(row(page, 'Israel').locator('.focused')).toContainText('Bet');
  await press(page, 'ArrowRight', 'Enter');
  await hearing(page, 'Gimel');
  await press(page, 'Escape');
  await expect(names(page, 'Your stations')).toHaveText(['Bet', 'Gimel']);
  await expect(row(page, 'Israel').locator('.focused')).toContainText('Gimel');
  await press(page, 'Escape');
  await expect(names(page, 'Recent')).toHaveText(['i24 News']);
  await expect(names(page, 'Favorites')).toHaveText(['Bet']);
});

const needle = now;

test('a country is a dial: Left and Right tune, CH+ and CH- jump, and the scale has no numbers or names', async ({ page }) => {
  await open(page);
  answers = (url) => url.includes('countrycode=IL') ? Array.from({ length: 25 }, (_, i) => station(i ? 'Station ' + String.fromCharCode(65 + i) : 'Alef')) : answer(url);
  await toStations(page);
  await expect(page.locator('.dial .count')).toHaveText('25 stations');
  await expect(needle(page)).toHaveText('Alef');
  await expect(page.locator('.dial .scale')).toHaveText('');
  await press(page, 'ArrowRight');
  await expect(needle(page)).toHaveText('Station B');
  await expect(page.locator('.dlogo')).toHaveCount(5);
  await press(page, 'PageUp');
  await expect(needle(page)).toHaveText('Station L');
  await expect(page.locator('.dlogo')).toHaveCount(7);
  await press(page, 'PageDown', 'PageDown');
  await expect(needle(page)).toHaveText('Alef');
  await press(page, 'PageUp', 'PageUp', 'PageUp', 'ArrowRight');
  await expect(needle(page)).toHaveText('Station Y');
  await press(page, 'PageDown', 'PageDown', 'PageDown', 'ArrowLeft');
  await expect(page.locator('#menu .mi.focused')).toContainText('Radio');
});

test('the dial plays the station under the needle; fast turning plays only the last one', async ({ page }) => {
  await open(page);
  await toStations(page);
  await expect.poll(async () => (await played(page)).length).toBe(1);
  await press(page, ...right(4));
  await expect.poll(async () => (await played(page)).length).toBe(2);
  await page.waitForTimeout(600);
  expect((await played(page)).length).toBe(2);
  await press(page, 'Enter');
  await hearing(page, 'He');
  await press(page, 'PageUp');
  await hearing(page, 'Vav');
  await expect(needle(page)).toHaveText('Vav');                   // one screen: nothing to come back from
  await press(page, 'y');
  await expect(page.locator('.dial .dname .icon')).toHaveCount(1);
  await press(page, 'Escape');
  await expect(names(page, 'Your stations')).toContainText(['Vav']);
  expect(await page.evaluate(() => document.getElementById('video').paused)).toBe(false);   // it plays on
});

test('genres are bands above the dial: Up, then Left and Right; the station stays when it has the genre', async ({ page }) => {
  await open(page);
  await toStations(page);
  await expect(page.locator('.band')).toHaveText(['All', 'News and talk', 'Jazz and soul']);
  await press(page, 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowRight');
  await expect(page.locator('.band.on')).toHaveText('Jazz and soul');
  await expect(page.locator('.dial .count')).toHaveText('2 stations');
  await expect(needle(page)).toHaveText('Bet');
  await expect(page.locator('.dial .dsub')).toContainText('Jazz and soul');
  await press(page, 'ArrowDown', 'ArrowLeft', 'Enter');
  await hearing(page, 'Alef');
  await press(page, 'PageUp', 'PageUp');
  await hearing(page, 'Alef');                                    // two stations in the genre: round and back
  await expect(page.locator('.band.on')).toHaveText('Jazz and soul');
});

test('opening the dial draws it first: the stream starts a moment later', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { App.config.openDelay = 60000; });
  await toStations(page);
  await page.waitForTimeout(600);
  expect(await played(page)).toEqual([]);
  await expect(page.locator('.dlogo')).toHaveCount(4);              // the sides follow the middle one
  await press(page, 'ArrowRight');                                  // turning doesn't wait that long
  await expect.poll(async () => (await played(page)).length).toBe(1);
});

test('more genres than fit: the row of genres slides to the chosen one', async ({ page }) => {
  await open(page);
  const tags = ['news', 'pop', 'rock', 'jazz', 'classical', 'house', 'oldies', 'sport', 'religious', 'country', 'hiphop', 'kids', 'folk', 'latin', 'ambient', 'culture'];
  answers = (url) => url.includes('countrycode=IL') ? tags.map((t, i) => station(i ? 'With ' + t : 'Alef', { tags: t })) : answer(url);
  await toStations(page);
  const n = await page.locator('.band').count(), last = page.locator('.band').nth(n - 1);
  expect(n).toBeGreaterThan(8);   // more than the row holds
  await press(page, 'ArrowUp', ...right(n - 1));
  await expect(last).toHaveClass(/on/);
  await expect.poll(async () => { const b = await last.boundingBox(); return b.x + b.width; }).toBeLessThanOrEqual(1890);
  await press(page, ...Array(n - 1).fill('ArrowLeft'));
  await expect.poll(async () => Math.round((await page.locator('.band').first().boundingBox()).x)).toBe(160);
});

test('the dial works with a pointer', async ({ page }) => {
  await open(page);
  await toStations(page);
  await page.locator('.dlogo.p2').click();
  await expect(needle(page)).toHaveText('Gimel');
  await page.locator('.dlogo.p1').click();
  await expect(needle(page)).toHaveText('Dalet');
  await page.locator('.band', { hasText: 'Jazz' }).click();
  await expect(needle(page)).toHaveText('Alef');
  await page.locator('.dlogo.p0').click();
  await hearing(page, 'Alef');
});

test('a station that fails says so on the dial, and it still turns', async ({ page }) => {
  await open(page);
  answers = (url) => url.includes('countrycode=IL') ? [IL[0], station('Gone', { url_resolved: 'https://s/gone-dead.mp3' }), IL[1]] : answer(url);
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, ...right(3), 'Enter', 'ArrowRight');
  await expect(needle(page)).toHaveText('Gone');
  await expect(page.locator('.dial .dsub')).toContainText(/off-air/i, { timeout: 10000 });
  await press(page, 'ArrowRight');
  await expect(needle(page)).toHaveText('Bet');
  await expect(page.locator('.dial .dsub')).not.toContainText(/off-air/i);
});

test('the flag stands beside the name in the previews, and the country\'s name only without it', async ({ page }) => {
  await open(page);
  const flag = page.locator('.screen:visible .flag'), inWords = page.locator('.screen:visible .flag-name');
  await page.route('https://flagcdn.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="4"/>' }));
  await page.evaluate(() => App.ctx.openList('category', 'news'));
  await expect(page.locator('.preview-info .title .flag')).toHaveCount(1);
  await expect(page.locator('.preview-info')).not.toContainText('Israel');
  await press(page, 'Escape');
  await toStations(page);
  await page.evaluate(() => App.ctx.play(App.ctx.radio.current.data.channels, 0));   // a dial with no country in its title
  await expect(title(page)).toHaveText('Radio');
  await expect(page.locator('.screen:visible .dname .flag')).toHaveCount(1);
  await expect(inWords).toHaveCount(0);
  await flag.evaluate((f) => f.onerror());
  await expect(inWords).toHaveText('Israel');
});

test('a flag fills its circle or its card edge to edge: on Home, on Radio, in Countries and in search', async ({ page }) => {
  await open(page);
  await page.route('https://flagcdn.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="4"/>' }));
  const fills = (where, shape) => expect.poll(() => page.locator(`.screen:visible ${where} .art:has(img)`).evaluateAll((arts) => arts.map((art) => {
    const img = art.querySelector('img'), css = getComputedStyle(img), from = img.offsetParent === art ? { offsetLeft: 0, offsetTop: 0 } : art;
    return [getComputedStyle(art).borderTopLeftRadius, img.offsetLeft - from.offsetLeft, img.offsetTop - from.offsetTop,   // layout sizes: a focused tile is scaled
      img.offsetWidth - art.clientWidth, img.offsetHeight - art.clientHeight, css.borderTopLeftRadius, css.boxShadow].join(' ');
  }).filter((v, i, all) => all.indexOf(v) === i)), { message: where, timeout: 5000 }).toEqual([shape + ' 0 0 0 0 0px none']);
  await page.evaluate(() => { App.ctx.store.togglePin('country', 'FR'); App.ctx.goSection('countries'); });
  await fills('.tile.country', '8px');
  await page.evaluate(() => App.ctx.goSection('home'));
  await fills('.tile.round', '50%');
  await toRadio(page);
  await fills('.tile.round', '50%');
  await page.evaluate(() => App.ctx.goSection('search'));
  await page.locator('.search-input').fill('fra');
  await fills('.found .tile.country', '50%');
});

test('page titles show a country as its flag, and its name only when the flag cannot be had', async ({ page }) => {
  await open(page);
  await page.route('https://flagcdn.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="4"/>' }));
  const flag = title(page).locator('img'), is = async (words, alt) => {
    await expect(title(page)).toHaveText(words);
    await expect(flag).toHaveAttribute('alt', alt);
    await expect(flag).toHaveAttribute('src', /flagcdn/);
  };
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await is('', 'Israel');
  await flag.evaluate((f) => f.onerror());
  await expect(title(page)).toHaveText('Israel');
  await expect(flag).toHaveCount(0);
  await page.evaluate(() => App.ctx.openList('category', 'news', 'FR'));
  await is('News', 'France');
  const word = await title(page).locator('span').boundingBox(), box = await flag.boundingBox();
  expect(box.x - word.x - word.width).toBe(24);
  await flag.evaluate((f) => f.onerror());
  await expect(title(page)).toHaveText('News · France');
  await press(page, 'Escape', 'Escape');

  await page.evaluate(() => App.ctx.show(new App.Screens.Stations(App.ctx, App.ctx.catalog.countryByCode.FR)));
  await expect(page.locator('.dial')).toBeVisible();
  await is('', 'France');
  await press(page, 'Escape');
  await toRadio(page);                                     // a station from the country's row: the same title on its dial
  await names(page, 'Israel').first().click();
  await expect(page.locator('.dial')).toBeVisible();
  await is('', 'Israel');
});

test('a page with a flag in its title does not repeat that flag below it', async ({ page }) => {
  await open(page);
  await page.route('https://flagcdn.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="4"/>' }));
  const flags = page.locator('.screen:visible img[src*="flagcdn"]'), once = async (name) => {
    await expect(title(page).locator('img')).toHaveAttribute('alt', name);
    await expect(flags).toHaveCount(1);
  };
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await expect(page.locator('.preview-info .title')).toHaveText('Kan 11');
  await once('Israel');
  await press(page, 'ArrowDown');
  await expect(page.locator('.preview-info .title')).toHaveText('i24 News');
  await once('Israel');
  await title(page).locator('img').evaluate((f) => f.onerror());   // in words, it is not repeated either
  await expect(page.locator('.preview-info')).not.toContainText('Israel');
  await expect(flags).toHaveCount(0);
  await press(page, 'Escape');
  await page.evaluate(() => App.ctx.openList('category', 'news', 'FR'));
  await expect(page.locator('.preview-info .title')).toHaveText('France 24');
  await once('France');
  await press(page, 'Escape');
  await toStations(page);
  await expect(now(page)).toHaveText('Alef');
  await once('Israel');
  await press(page, 'Escape');
  await press(page, 'ArrowLeft', 'Enter');                 // a station in the country's row on Radio
  await expect(page.locator('.dial')).toBeVisible();
  await once('Israel');
});

test('another country: from All countries, and then it is on the page', async ({ page }) => {
  await open(page);
  await toRadio(page);
  await press(page, 'ArrowDown', 'ArrowRight', 'Enter');
  await expect(title(page)).toHaveText('Radio by country');
  await expect(page.locator('.screen:visible .tile .name', { hasText: 'United Kingdom' })).toHaveCount(1);
  await press(page, 'ArrowDown', 'Enter');
  await expect(title(page)).toHaveText('France');
  await expect(page.locator('.dial .count')).toHaveText('2 stations');
  await press(page, 'Escape', 'Escape');
  await expect(names(page, 'Countries')).toHaveText(['Israel', 'France', 'All countries']);
});

test('a country without stations says so', async ({ page }) => {
  await open(page);
  await page.evaluate(() => App.ctx.show(new App.Screens.Stations(App.ctx, App.ctx.catalog.countryByCode.DE)));
  await expect(page.locator('.waiting')).toContainText('No stations here.');
  await press(page, 'Escape');
  await expect(page.locator('.home .focused')).toHaveCount(1);
});

test('with a silent or no preview, a station plays only on OK', async ({ page }) => {
  await open(page, { settings: { autoPinned: 'IL', preview: 'silent' } });
  await toStations(page);
  await press(page, 'ArrowRight');
  await page.waitForTimeout(600);
  expect(await played(page)).toEqual([]);
  await press(page, 'Enter');
  await hearing(page, 'Bet');
  expect(await page.evaluate(() => document.getElementById('video').muted)).toBe(false);
});

test('a station is played on the dial itself: OK plays and stops it, Back leaves it playing', async ({ page }) => {
  await open(page);
  await toStations(page);
  await expect(page.locator('#hints')).toContainText('Play');
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  await expect(page.locator('.dial .dsub')).toContainText('On air');
  await expect(page.locator('.player')).toHaveCount(0);
  await press(page, 'Enter');
  await expect(page.locator('.dial')).not.toHaveClass(/onair/);
  await expect(page.locator('.dial .dsub')).toContainText('Press OK to play this station.');
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  await press(page, 'Escape');
  await expect(title(page)).toHaveText('Radio');
  await expect(page.locator('#radiobar')).toHaveClass('playing');
});

test('a station opened from the page is on a dial of that list, playing: CH+ changes station, digits do nothing', async ({ page }) => {
  await open(page);
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'ArrowRight', 'Enter');
  await hearing(page, 'Bet');
  await expect(page.locator('.dial .count')).toHaveText('10 stations');
  await press(page, '5');
  await page.waitForTimeout(300);
  await expect(page.locator('#toast.show')).toHaveCount(0);
  await press(page, 'PageUp');
  await hearing(page, 'Gimel');
  await press(page, 'PageDown');
  await hearing(page, 'Bet');
  await press(page, 'Escape');
  await expect(row(page, 'Israel').locator('.focused')).toContainText('Bet');
});

test('CH+ and CH- stay in one kind: from a list with both, TV goes to TV and radio to radio', async ({ page }) => {
  await open(page);
  await page.evaluate(() => App.ctx.radio.load('IL').then((cat) => {
    const s = App.ctx.store, all = cat.data.channels, tv = App.ctx.catalog.data.channels;
    [all[0], tv[0], all[1], tv[3]].forEach((ch) => s.toggleFav(ch));
  }));
  const order = await page.evaluate(() => App.ctx.catalog.listFor('favorites').map((c) => c.n));
  const start = async (name) => {
    await page.evaluate(() => App.ctx.goSection('favorites'));
    await expect(focused(page)).toHaveCount(1);
    await press(page, ...Array(order.indexOf(name)).fill('ArrowDown'), 'Enter');
  };
  await start('Alef');
  await hearing(page, 'Alef');
  await press(page, 'PageUp');
  await hearing(page, 'Bet');
  await press(page, 'Escape');
  await expect(focused(page)).toContainText('Bet');              // the list follows, by its own numbering
  await start('Kan 11');
  await expect(page.locator('.player:not(.radio) .state')).toHaveClass(/playing/);
  await press(page, 'PageUp', 'PageUp');
  await page.waitForTimeout(1200);
  await expect(page.locator('.dial')).toHaveCount(0);
  expect((await played(page)).slice(-1)[0]).toMatch(/kan|f24/);
});

test('a station that is off-air says so on the dial: OK tries again, Right moves on', async ({ page }) => {
  await open(page);
  answers = (url) => url.includes('countrycode=IL') ? [station('Gone', { url_resolved: 'https://s/gone-dead.mp3' }), IL[0]] : answer(url);
  await toRadio(page);
  await expect(focused(page)).toContainText('Gone');
  await press(page, 'Enter');
  await expect(page.locator('.dial .dsub')).toContainText('Not on air right now. Press OK to try again.', { timeout: 10000 });
  await press(page, 'ArrowRight', 'Enter');
  await hearing(page, 'Alef');
});

const dancing = (page, where) => page.locator(where).evaluateAll((bars) => bars.filter((b) => getComputedStyle(b).animationName !== 'none').length);

test('bars dance on the scale whenever a station is heard, stop with the sound, and rest with the screen', async ({ page }) => {
  await open(page);
  await toStations(page);
  const bars = '.dial .scale .eq b';
  await expect(page.locator('.dial .scale .eq i').first()).toBeAttached();
  await expect.poll(() => dancing(page, bars)).toBeGreaterThan(0);  // tuned to, without OK: it is heard
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  const layers = await dancing(page, bars);
  expect(layers).toBeGreaterThan(5);
  expect(layers).toBeLessThan(16);                                 // each one is a layer that a slow TV draws
  await press(page, 'ArrowRight');                                 // another station under the needle: the first plays on
  await expect(page.locator('.dial .dsub')).toContainText('Press OK to play');
  expect(await dancing(page, bars)).toBe(layers);
  await press(page, 'ArrowLeft');
  await expect.poll(() => dancing(page, bars)).toBe(layers);
  await page.evaluate(() => { App.config.restAfter = 300; });
  await press(page, 'ArrowUp');
  await expect(page.locator('.rest')).toHaveCount(1);
  expect(await dancing(page, bars)).toBe(0);
  await page.evaluate(() => { App.config.restAfter = 60000; });
  await press(page, 'ArrowUp');
  await expect.poll(() => dancing(page, bars)).toBe(layers);
  await press(page, 'ArrowDown', 'Enter');
  await expect.poll(() => dancing(page, bars)).toBe(0);
});

test('no sound, no bars: with silent previews the scale stays still until OK', async ({ page }) => {
  await open(page, { settings: { autoPinned: 'IL', preview: 'silent' } });
  await toStations(page);
  await page.waitForTimeout(600);
  expect(await dancing(page, '.eq b')).toBe(0);
  await press(page, 'Enter');
  await expect.poll(() => dancing(page, '.eq b')).toBeGreaterThan(0);
});

test('the player on Home has bars above the name, which keeps its room; Animations off holds all bars still', async ({ page }) => {
  await open(page);
  await toStations(page);
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  await press(page, 'Escape', 'Escape');
  await expect(page.locator('#radiobar.playing')).toBeVisible();
  expect(await dancing(page, '#radiobar .waves i')).toBe(5);
  expect(await page.locator('#radiobar .waves i').evaluateAll((all) => all.map((b) => getComputedStyle(b).animationIterationCount))).toEqual(Array(5).fill('infinite'));
  const name = await page.locator('#radiobar .rb-name').boundingBox(), bars = await page.locator('#radiobar .waves').boundingBox();
  expect(bars.height).toBeGreaterThan(24);
  expect(bars.y + bars.height).toBeLessThanOrEqual(name.y + 1);
  await page.evaluate(() => { App.ctx.store.setChoice('motion', 'off'); });
  await expect(page.locator('body')).toHaveClass(/still/, { timeout: 10000 });
  await page.evaluate(() => { App.ctx.openRadio(); });
  await hearing(page, 'Alef');
  expect(await dancing(page, '.waves i, .eq b')).toBe(0);
});

test('the screen rests when nobody touches the remote; the first button only wakes it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { App.config.restAfter = 300; });
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'Enter');
  await expect(page.locator('.rest .rname')).toHaveText('Alef');
  await expect(page.locator('#clock')).toBeHidden();
  const before = await played(page);
  await page.evaluate(() => { App.config.restAfter = 60000; });
  await press(page, 'PageUp');
  await expect(page.locator('.rest')).toHaveCount(0);
  await expect(page.locator('#clock')).toBeVisible();
  await hearing(page, 'Alef');
  expect(await played(page)).toEqual(before);
});

test('the resting screen moves every minute', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'Enter');
  await expect(now(page)).toHaveText('Alef');
  await page.clock.runFor(125000);
  const at = () => page.locator('.rest').evaluate((e) => e.style.left + ' ' + e.style.top);
  const was = await at();
  await page.clock.runFor(65000);
  expect(await at()).not.toBe(was);
});

test('Daylight: the dial is light, as there is no picture; the resting screen is dark', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { App.Theme.apply('daylight'); App.config.restAfter = 1500; });
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  const light = (where) => page.locator(where).evaluate((e) => Number(/\d+/.exec(getComputedStyle(e).backgroundColor)[0]));
  expect(await light('.screen.dial')).toBeGreaterThan(200);
  await expect(page.locator('.rest')).toBeVisible();
  expect(await light('.rest-cover')).toBeLessThan(40);
});

test('white logos show: every station logo sits on the grey that shows white and dark ones', async ({ page }) => {
  await open(page);
  const favicon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><circle cx="150" cy="150" r="90" fill="#fff"/></svg>');
  answers = (url) => url.includes('countrycode=IL') ? IL.map((s) => ({ ...s, favicon })) : answer(url);
  const behind = async (where) => {
    const plate = page.locator(where + ' .sq.has-logo').first();
    await expect(plate).toBeVisible();
    expect(await plate.evaluate((e) => [getComputedStyle(e).backgroundImage, getComputedStyle(e).backgroundColor]), where).toEqual(['none', 'rgb(154, 157, 163)']);
  };
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await behind('.home .tile.focused');
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  await behind('.dlogo.p0');
  await press(page, 'Escape');
  await press(page, ...right(8), 'Enter');
  await behind('.dlogo.p0');
  await press(page, 'y');
  await page.evaluate(() => App.ctx.goSection('favorites'));
  await behind('.grow.focused');
  await behind('.pstate');
});

const toSearch = async (page, text) => {
  await page.evaluate(() => App.ctx.goSection('search'));
  await page.keyboard.type(text);
  await page.waitForTimeout(450);
};
const sides = (page) => page.locator('.screen:visible .side');

test('Search: Right changes between TV and radio, and radio is asked for only then', async ({ page }) => {
  const asked = await open(page);
  await toSearch(page, 'a');
  await expect(sides(page)).toHaveText([/^TV · \d$/, 'Radio in Israel']);
  expect(asked).toEqual([]);
  await sides(page).nth(1).click();
  await expect(sides(page).nth(1)).toHaveText(/Radio in Israel · 4/);
  await expect(focused(page)).toHaveCount(1);
  while (!(await page.locator('.search.in-list').count())) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await hearing(page, 'Alef');
  await press(page, 'Escape', 'ArrowRight');
  await expect(sides(page).nth(0)).toHaveClass(/on/);
});

test('Search: with nothing on TV, Down searches radio, without opening the TV\'s keyboard again', async ({ page }) => {
  await open(page);
  let go;
  const wait = new Promise((r) => { go = r; });
  await page.route(/countrycode=IL/, async (r) => { await wait; await r.fulfill({ json: IL, headers: { 'Access-Control-Allow-Origin': '*' } }); });
  await toSearch(page, 'gimel');
  await expect(page.locator('.screen:visible .empty')).toContainText('Press Down to search radio');
  await press(page, 'ArrowDown');
  await expect(page.locator('.side.focused')).toHaveText('Radio in Israel');
  expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('INPUT');
  go();
  await expect(focused(page)).toContainText('Gimel');
});

test('Search opens on radio when coming from Radio, and a side with nothing gives way to the other', async ({ page }) => {
  await open(page);
  await toRadio(page);
  await expect(focused(page)).toContainText('Alef');
  await toSearch(page, 'gimel');
  await expect(sides(page).nth(1)).toHaveClass(/on/);
  await page.locator('.search-input').fill('kan');
  await expect(sides(page).nth(0)).toHaveClass(/on/);
  await expect(page.locator('.screen:visible .grow')).toContainText(['Kan 11']);
  await page.locator('.search-input').fill('gimel');
  await expect(sides(page).nth(1)).toHaveClass(/on/);
});

test('Signal\'s Home, which has no side menu, leads to Radio and never plays a station in silence', async ({ page }) => {
  await open(page, { settings: { autoPinned: 'IL', theme: 'signal' } });
  await page.evaluate(() => App.ctx.radio.load('IL').then((cat) => App.ctx.store.toggleFav(cat.data.channels[0])));
  await page.evaluate(() => { App.ctx.goSection('countries'); App.ctx.goSection('home'); });
  await expect(page.locator('.stage-channels .focused')).toHaveCount(1);
  await press(page, 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft');
  await expect(page.locator('.stage-info')).toContainText('Alef');
  await page.waitForTimeout(600);
  expect((await played(page)).filter((u) => u.includes('Alef'))).toEqual([]);
  await page.locator('.stage-links .tile', { hasText: 'Radio' }).click();
  await expect(title(page)).toHaveText('Radio');
});
