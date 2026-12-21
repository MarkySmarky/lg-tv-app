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
  assert.equal(Epg.nowNext(list, Date.parse('2026-12-22T00:00:00Z')), null);
  assert.equal(Epg.nowNext('junk', 0), null);
});
