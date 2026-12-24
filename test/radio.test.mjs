// Radio stations: trimmed on the TV from Radio Browser's list (radio-build.js), one country at a time
// (radio-source.js), and kept apart from the TV channels. Station names and addresses are invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, memoryStorage } from './load-browser.mjs';

const App = loadApp(['config.js', 'store.js', 'catalog.js', 'catalog-build.js', 'catalog-source.js', 'radio-build.js', 'radio-source.js']);
const plain = (x) => JSON.parse(JSON.stringify(x));
const NOW = '2026-12-24T10:00:00.000Z', T = Date.parse(NOW), HOUR = 3600e3;

let next = 0;
const raw = (o) => ({ stationuuid: 'u' + ++next, name: 'Station ' + next, url_resolved: `https://s${next}.test/live`, homepage: '', favicon: '', tags: '',
  countrycode: 'IL', codec: 'MP3', bitrate: 128, hls: 0, lastcheckok: 1, ...o });
const build = (list) => plain(App.buildRadio(list, { now: NOW, code: 'IL', name: 'Israel' }));
const names = (r) => r.catalog.channels.map((c) => c.n);

// ---------- trimming ----------
test('a station has the shape of a TV channel, marked as radio', () => {
  const r = build([raw({ stationuuid: 'x', name: '  Kol   Test ', favicon: 'https://i/x.png', tags: 'News,israel' })]);
  assert.deepEqual(r.catalog.channels, [{ id: 'rb:x', r: 1, n: 'Kol Test', c: 'IL', k: ['news'], l: 'https://i/x.png',
    s: [{ u: `https://s${next}.test/live`, q: '128 kbps' }] }]);
  assert.deepEqual(r.catalog.countries, [{ code: 'IL', name: 'Israel', flag: '', count: 1 }]);
  assert.deepEqual(r.catalog.categories, [{ id: 'news', name: 'News and talk', count: 1 }]);
  assert.equal(r.catalog.updated, NOW);
  assert.equal(r.catalog.v, App.RADIO_FORMAT);
  assert.ok(App.isValidCatalog(r.catalog));
});

test('only what a TV plays: MP3, AAC and HLS; every drop is counted', () => {
  const r = build([
    raw({ name: 'mp3' }), raw({ name: 'aac', codec: 'AAC' }), raw({ name: 'aac+', codec: 'AAC+' }), raw({ name: 'hls', codec: 'UNKNOWN', hls: 1, bitrate: 0 }),
    raw({ codec: 'OGG' }), raw({ codec: 'FLAC' }), raw({ codec: 'UNKNOWN' }), raw({ codec: 'AAC,H.264', hls: 1 }), raw({ lastcheckok: 0 }),
    raw({ url_resolved: 'rtsp://s/x' }), raw({ url_resolved: '' }), raw({ tags: 'xxx' }), raw({ tags: 'adult contemporary', name: 'soft' }),
  ]);
  assert.deepEqual(names(r), ['mp3', 'aac', 'aac+', 'hls', 'soft']);
  assert.deepEqual(r.report, { total: 13, kept: 5, merged: 0, dropped: { format: 3, video: 1, broken: 1, not_http: 2, adult: 1 } });
  assert.equal(r.catalog.channels[3].s[0].q, '', 'an unknown bitrate is not shown as 0');
});

test('the order of the answer (most played first) is kept', () => {
  assert.deepEqual(names(build([raw({ name: 'b' }), raw({ name: 'a' })])), ['b', 'a']);
});

test('the same stream listed twice is one station with its other addresses as fallbacks', () => {
  const r = build([
    raw({ stationuuid: 'a', name: 'Gal', url_resolved: 'http://h.test/gal_mp3' }),
    raw({ stationuuid: 'b', name: '\u05d2\u05dc', url_resolved: 'https://h.test/gal_mp3?from=x', favicon: 'https://i/g.png' }),
    raw({ stationuuid: 'c', name: 'Gal again', url_resolved: 'http://h.test/gal_mp3' }),
    raw({ stationuuid: 'd', name: 'Net', url_resolved: 'https://1.live.streamtheworld.com/NET.mp3' }),
    raw({ stationuuid: 'e', name: 'Net 1', url_resolved: 'https://2.live.streamtheworld.com/NET.mp3?dist=y' }),
  ]);
  assert.deepEqual(names(r), ['Gal', 'Net']);
  assert.deepEqual(r.catalog.channels[0].s.map((s) => s.u), ['http://h.test/gal_mp3', 'https://h.test/gal_mp3?from=x']);
  assert.equal(r.catalog.channels[0].l, 'https://i/g.png', 'a logo from any of them');
  assert.deepEqual(r.catalog.channels[0].a, ['rb:b', 'rb:c'], 'the other ids are remembered');
  assert.equal(r.report.merged, 3);
});

test('the same name on the same website is one station; the same name elsewhere is not', () => {
  const r = build([
    raw({ name: 'Jazz FM 128k', homepage: 'https://www.jazz.test/a' }), raw({ name: 'JAZZ FM (64k AAC)', codec: 'AAC', homepage: 'http://jazz.test' }),
    raw({ name: 'Jazz FM', homepage: 'https://other.test' }), raw({ name: 'Jazz FM' }), raw({ name: 'Jazz FM' }),
  ]);
  assert.equal(r.catalog.channels.length, 4);
  assert.equal(r.catalog.channels[0].s.length, 2);
});

// As in Israel's list, 2026-12-24: one station three times near the top, and its sister stations.
test('a station on one network\'s many servers is one station; its sister stations are not', () => {
  const r = build([['Gal', 'https://api.bynetcdn.com/Redirector/kol/gal/ICE-LIVE'], ['Kol', 'http://a1.bynetcdn.com/kol_mp3'],
    ['The Gal', 'https://a1.bynetcdn.com/gal_mp3?from=x'], ['Gal 90.1 FM', 'https://b2.bynetcdn.com/gal_mp3'],
    ['Gal - Rock', 'https://a1.bynetcdn.com/gal_rock_mp3'], ['Gal - Weekend', 'https://a1.bynetcdn.com/gal_weekend_mp3']]
    .map(([name, url_resolved], i) => raw({ name, url_resolved, homepage: 'https://kol.test/' + i })));
  assert.deepEqual(r.catalog.channels.map((c) => [c.n, c.s.length]), [['Gal', 3], ['Kol', 1], ['Gal - Rock', 1], ['Gal - Weekend', 1]]);
});

test('an address that tells stations apart only by its query is not merged', () => {
  const r = build(['http://h.test/listen?id=1', 'http://h.test/listen?id=2', 'http://h.test:8000/;?sid=1', 'http://h.test:8000/;?sid=2', 'http://h.test/p.php?s=a', 'http://h.test/p.php?s=b']
    .map((u) => raw({ url_resolved: u })));
  assert.equal(r.catalog.channels.length, 6);
});

test('names lose the signs some stations put first to top a list, and very long ones are cut', () => {
  assert.deepEqual(names(build([raw({ name: '# -- __TOP Hits' }), raw({ name: '\u05db\u05d0\u05df 88' }), raw({ name: '###' })])), ['TOP Hits', '\u05db\u05d0\u05df 88', '###']);
  assert.equal(names(build([raw({ name: 'x'.repeat(300) })]))[0].length, 80);
});

test('genres come from free tags; whole words only', () => {
  const r = build([raw({ tags: 'pop rock,1980s' }), raw({ tags: 'popular,rocket' }), raw({ tags: 'Jazz' })]);
  assert.deepEqual(r.catalog.channels.map((c) => c.k), [['pop', 'oldies', 'rock'], [], ['jazz']]);
  assert.deepEqual(r.catalog.categories.map((c) => c.id), ['pop', 'oldies', 'rock', 'jazz']);
});

test('a genre has a name without any list loaded', () => {
  assert.equal(App.radioGenres.jazz, 'Jazz and soul');
  assert.equal(Object.keys(App.radioGenres).length, 9);
});

// ---------- fetching and remembering ----------
// kv: what the TV remembers. answer(url): the fake Radio Browser; throws = that server is down.
function radio(answer, { kv = new Map(), store = new App.Store(memoryStorage(), null, (fn) => fn()), tv = {} } = {}) {
  const asked = [], clock = { t: T };
  const r = new App.Radio({
    load: (url) => { asked.push(url); return new Promise((ok) => ok(answer(url))); },
    cache: (key) => ({ get: () => Promise.resolve(kv.get(key) || null), put: (v) => { kv.set(key, v); return Promise.resolve(true); } }),
    store, now: () => clock.t, tvCountry: (code) => tv[code] || null,
  });
  return { r, asked, kv, store, clock };
}
const SERVERS = [{ name: 'a1.api.radio-browser.info' }, { name: 'b1.api.radio-browser.info' }, { name: 'b1.api.radio-browser.info' }];
const answering = (stations) => (url) => {
  if (url.endsWith('/json/servers')) return SERVERS;
  if (url.includes('/json/countries')) return [{ name: 'Israel', iso_3166_1: 'IL', stationcount: 172 }, { name: 'The Gambia', iso_3166_1: 'GM', stationcount: 4 }, { name: 'The United Kingdom Of Great Britain', iso_3166_1: 'GB', stationcount: 9 }];
  return typeof stations === 'function' ? stations(url) : stations;
};
const settle = () => new Promise((ok) => setTimeout(ok, 5));

test('nothing is asked until a country is loaded, and then one country only', async () => {
  const { r, asked } = radio(answering([raw({ name: 'One' })]));
  assert.deepEqual(asked, []);
  assert.equal(r.current, null);
  assert.equal(r.country, '');
  const cat = await r.load('IL');
  assert.equal(asked.length, 2);
  assert.match(asked[1], /^https:\/\/[ab]1\.api\.radio-browser\.info\/json\/stations\/search\?countrycode=IL&hidebroken=true&order=clickcount&reverse=true&limit=500$/);
  assert.deepEqual(plain(cat.listFor('country', 'IL').map((c) => c.n)), ['One']);
  assert.equal(r.current, cat);
  assert.equal(r.country, 'IL');
});

test('a stored list answers without the network, also after a restart', async () => {
  const one = radio(answering([raw({ name: 'One' })]));
  await one.r.load('IL');
  await one.r.load('IL');
  assert.equal(one.asked.length, 2);
  const again = radio(() => { throw new Error('offline'); }, { kv: one.kv });
  assert.equal((await again.r.load('IL')).data.channels[0].n, 'One');
  assert.deepEqual(again.asked, []);
});

test('an old list shows at once and is refreshed for the next time; a failed refresh keeps it', async () => {
  let name = 'Old', down = false;
  const { r, asked, clock } = radio(answering(() => { if (down) throw new Error('down'); return [raw({ name })]; }));
  await r.load('IL');
  name = 'New'; clock.t += 25 * HOUR;
  assert.equal((await r.load('IL')).data.channels[0].n, 'Old');
  await settle();
  assert.equal((await r.load('IL')).data.channels[0].n, 'New');
  down = true; clock.t += 25 * HOUR;
  const before = asked.length;
  assert.equal((await r.load('IL')).data.channels[0].n, 'New');
  await settle();
  assert.ok(asked.length > before);
  assert.equal((await r.load('IL')).data.channels[0].n, 'New');
});

test('a server that fails is skipped, and an answer that is no list counts as failing', async () => {
  let first = '';
  const { r, asked } = radio(answering((url) => {
    const host = url.split('/')[2];
    first = first || host;
    if (host === first) return { error: 'busy' };
    return [raw({ name: 'One' })];
  }));
  assert.equal((await r.load('IL')).data.channels.length, 1);
  assert.equal(asked.length, 3);
  await r.load('FR');
  assert.notEqual(asked[3].split('/')[2], first, 'the working server is asked first from then on');
});

test('without the list of servers, the known ones are asked; with none answering, load fails', async () => {
  const known = radio((url) => { if (url.endsWith('/json/servers')) throw new Error('down'); return [raw({})]; });
  await known.r.load('IL');
  assert.ok(App.config.radioServers.includes(known.asked[1].split('/')[2]));
  const none = radio(() => { throw new Error('offline'); });
  await assert.rejects(none.r.load('IL'));
  assert.equal(none.r.current, null);
  none.asked.length = 0;
  await assert.rejects(none.r.load('IL'));
  assert.ok(none.asked.length > 1, 'the next try starts over');
});

test('only names of Radio Browser servers are accepted from the server list', async () => {
  const { r, asked } = radio((url) => (url.endsWith('/json/servers') ? [{ name: 'evil.test/x' }, {}] : [raw({})]));
  await r.load('IL');
  assert.ok(App.config.radioServers.includes(asked[1].split('/')[2]));
});

test('a country without stations is an empty list, not an error, and never replaces a stored one', async () => {
  let list = [];
  const { r, clock, kv } = radio(answering(() => list));
  assert.equal((await r.load('IL')).data.channels.length, 0);
  assert.equal(kv.get('livetv.radio.IL'), undefined);
  list = [raw({ name: 'One' })];
  await r.load('IL');
  list = []; clock.t += 25 * HOUR;
  await r.load('IL');
  await settle();
  assert.equal((await r.load('IL')).data.channels.length, 1);
});

test('two requests for a country at once share one download; the last country asked for is the current one', async () => {
  let slow;
  const { r, asked } = radio(answering((url) => (url.includes('=FR') ? new Promise((ok) => { slow = () => ok([raw({ name: 'Fr' })]); }) : [raw({ name: 'Il' })])));
  await Promise.all([r.load('IL'), r.load('IL')]);
  assert.equal(asked.filter((u) => u.includes('=IL')).length, 1);
  const fr = r.load('FR');
  await settle();
  await r.load('IL');
  slow();
  await fr;
  assert.equal(r.country, 'IL');
});

test('five countries are remembered; the TV list is never touched', async () => {
  const kv = new Map([['livetv.catalog', 'tv']]);
  const { r } = radio(answering([raw({})]), { kv });
  for (const c of ['AA', 'BB', 'CC', 'DD', 'EE', 'FF']) await r.load(c);
  await settle();
  assert.ok(!kv.get('livetv.radio.AA'));
  assert.ok(kv.get('livetv.radio.BB') && kv.get('livetv.radio.FF'));
  assert.equal(kv.get('livetv.catalog'), 'tv');
});

test('the countries opened lately, newest first, also from stored lists and after a restart', async () => {
  const { r, kv } = radio(answering([raw({})]));
  assert.deepEqual(plain(await r.recentCountries()), []);
  await r.load('IL'); await r.load('FR'); await r.load('IL');
  assert.deepEqual(plain(await r.recentCountries()), ['IL', 'FR']);
  assert.deepEqual(plain(await radio(answering([]), { kv }).r.recentCountries()), ['IL', 'FR']);
});

test('the United Kingdom is UK in the TV list and GB at Radio Browser', async () => {
  const { r, asked } = radio(answering([raw({ countrycode: 'GB' })]), { tv: { UK: { code: 'UK', name: 'United Kingdom', flag: '' } } });
  const cat = await r.load('UK');
  assert.match(asked[1], /countrycode=GB&/);
  assert.equal(cat.listFor('country', 'UK').length, 1);
  assert.equal(cat.titleFor('country', 'UK'), 'United Kingdom');
  assert.deepEqual((await r.countries()).map((c) => c.code), ['GM', 'IL', 'UK']);
});

test('countries: the TV list\u2019s names where it has them, A to Z, remembered for a week', async () => {
  const { r, asked, clock } = radio(answering([]), { tv: { UK: { code: 'UK', name: 'United Kingdom', flag: 'f' } } });
  assert.deepEqual(plain(await r.countries()), [
    { code: 'GM', name: 'Gambia', flag: '', count: 4 }, { code: 'IL', name: 'Israel', flag: '', count: 172 }, { code: 'UK', name: 'United Kingdom', flag: 'f', count: 9 }]);
  const n = asked.length;
  clock.t += 6 * 24 * HOUR;
  await r.countries();
  assert.equal(asked.length, n);
  clock.t += 2 * 24 * HOUR;
  assert.equal((await r.countries()).length, 3);
  await settle();
  assert.ok(asked.length > n);
});

test('a saved station keeps its id when another copy of it comes first, and gets its new address', async () => {
  const store = new App.Store(memoryStorage(), null, (fn) => fn());
  store.toggleFav({ id: 'rb:b', r: 1, n: 'Gal', c: 'IL', k: [], l: '', s: [{ u: 'http://old.test/x', q: '' }] });
  const { r } = radio(answering([raw({ stationuuid: 'a', name: 'Gal', homepage: 'https://g.test' }), raw({ stationuuid: 'b', name: 'Gal', homepage: 'https://g.test' })]), { store });
  const cat = await r.load('IL');
  assert.deepEqual(plain(cat.data.channels.map((c) => c.id)), ['rb:b']);
  assert.equal(store.isFav(cat.data.channels[0].id), true);
  assert.deepEqual(plain(store.station('rb:b').s), plain(cat.data.channels[0].s));
});

// ---------- favorites and recent stations ----------
const ST = (id) => ({ id: 'rb:' + id, r: 1, n: 'Radio ' + id, c: 'IL', k: ['news'], l: '', s: [{ u: 'https://s/' + id, q: '' }], a: ['rb:z' + id] });
const TV = { countries: [], categories: [], channels: [{ id: 'kan.il', n: 'Kan', c: 'IL', k: [], s: [] }] };
const now = (storage) => new App.Store(storage, null, (fn) => fn());

test('favorites mix channels and stations in the order chosen, with no radio list loaded', () => {
  const storage = memoryStorage(), s = now(storage);
  s.toggleFav(ST('a')); s.toggleFav('kan.il'); s.toggleFav(ST('b'));
  const again = now(storage), cat = new App.Catalog(TV, again);
  assert.deepEqual(plain(cat.listFor('favorites').map((c) => c.n)), ['Radio a', 'Kan', 'Radio b']);
  assert.equal(cat.channel('rb:a').s[0].u, 'https://s/a');
  assert.equal(again.station('rb:a').a, undefined, 'only what is needed to show and play it');
  assert.equal(again.toggleFav(ST('a')), false);
  assert.equal(again.station('rb:a'), null, 'the copy goes with the favorite');
});

test('recent stations have their own list of 12, so they never push out channels', () => {
  const storage = memoryStorage(), s = now(storage);
  s.addRecent('kan.il');
  for (let i = 0; i < 15; i++) s.addRecent(ST('n' + i));
  s.addRecent(ST('n5'));
  assert.deepEqual(plain(s.recent()), ['kan.il']);
  const again = now(storage).recentRadio();
  assert.equal(again.length, 12);
  assert.equal(again[0].n, 'Radio n5');
  assert.equal(now(storage).station('rb:n0'), null, 'a station that left the list leaves no copy');
});

test('the history switch and both clear buttons cover radio', () => {
  const s = now(memoryStorage());
  s.addRecent(ST('a')); s.toggleFav(ST('b'));
  s.nextChoice('history');
  s.addRecent(ST('c'));
  assert.deepEqual(plain(s.recentRadio()), []);
  s.nextChoice('history');
  assert.deepEqual(plain(s.recentRadio().map((c) => c.id)), ['rb:a'], 'what was there waits');
  s.clearHistory();
  assert.deepEqual(plain(s.recentRadio()), []);
  assert.equal(s.station('rb:a'), null);
  s.clearFavorites();
  assert.equal(s.station('rb:b'), null);
});

test('what an older version saved still loads, and damaged radio data is ignored', () => {
  const s = now(memoryStorage({ 'livetv.v1': JSON.stringify({ favorites: ['kan.il'], recent: ['kan.il'], recentRadio: 'x', stations: [] }) }));
  assert.deepEqual(plain(s.favorites()), ['kan.il']);
  assert.deepEqual(plain(s.recentRadio()), []);
  s.addRecent(ST('a'));
  assert.equal(s.recentRadio().length, 1);
});
