import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-browser.mjs';

const Epg = loadApp(['epg.js']).Epg;

test('guideUrl: only channels freetv.tv has a guide for, asked in UTC', () => {
  const u = Epg.guideUrl('Keshet12.il', Date.UTC(2026, 11, 21, 8, 30));
  assert.match(u, /^https:\/\/web\.freetv\.tv\/api\/products\/lives\/programmes\?liveId\[\]=3340020&/);
  assert.match(u, /since=2026-12-21T02%3A00%2B0000&till=2026-12-21T20%3A00%2B0000/);
  assert.equal(Epg.guideUrl('5Sport.il', 0), null);
});

test('nowNext: the show on air and the one after it', () => {
  const list = [
    { title: 'A', since: '2026-12-21T05:00:00Z', till: '2026-12-21T07:30:00Z' },
    { title: 'B', since: '2026-12-21T07:30:00Z', till: '2026-12-21T09:00:00Z' },
    { title: 'C', since: '2026-12-21T09:00:00Z', till: '2026-12-21T10:00:00Z' },
  ];
  const r = Epg.nowNext(list, Date.parse('2026-12-21T08:15:00Z'));
  assert.equal(r.now.title, 'B');
  assert.equal(r.next.title, 'C');
  assert.equal(r.progress, 0.5);
  assert.equal(r.list[r.at].title, 'B');
  assert.equal(Epg.nowNext(list, Date.parse('2026-12-22T00:00:00Z')), null);
  assert.equal(Epg.nowNext('junk', 0), null);
});

test('picture: the programme artwork at the asked size, over https; none is null', () => {
  const p = { images: { '16x9': [{ templateUrl: '//cdn.x/a.jpg?q=65&dsth={height:177}&dstw={width:315}' }] } };
  assert.equal(Epg.picture(p, 360, 202), 'https://cdn.x/a.jpg?q=65&dsth=202&dstw=360');
  for (const none of [{}, { images: {} }, { images: { '16x9': [] } }, { images: { '16x9': [{ templateUrl: 'javascript:x' }] } }]) {
    assert.equal(Epg.picture(none, 360, 202), null);
  }
});

// The guide site, answering from lists by its own live id; a missing one fails.
const guideApp = (lists) => {
  const E = loadApp(['epg.js'], { globals: { setTimeout, fetch: async (url) => {
    const list = lists[/liveId\[\]=(\d+)/.exec(url)[1]];
    return { ok: !!list, status: list ? 200 : 500, json: async () => list.slice() };
  } } }).Epg;
  return { E, load: (ids) => new Promise((done) => E.load(ids, done)) };
};
const HOUR = 3600000, show = (title, from, till) => ({ title, since: new Date(Date.now() + from * HOUR).toISOString(), till: new Date(Date.now() + till * HOUR).toISOString() });
const found = (E, q) => JSON.parse(JSON.stringify(E.find(q, Date.now()))).map((h) => [h.id, h.p.title]);

test('find: shows on now or later by part of the title, the soonest first, one for each channel', async () => {
  const { E, load } = guideApp({
    3370462: [show('Evening News', 3, 4), show('Old News', -3, -2), show('Late News', 5, 6)],
    3340020: [show('Film', -1, 1), show(null, 1, 2), show('NEWS now', -0.5, 0.5)],
  });
  await load(['Kan11.il', 'Keshet12.il']);
  assert.deepEqual(found(E, 'news'), [['Keshet12.il', 'NEWS now'], ['Kan11.il', 'Evening News']]);
  assert.deepEqual(found(E, 'old'), [], 'a show that is over is not found');
  assert.deepEqual(found(E, ' '), []);
});

test('load: a guide that fails leaves the others to search', async () => {
  const { E, load } = guideApp({ 3340020: [show('Film', -1, 1)] });
  await load(['Kan11.il', 'Keshet12.il', 'NoGuide.il']);
  assert.deepEqual(found(E, 'film'), [['Keshet12.il', 'Film']]);
});

test('load: a guide site that never answers is not waited for', async () => {
  const E = loadApp(['epg.js'], { globals: { setTimeout: (fn) => setTimeout(fn, 5), fetch: () => new Promise(() => {}) } }).Epg;
  let calls = 0;
  await new Promise((done) => E.load(['Kan11.il'], () => { calls++; done(); }));
  assert.equal(calls, 1);
});

test('load: with no channel to ask for, it answers without waiting, and never before it returns', async () => {
  const { E } = guideApp({});
  const at = Date.now();
  let returned = false;
  await new Promise((ok) => { E.load([], () => { assert.ok(returned); ok(); }); returned = true; });
  assert.ok(Date.now() - at < 5000);
});
