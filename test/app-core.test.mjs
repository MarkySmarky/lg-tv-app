import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, memoryStorage } from './load-browser.mjs';

const App = loadApp(['keys.js', 'nav.js', 'store.js', 'catalog.js', 'format.js'], { platform: 'lg' });
// Values from the sandbox have its own Array/Object prototypes: compare as plain JSON.
// The app writes watching history a moment later (a timer); these tests have no timers, so unless
// a test passes its own, the store writes at once.
const LaterStore = App.Store;
App.Store = function (storage, now, defer) { return new LaterStore(storage, now, defer || ((fn) => fn())); };
const same = (actual, expected, msg) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg);

// ---------- keys ----------
test('remote keys map to actions', () => {
  const a = (keyCode, inInput) => App.Keys.actionFor({ keyCode }, inInput);
  assert.equal(a(461), 'back');
  assert.equal(a(33), 'chup');
  assert.equal(a(34), 'chdown');
  assert.equal(a(405), 'fav');
  assert.equal(a(65), null);
});

test('every brand: arrows and OK are shared, and its own keys map through', () => {
  for (const platform of ['lg', 'samsung', 'browser']) {
    const A = loadApp(['keys.js'], { platform });
    assert.equal(A.Keys.actionFor({ keyCode: 37 }), 'left', platform);
    assert.equal(A.Keys.actionFor({ keyCode: 13 }), 'ok', platform);
    const [code, action] = Object.entries(A.Platform.keys)[0];
    assert.equal(A.Keys.actionFor({ keyCode: Number(code) }), action, platform);
  }
});

test('desktop: typing y or b in the search box types letters (not favorite/blue)', () => {
  const A = loadApp(['keys.js'], { platform: 'browser' });
  assert.equal(A.Keys.actionFor({ keyCode: 89 }, true), null);
  assert.equal(A.Keys.actionFor({ keyCode: 66 }, true), null);
  assert.equal(A.Keys.actionFor({ keyCode: 89 }), 'fav');
});

test('typing in a text field only lets up/down/ok/back escape', () => {
  const a = (keyCode) => App.Keys.actionFor({ keyCode }, true);
  assert.equal(a(89), null, "'y' is a letter while typing");
  assert.equal(a(37), null, 'left moves the text cursor');
  assert.equal(a(40), 'down');
  assert.equal(a(13), 'ok');
});

// ---------- grid navigation (10 items, 4 columns) ----------
// 0 1 2 3
// 4 5 6 7
// 8 9
test('gridMove handles edges and a short last row', () => {
  const g = (i, d) => App.Nav.gridMove(i, 10, 4, d);
  assert.equal(g(0, 'left'), -1);
  assert.equal(g(0, 'up'), -1);
  assert.equal(g(3, 'right'), -1);
  assert.equal(g(9, 'right'), -1);
  assert.equal(g(5, 'down'), 9);
  assert.equal(g(7, 'down'), 9, 'down into a short last row clamps to last item');
  assert.equal(g(9, 'down'), -1);
  assert.equal(g(9, 'up'), 5);
  assert.equal(App.Nav.gridMove(0, 0, 4, 'down'), -1, 'empty grid');
});

// ---------- rows navigation ----------
test('rowsMove skips empty rows and remembers column per row', () => {
  const lengths = [1, 0, 5, 3];
  const mem = [0, 0, 4, 1];
  same(App.Nav.rowsMove({ r: 0, c: 0 }, lengths, mem, 'down'), { r: 2, c: 4 });
  same(App.Nav.rowsMove({ r: 2, c: 4 }, lengths, mem, 'down'), { r: 3, c: 1 });
  same(App.Nav.rowsMove({ r: 2, c: 4 }, lengths, mem, 'up'), { r: 0, c: 0 });
  assert.equal(App.Nav.rowsMove({ r: 3, c: 1 }, lengths, mem, 'down'), null);
  assert.equal(App.Nav.rowsMove({ r: 2, c: 4 }, lengths, mem, 'right'), null);
  same(App.Nav.rowsMove({ r: 2, c: 4 }, lengths, mem, 'left'), { r: 2, c: 3 });
});

// ---------- store ----------
test('favorites and pins toggle and persist', () => {
  const storage = memoryStorage();
  const s = new App.Store(storage);
  assert.equal(s.toggleFav('a'), true);
  assert.equal(s.toggleFav('b'), true);
  assert.equal(s.togglePin('country', 'IL'), true);
  const s2 = new App.Store(storage);
  same(s2.favorites(), ['a', 'b']);
  assert.equal(s2.isPinned('country', 'IL'), true);
  assert.equal(s2.isPinned('category', 'IL'), false);
  assert.equal(s2.toggleFav('a'), false);
  assert.equal(s2.togglePin('country', 'IL'), false);
  same(new App.Store(storage).favorites(), ['b']);
});

test('the TV\'s country is pinned once: an unpin lasts, a new country is pinned too', () => {
  const storage = memoryStorage();
  new App.Store(storage).autoPin('IL');
  let s = new App.Store(storage);
  same(s.pins(), [{ type: 'country', id: 'IL' }]);
  s.togglePin('country', 'IL');                            // the person unpins it
  s = new App.Store(storage);
  s.autoPin('IL');
  same(s.pins(), []);
  s.togglePin('country', 'DE');                            // already pinned by hand: stays pinned
  s.autoPin('DE');
  same(s.pins(), [{ type: 'country', id: 'DE' }]);
});

test('recent is most-recent-first, de-duplicated and capped', () => {
  const s = new App.Store(memoryStorage());
  for (let i = 0; i < 15; i++) s.addRecent('c' + i);
  s.addRecent('c5');
  const r = s.recent();
  assert.equal(r.length, 12);
  assert.equal(r[0], 'c5');
  assert.equal(r.filter((x) => x === 'c5').length, 1);
});

test('failed channels expire after 3 days', () => {
  let now = 1_000_000;
  const s = new App.Store(memoryStorage(), () => now);
  s.markFailed('x');
  assert.equal(s.isFailed('x'), true);
  now += 3 * 24 * 3600 * 1000 + 1;
  assert.equal(s.isFailed('x'), false);
  s.markFailed('y');
  s.clearFailed('y');
  assert.equal(s.isFailed('y'), false);
});

test('corrupt storage does not crash the app', () => {
  const s = new App.Store(memoryStorage({ 'livetv.v1': '{not json' }));
  same(s.favorites(), []);
});

// ---------- catalog ----------
const data = {
  updated: 'x',
  countries: [
    { code: 'IL', name: 'Israel', flag: '', count: 2 },
    { code: 'US', name: 'United States', flag: '', count: 3 },
  ],
  categories: [{ id: 'news', name: 'News', count: 3 }],
  channels: [
    { id: 'i24.il', n: 'i24 News', c: 'IL', k: ['news'], l: '', s: [{ u: 'https://a', q: '' }] },
    { id: 'kan.il', n: 'Kan 11', c: 'IL', k: ['news'], l: '', s: [{ u: 'https://b', q: '' }] },
    { id: 'abc.us', n: 'ABC News', c: 'US', k: ['news'], l: '', s: [{ u: 'https://c', q: '' }] },
    { id: 'kids.us', n: 'Kidz', c: 'US', k: [], l: '', s: [{ u: 'https://d', q: '' }] },
    { id: 'news12.us', n: 'News 12', c: 'US', k: [], l: '', s: [{ u: 'https://e', q: '' }] },
  ],
};

test('country lists keep their fixed order; categories put failed channels last', () => {
  const store = new App.Store(memoryStorage());
  const cat = new App.Catalog(data, store);
  store.markFailed('i24.il');
  same(cat.listFor('country', 'IL').map((c) => c.id), ['i24.il', 'kan.il']);
  same(cat.listFor('category', 'news').map((c) => c.id), ['abc.us', 'kan.il', 'i24.il']);
  same(cat.listFor('country', 'ZZ'), []);
});

test('categories narrowed to one country', () => {
  const store = new App.Store(memoryStorage());
  const cat = new App.Catalog(data, store);
  same(cat.categoriesIn('US'), [{ id: 'news', name: 'News', count: 1 }]);
  same(cat.categoriesIn('ZZ'), []);
  assert.equal(cat.categoriesIn(null), data.categories);
  same(cat.listFor('category', 'news', 'IL').map((c) => c.id), ['i24.il', 'kan.il']);
  assert.equal(cat.titleFor('category', 'news', 'IL'), 'News · Israel');
  assert.equal(cat.titleFor('category', 'news'), 'News');
});

test('countries narrowed to one category', () => {
  const cat = new App.Catalog(data, new App.Store(memoryStorage()));
  assert.equal(cat.countriesIn(null), data.countries);
  same(cat.countriesIn('news').map((c) => [c.code, c.count]), [['IL', 2], ['US', 1]]);
  same(cat.countriesIn('nope'), []);
  const s = cat.countrySections('US', 'news');
  same(s.mine.map((c) => [c.code, c.count]), [['US', 1]]);
  same(s.az.map((c) => c.code), ['IL', 'US']);
});

test('category lists put the local country first, the rest A-Z', () => {
  const cat = new App.Catalog(data, new App.Store(memoryStorage()));
  cat.local = 'IL';
  same(cat.listFor('category', 'news').map((c) => c.id), ['i24.il', 'kan.il', 'abc.us']);
  cat.local = 'US';
  same(cat.listFor('category', 'news').map((c) => c.id), ['abc.us', 'i24.il', 'kan.il']);
});

test('the chosen country is kept; anything but a two-letter code is ignored', () => {
  const storage = memoryStorage();
  const s = new App.Store(storage);
  assert.equal(s.country(), '');
  s.setCountry('US');
  assert.equal(new App.Store(storage).country(), 'US');
  s.setCountry('<b>');
  assert.equal(s.country(), '');
});

test('favorites list skips ids that vanished from the catalog', () => {
  const store = new App.Store(memoryStorage());
  store.toggleFav('kan.il');
  store.toggleFav('gone.xx');
  const cat = new App.Catalog(data, store);
  same(cat.listFor('favorites').map((c) => c.id), ['kan.il']);
});

test('search ranks prefix matches first and is case-insensitive', () => {
  const cat = new App.Catalog(data, new App.Store(memoryStorage()));
  same(cat.search('NEWS').map((c) => c.id), ['news12.us', 'i24.il', 'abc.us']);
  same(cat.search('  '), []);
});

test("search finds a channel by its other names, after the channels whose own name matches, and once", () => {
  const ch = (id, n, an) => Object.assign({ id, n, c: 'IL', k: [], l: '', s: [] }, an && { an });
  const cat = new App.Catalog({ countries: [], categories: [], channels: [
    ch('c24', 'Channel 24', ['ערוץ 24', 'Keshet 12']), ch('hd', 'My Keshet 12'), ch('k12', 'Keshet 12', ['קשת 12', 'Keshet 12 HD']), ch('kan', 'Kan 11'),
  ] }, new App.Store(memoryStorage()));
  const ids = (q) => cat.searchAll(q).channels.map((c) => c.id);
  same(ids('קשת'), ['k12']);
  same(ids('24'), ['c24']);
  same(ids('KESHET'), ['k12', 'hd', 'c24']);
});

test('isValidCatalog rejects empty/broken data', () => {
  assert.equal(App.isValidCatalog(data), true);
  assert.equal(App.isValidCatalog(null), false);
  assert.equal(App.isValidCatalog({ channels: [] }), false);
});

// ---------- redesign helpers ----------
test('letterJump moves between letter groups', () => {
  const names = ['Albania', 'Austria', 'Belgium', 'Brazil', 'Chile'];
  assert.equal(App.Nav.letterJump(names, 0, 'next'), 2);
  assert.equal(App.Nav.letterJump(names, 3, 'next'), 4);
  assert.equal(App.Nav.letterJump(names, 4, 'next'), 4);
  assert.equal(App.Nav.letterJump(names, 4, 'prev'), 2);
  assert.equal(App.Nav.letterJump(names, 1, 'prev'), 0);
  assert.equal(App.Nav.letterJump(names, 0, 'prev'), 0);
});

test('countrySections puts mine first and lists all A–Z', () => {
  const store = new App.Store(memoryStorage());
  store.togglePin('country', 'US');
  store.togglePin('category', 'news');
  store.togglePin('country', 'IL');
  store.togglePin('country', 'ZZ'); // no longer in the catalog: skipped
  const cat = new App.Catalog(data, store);
  const s = cat.countrySections('IL');
  same(s.mine.map((c) => c.code), ['IL', 'US']);
  same(s.az.map((c) => c.name), ['Israel', 'United States']);
  same(cat.countrySections('').mine.map((c) => c.code), ['US', 'IL']);
});

test('searchAll finds countries, categories and channels', () => {
  const cat = new App.Catalog(data, new App.Store(memoryStorage()));
  const r = cat.searchAll('is');
  same(r.countries.map((c) => c.code), ['IL']);
  same(cat.searchAll('STATES').countries.map((c) => c.code), ['US']);
  const n = cat.searchAll('new');
  same(n.categories.map((c) => c.id), ['news']);
  same(n.channels.map((c) => c.id), ['news12.us', 'i24.il', 'abc.us']);
  same(cat.searchAll(' '), { countries: [], categories: [], channels: [] });
});

test('part of the day follows the sun: early sunsets in winter, late ones in summer, either hemisphere', () => {
  const was = process.env.TZ;
  const at = (tz, month, times) => { process.env.TZ = tz;
    return times.map((t) => App.Format.dayPart(new Date(2026, month - 1, 21, ...t.split(':').map(Number)))).join(' '); };
  try {
    assert.equal(at('Europe/Rome', 12, ['3:00', '5:30', '7:00', '9:00', '12:00', '14:30', '16:30', '18:00', '21:59', '22:00', '0:00']),
      'night earlybird dawn morning midday afternoon sunset evening evening night night');
    assert.equal(at('Europe/Rome', 6, ['4:30', '6:00', '9:00', '13:00', '16:30', '19:30', '21:00', '23:00']),
      'earlybird dawn morning midday afternoon sunset evening night');
    assert.equal(at('Australia/Sydney', 12, ['16:30', '19:30']), 'afternoon sunset');
    assert.equal(at('Australia/Sydney', 6, ['16:30', '19:30']), 'sunset evening');
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test('greeting by hour', () => {
  assert.equal(App.Format.greeting(7), 'Good morning');
  assert.equal(App.Format.greeting(5), 'Good morning');
  assert.equal(App.Format.greeting(12), 'Good afternoon');
  assert.equal(App.Format.greeting(17), 'Good afternoon');
  assert.equal(App.Format.greeting(21), 'Good evening');
  assert.equal(App.Format.greeting(3), 'Good evening');
});

test('flag images use the flag service codes (UK is gb)', () => {
  const UIApp = loadApp(['format.js', 'ui.js']);
  assert.equal(UIApp.UI.flagUrl('UK'), 'https://flagcdn.com/w160/gb.png');
  assert.equal(UIApp.UI.flagUrl('IL'), 'https://flagcdn.com/w160/il.png');
});

test('channel counts read naturally', () => {
  assert.equal(App.Format.channels(1), '1 channel');
  assert.equal(App.Format.channels(3), '3 channels');
  assert.equal(App.Format.channels(9993), '9,993 channels');
});

test('stream memory: the URL that worked per channel survives a restart', () => {
  const storage = memoryStorage();
  const s = new App.Store(storage);
  assert.equal(s.goodUrl('kan'), null);
  s.setGoodUrl('kan', 'https://k/2.m3u8');
  assert.equal(new App.Store(storage).goodUrl('kan'), 'https://k/2.m3u8');
});

test('stream memory: failures expire by kind', () => {
  let t = 0;
  const storage = memoryStorage();
  const s = new App.Store(storage, () => t);
  s.urlFailed('https://x/dead', 'dead');
  s.urlFailed('https://x/geo', 'forbidden');
  s.urlFailed('https://x/slow', 'transient');
  s.urlFailed('https://x/vid', 'video');
  t = 29 * 60 * 1000;
  assert.equal(s.urlFailure('https://x/slow'), 'transient');
  t = 31 * 60 * 1000;
  assert.equal(s.urlFailure('https://x/slow'), null);
  assert.equal(s.urlFailure('https://x/vid'), null);
  assert.equal(s.urlFailure('https://x/dead'), 'dead');
  t = 25 * 3600 * 1000;
  assert.equal(s.urlFailure('https://x/dead'), null);
  assert.equal(s.urlFailure('https://x/geo'), 'forbidden');
  t = 8 * 24 * 3600 * 1000;
  assert.equal(s.urlFailure('https://x/geo'), null);
  assert.equal(new App.Store(storage, () => t).urlFailure('https://x/geo'), null);
});

test('stream memory: a URL that fails stops being the good one; one that plays is forgiven', () => {
  const s = new App.Store(memoryStorage());
  s.setGoodUrl('kan', 'https://k/1.m3u8');
  s.urlFailed('https://k/1.m3u8', 'video');
  assert.equal(s.goodUrl('kan'), null);
  s.setGoodUrl('kan', 'https://k/1.m3u8');
  assert.equal(s.urlFailure('https://k/1.m3u8'), null);
});

test('stream memory: expired entries are dropped when the app starts', () => {
  let t = 0;
  const storage = memoryStorage();
  const s = new App.Store(storage, () => t);
  s.urlFailed('https://x/slow', 'transient');
  t = 3600 * 1000;
  new App.Store(storage, () => t).setGoodUrl('a', 'https://a');
  assert.ok(!storage.dump()['livetv.v1'].includes('x/slow'));
});

test('off-air wording says why', () => {
  const ch = (s) => ({ n: 'Kan 11', s });
  const one = [{ u: 'a' }], two = [{ u: 'a' }, { u: 'b' }];
  same(App.Format.offAir('geo', ch(one), 'Israel'), { msg: "Kan 11 isn't available in your country", note: 'Its broadcaster only allows viewers in Israel.' });
  same(App.Format.offAir('geo', ch(one), ''), { msg: "Kan 11 isn't available in your country", note: 'Its broadcaster only allows viewers in some countries.' });
  same(App.Format.offAir('gone', ch([{ u: 'a', n: 1 }]), 'Israel'), { msg: 'Kan 11 is off-air right now', note: "It doesn't broadcast around the clock. Try again later." });
  same(App.Format.offAir('gone', ch(one), 'Israel'), { msg: 'Kan 11 is off-air right now', note: 'Its streams have stopped. Channels come and go; it may be back later.' });
  same(App.Format.offAir('down', ch(two), 'Israel'), { msg: "Kan 11 isn't responding right now", note: 'We tried all 2 sources. It may be a passing problem; try again in a minute.' });
  same(App.Format.offAir(undefined, ch(one), ''), { msg: "Kan 11 isn't responding right now", note: 'We tried its only source. It may be a passing problem; try again in a minute.' });
  assert.equal(App.Format.offAirShort('geo'), 'Not available in your country');
  assert.equal(App.Format.offAirShort('gone'), 'Off-air right now');
  assert.equal(App.Format.offAirShort('down'), 'Not responding right now');
});

test("keyboard 'b' stands in for the Blue button (desktop)", () => {
  assert.equal(App.Keys.actionFor({ keyCode: 406 }, false), 'blue', 'LG Blue');
  const Desk = loadApp(['keys.js'], { platform: 'browser' });
  assert.equal(Desk.Keys.actionFor({ keyCode: 66 }, false), 'blue');
  assert.equal(Desk.Keys.actionFor({ keyCode: 66 }, true), null);
});

// ----- 2026-12-19 speed: no storage writes on every move -----
function countingStorage() {
  const storage = memoryStorage(), set = storage.setItem;
  storage.writes = 0;
  storage.setItem = (k, v) => { storage.writes++; set(k, v); };
  return storage;
}

test('store: watching history is saved in one write a moment later; favorites and pins at once', () => {
  const storage = countingStorage(), later = [];
  const s = new App.Store(storage, () => 1000, (fn) => later.push(fn));
  s.addRecent('a');
  s.setGoodUrl('a', 'https://u');
  s.urlFailed('https://x', 'dead');
  s.markFailed('b');
  assert.equal(storage.writes, 0);
  assert.equal(later.length, 1, 'one write scheduled');
  later[0]();
  assert.equal(storage.writes, 1);
  same(new App.Store(storage).recent(), ['a']);
  s.toggleFav('c');
  s.togglePin('country', 'IL');
  assert.equal(storage.writes, 3, 'favorites and pins are saved at once');
});

test('store: flush writes what is waiting (the app is closing), and only then', () => {
  const storage = countingStorage();
  const s = new App.Store(storage, () => 1000, () => {});
  s.flush();
  assert.equal(storage.writes, 0, 'nothing waiting');
  s.addRecent('a');
  s.flush();
  s.flush();
  assert.equal(storage.writes, 1);
  same(new App.Store(storage).recent(), ['a']);
});

// ---------- settings ----------
test('settings default off, are remembered, and clearing touches only what it says', () => {
  const storage = memoryStorage();
  const s = new App.Store(storage);
  assert.equal(s.setting('resume'), false);
  assert.equal(s.setting('h12'), false);
  s.setSetting('h12', true);
  s.toggleFav('a'); s.markFailed('b'); s.urlFailed('http://x', 'dead');
  const again = new App.Store(storage);
  assert.equal(again.setting('h12'), true);
  again.clearOffAir();
  assert.equal(again.isFailed('b'), false);
  assert.equal(again.urlFailure('http://x'), null);
  same(again.favorites(), ['a']);
  again.clearFavorites();
  same(new App.Store(storage).favorites(), []);
  assert.equal(new App.Store(storage).setting('h12'), true);
});

test('choices: the first is the default, they step, wrap and are remembered', () => {
  const storage = memoryStorage(), s = new App.Store(storage);
  assert.equal(s.choice('preview'), 'sound');
  assert.equal(s.nextChoice('preview'), 'silent');
  assert.equal(new App.Store(storage).choice('preview'), 'silent');
  s.nextChoice('preview');
  assert.equal(s.nextChoice('preview'), 'sound');
  assert.equal(s.nextChoice('barSeconds'), 3);
});

test('an unknown saved choice falls back to the default', () => {
  const s = new App.Store(memoryStorage({ 'livetv.v1': JSON.stringify({ settings: { light: 'disco' } }) }));
  assert.equal(s.choice('light'), 'sun');
});

test('"Start on the last channel" from an older version is kept, until changed', () => {
  const storage = memoryStorage({ 'livetv.v1': JSON.stringify({ settings: { resume: true } }) });
  const s = new App.Store(storage);
  assert.equal(s.choice('startOn'), 'last');
  s.nextChoice('startOn'); s.nextChoice('startOn');
  assert.equal(new App.Store(storage).choice('startOn'), 'home');
});

test('pinning brings back a hidden Browse row, where pins show; the automatic pin leaves it hidden', () => {
  const s = new App.Store(memoryStorage());
  s.hideRow('browse');
  s.autoPin('IL');
  assert.equal(s.isPinned('country', 'IL'), true);
  assert.equal(s.isHidden('browse'), true);
  s.togglePin('country', 'FR');
  assert.equal(s.isHidden('browse'), false);
});

test('background light: follows the sun, or stays as chosen', () => {
  const noon = new Date(2026, 5, 21, 12, 0);
  assert.equal(App.Format.sky('sun', noon), 'sky-' + App.Format.dayPart(noon));
  assert.equal(App.Format.sky('evening', noon), 'sky-evening');
  assert.equal(App.Format.sky('plain', noon), 'sky-plain');
});

test('hidden: failed channels leave country and category lists only', () => {
  const store = new App.Store(memoryStorage()), cat = new App.Catalog(data, store);
  const ids = (...args) => cat.listFor(...args).map((c) => c.id);
  store.toggleFav('i24.il');
  store.markFailed('i24.il');
  same(ids('country', 'IL'), ['i24.il', 'kan.il']);
  store.nextChoice('offAir');
  same(ids('country', 'IL'), ['kan.il']);
  same(ids('category', 'news', 'IL'), ['kan.il']);
  assert.ok(!ids('category', 'news').includes('i24.il'));
  same(ids('favorites'), ['i24.il']);
  same(cat.search('i24').map((c) => c.id), ['i24.il']);
  same(ids('country', 'IL', null, 'i24.il'), ['i24.il', 'kan.il']);
});

test('hidden: a channel that only stopped answering comes back after half an hour, badge kept', () => {
  let now = 1e12;
  const store = new App.Store(memoryStorage(), () => now), cat = new App.Catalog(data, store);
  const ids = () => cat.listFor('country', 'IL').map((c) => c.id);
  store.nextChoice('offAir');
  store.markFailed('i24.il', 'down');
  store.markFailed('kan.il', 'gone');
  same(ids(), []);
  now += 31 * 60000;
  same(ids(), ['i24.il']);
  assert.equal(store.isFailed('i24.il'), true);
});

test('failures saved by an older version still count', () => {
  const s = new App.Store(memoryStorage({ 'livetv.v1': JSON.stringify({ failed: { a: 1000 } }) }), () => 2000);
  assert.equal(s.isFailed('a'), true);
});

test('history off: nothing is recorded or shown, and turning it on brings the old list back', () => {
  const s = new App.Store(memoryStorage());
  s.addRecent('a');
  s.nextChoice('history');
  s.addRecent('b');
  same(s.recent(), []);
  s.nextChoice('history');
  same(s.recent(), ['a']);
  s.clearHistory();
  same(s.recent(), []);
});

test('clock: 24-hour by default, 12-hour when chosen', () => {
  const d = new Date(2026, 11, 21, 21, 5);
  assert.equal(App.Format.clock(d), '21:05');
  assert.equal(App.Format.clock(d, true), '9:05 PM');
  assert.equal(App.Format.clock(new Date(2026, 11, 21, 0, 30), true), '12:30 AM');
});

test('imgur logos come from the copy bundled at install (imgur refuses TV browsers)', async () => {
  const UIApp = loadApp(['format.js', 'ui.js']);
  const { logoFile } = await import('../scripts/fetch-logos.mjs');
  const ch = { id: 'Kan11.il@HD', l: 'https://i.imgur.com/abc.png' };
  assert.equal(UIApp.UI.logoSrc(ch), 'data/logos/' + logoFile(ch.id));
  assert.equal(logoFile(ch.id), 'Kan11.il_HD.webp');
  assert.equal(UIApp.UI.logoSrc({ id: 'x', l: 'https://other.example/x.png' }), 'https://other.example/x.png');
});

// ---------- home rows (card widgets) ----------
test('arrangeRows puts saved keys first, drops gone ones, keeps the rest in default order', () => {
  same(App.Nav.arrangeRows(['a', 'b', 'c'], ['c', 'x', 'a']), ['c', 'a', 'b']);
  same(App.Nav.arrangeRows(['a', 'b', 'c'], []), ['a', 'b', 'c']);
});

test('moveKey swaps with the nearest shown neighbour and stops at the ends', () => {
  const k = ['a', 'b', 'c'];
  same(App.Nav.moveKey(k, 'b', 'up', k), ['b', 'a', 'c']);
  same(App.Nav.moveKey(k, 'b', 'down', k), ['a', 'c', 'b']);
  same(App.Nav.moveKey(k, 'a', 'up', k), ['a', 'b', 'c']);
  same(App.Nav.moveKey(k, 'c', 'down', k), ['a', 'b', 'c']);
  same(App.Nav.moveKey(['a', 'x', 'c'], 'c', 'up', ['a', 'c']), ['c', 'x', 'a']); // x not shown
});

test('moveKey ignores a shown row that has no place in the order', () => {
  same(App.Nav.moveKey(['a', 'b'], 'a', 'up', ['start', 'a', 'b']), ['a', 'b']);
  same(App.Nav.moveKey(['a', 'b'], 'a', 'down', ['a', 'start', 'b']), ['b', 'a']);
});

test('Home\'s Recent: the latest channels that are not favorites, up to the limit', () => {
  const store = new App.Store(memoryStorage()), cat = new App.Catalog(data, store);
  ['kids.us', 'abc.us', 'gone.xx', 'kan.il', 'i24.il'].forEach((id) => store.addRecent(id));
  const ids = (n) => cat.homeRecent(n).map((c) => c.id);
  same(ids(4), ['i24.il', 'kan.il', 'abc.us', 'kids.us']);
  same(ids(2), ['i24.il', 'kan.il']);
  store.toggleFav('i24.il');
  same(ids(2), ['kan.il', 'abc.us']);
});

test('Home\'s Recent includes favorites when the Favorites row is hidden', () => {
  const store = new App.Store(memoryStorage()), cat = new App.Catalog(data, store);
  store.addRecent('kan.il');
  store.toggleFav('kan.il');
  same(cat.homeRecent(4), []);
  store.hideRow('favorites');
  same(cat.homeRecent(4).map((c) => c.id), ['kan.il']);
});

test('Home\'s Recent is empty while history is off', () => {
  const store = new App.Store(memoryStorage()), cat = new App.Catalog(data, store);
  store.addRecent('kan.il');
  store.nextChoice('history');
  same(cat.homeRecent(4), []);
});

test('favorites keep the order the person gives them, saved at once', () => {
  const storage = countingStorage(), s = new App.Store(storage);
  s.toggleFav('a'); s.toggleFav('b');
  const before = storage.writes;
  s.setFavorites(['b', 'a']);
  assert.equal(storage.writes, before + 1);
  same(new App.Store(storage).favorites(), ['b', 'a']);
});

test('home order and hidden rows persist, and reset clears them', () => {
  const storage = memoryStorage();
  const s = new App.Store(storage);
  s.setHomeOrder(['countries', 'recent']);
  s.hideRow('categories');
  const s2 = new App.Store(storage);
  same(s2.homeOrder(), ['countries', 'recent']);
  assert.equal(s2.isHidden('categories'), true);
  assert.equal(s2.isHidden('countries'), false);
  s2.resetHome();
  const s3 = new App.Store(storage);
  same(s3.homeOrder(), []);
  assert.equal(s3.isHidden('categories'), false);
});

test('a broken saved home layout gives the default one', () => {
  const s = new App.Store(memoryStorage({ 'livetv.v1': '{"home":5}' }));
  same(s.homeOrder(), []);
  assert.equal(s.isHidden('categories'), false);
});
