// Where the channel list comes from on the TV: straight from iptv-org (built on the TV itself),
// kept in the TV's IndexedDB between launches. Nothing is hosted by this project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-browser.mjs';

const App = loadApp(['catalog-build.js', 'catalog-source.js']);
const S = App.CatalogSource;
const plain = (x) => JSON.parse(JSON.stringify(x));
const HOUR = 3600e3;
const cat = (updated, n = 1) => ({ updated, countries: [], categories: [], channels: Array.from({ length: n }, (_, i) => ({ id: 'c' + i })) });

test('the six iptv-org API files, fetched from the configured address', async () => {
  const asked = [];
  const raw = await S.fetchRaw((url) => { asked.push(url); return Promise.resolve([url.split('/').pop()]); }, 'https://iptv-org.github.io/api/');
  assert.deepEqual(asked.sort(), ['blocklist', 'categories', 'channels', 'countries', 'logos', 'streams'].map((f) => `https://iptv-org.github.io/api/${f}.json`));
  assert.deepEqual(plain(raw.channels), ['channels.json']);
});

test('parse: a valid list, or null for missing/broken/empty', () => {
  assert.deepEqual(plain(S.parse(JSON.stringify(cat('2026-12-20T00:00:00Z', 2)))), cat('2026-12-20T00:00:00Z', 2));
  assert.equal(S.parse(null), null);
  assert.equal(S.parse('{broken'), null);
  assert.equal(S.parse('{"channels":[]}'), null);
});

// A minimal IndexedDB: enough of the API for idbCache (open, upgrade, one store, get/put).
function fakeIndexedDB({ fail = false } = {}) {
  const data = new Map();
  const req = (fn) => { const r = {}; setTimeout(() => { try { r.result = fn(); r.onsuccess && r.onsuccess(); } catch (e) { r.error = e; r.onerror && r.onerror(); } }); return r; };
  const db = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const tx = { objectStore: () => ({ get: (k) => req(() => data.get(k)), put: (v, k) => { data.set(k, v); setTimeout(() => tx.oncomplete && tx.oncomplete()); return {}; } }) };
      return tx;
    },
    close: () => {},
  };
  return { data, open: () => { const r = {}; setTimeout(() => { if (fail) { r.error = new Error('blocked'); r.onerror && r.onerror(); } else { r.result = db; r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); } }); return r; } };
}

test('IndexedDB cache: what was put is got back', async () => {
  const c = S.idbCache(fakeIndexedDB());
  assert.equal(await c.get(), null);
  assert.equal(await c.put('{"x":1}'), true);
  assert.equal(await c.get(), '{"x":1}');
});

test('IndexedDB cache: unavailable or failing → no cache, never an error', async () => {
  assert.equal(await S.idbCache(undefined).get(), null);
  assert.equal(await S.idbCache(undefined).put('x'), false);
  const broken = S.idbCache(fakeIndexedDB({ fail: true }));
  assert.equal(await broken.get(), null);
  assert.equal(await broken.put('x'), false);
});

test('stale after the configured age, or when there is no date', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(S.isStale(cat('2026-12-20T06:00:00Z'), now, 12 * HOUR), false);
  assert.equal(S.isStale(cat('2026-12-19T23:00:00Z'), now, 12 * HOUR), true);
  assert.equal(S.isStale({ channels: [] }, now, 12 * HOUR), true);
  assert.equal(S.isStale(null, now, 12 * HOUR), true);
});

// A tiny iptv-org: one playable channel.
const RAW = {
  channels: [{ id: 'k.il', name: 'Kan', country: 'IL', categories: ['news'], is_nsfw: false, closed: null }],
  streams: [{ channel: 'k.il', url: 'https://s/k.m3u8', quality: '720p', labels: [] }],
  logos: [], countries: [{ code: 'IL', name: 'Israel', flag: '' }], categories: [{ id: 'news', name: 'News' }], blocklist: [],
};
const loadRaw = (url) => Promise.resolve(RAW[url.split('/').pop().replace('.json', '')]);

test('build without a worker: fetch, build, date it, hand back JSON text', async () => {
  const r = await S.build({ api: 'https://x/', load: loadRaw, minChannels: 1, now: '2026-12-20T00:00:00Z' });
  assert.equal(r.channels, 1);
  assert.equal(r.updated, '2026-12-20T00:00:00Z');
  const c = S.parse(r.json);
  assert.equal(c.channels[0].n, 'Kan');
});

test('build refuses a suspiciously small list (keeps the one it has)', async () => {
  await assert.rejects(S.build({ api: 'https://x/', load: loadRaw, minChannels: 1000 }), /only 1 channels/);
});

// Some TV engines cannot start a worker from a Blob (or it dies at once): build on the screen's
// thread instead of never refreshing. A problem with the data itself is not retried.
const kit = (WorkerImpl) => ({ Worker: WorkerImpl, Blob: function () {}, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }, script: '' });

test('build: a worker that cannot start → built without it', async () => {
  const r = await S.build({ api: 'https://x/', load: loadRaw, minChannels: 1, now: '2026-12-20T00:00:00Z', worker: kit(function () { throw new Error('SecurityError'); }) });
  assert.equal(r.channels, 1);
});

test('build: a worker that fails while running → built without it', async () => {
  function Dying() { const w = this; w.terminate = () => {}; w.postMessage = () => setTimeout(() => w.onerror({ message: 'script error' })); }
  const r = await S.build({ api: 'https://x/', load: loadRaw, minChannels: 1, now: '2026-12-20T00:00:00Z', worker: kit(Dying) });
  assert.equal(r.channels, 1);
});

test('build: the worker reporting a bad list is final (no second download)', async () => {
  let loads = 0;
  function Refusing() { const w = this; w.terminate = () => {}; w.postMessage = () => setTimeout(() => w.onmessage({ data: { error: 'iptv-org gave only 3 channels; keeping the current list' } })); }
  await assert.rejects(S.build({ api: 'https://x/', load: (u) => { loads++; return loadRaw(u); }, minChannels: 1, worker: kit(Refusing) }), /only 3 channels/);
  assert.equal(loads, 0);
});
