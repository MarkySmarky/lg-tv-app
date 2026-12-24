import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-browser.mjs';

const App = loadApp(['probe.js']);
const { Probe } = App;

// Requests we answer by hand.
function fakeNet() {
  const reqs = [];
  function Xhr() {
    this.timeout = 0;
    reqs.push(this);
  }
  Xhr.prototype.open = function (method, url) { this.method = method; this.url = url; };
  Xhr.prototype.send = function () { this.sent = true; };
  Xhr.prototype.respond = function (status, text) { this.status = status; this.responseText = text || ''; this.onload(); };
  Xhr.prototype.fail = function () { this.status = 0; this.responseText = ''; this.onerror(); };
  // The first bytes are in and more follow; a radio station never gets as far as onload.
  Xhr.prototype.flow = function (status, text) { this.status = status; this.responseText = text; this.readyState = 3; if (this.onreadystatechange) this.onreadystatechange(); };
  Xhr.prototype.abort = function () { this.aborted = true; this.status = 0; this.responseText = ''; };
  Xhr.prototype.expire = function () { this.status = 0; this.ontimeout(); };
  let t = 1000;
  return {
    reqs,
    at: (url) => reqs.filter((r) => r.url === url),
    factory: () => new Xhr(),
    now: () => t,
    advance: (ms) => { t += ms; },
  };
}

const LIVE = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\na.ts\n';
const MASTER = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3000000\nhigh/index.m3u8\n';
const tick = () => new Promise((r) => setImmediate(r));

test('classify: HTTP status and body decide how alive a stream is', () => {
  const c = Probe.classify;
  assert.equal(c(200, LIVE), 'alive');
  assert.equal(c(200, '﻿  ' + LIVE), 'alive');
  assert.equal(c(200, LIVE + '#EXT-X-ENDLIST\n'), 'invalid');      // a finished video, not live TV
  assert.equal(c(200, '<!DOCTYPE html><p>Not in your region</p>'), 'invalid');
  assert.equal(c(0, ''), 'unknown');                                // blocked or unreachable: let <video> try
  assert.equal(c(404), 'dead');
  assert.equal(c(410), 'dead');
  assert.equal(c(401), 'dead');
  assert.equal(c(400), 'dead');
  assert.equal(c(403), 'forbidden');
  assert.equal(c(451), 'forbidden');
  assert.equal(c(429), 'transient');
  assert.equal(c(408), 'transient');
  assert.equal(c(503), 'transient');
  assert.equal(c(500), 'transient');
});

test('parse: master playlist gives its first variant, resolved against the playlist URL', () => {
  const p = Probe.parse(MASTER, 'https://cdn.tv/live/ch1/master.m3u8?tok=1');
  assert.equal(p.master, true);
  assert.equal(p.variant, 'https://cdn.tv/live/ch1/low/index.m3u8');
  assert.equal(Probe.parse('#EXTM3U\n#EXT-X-STREAM-INF:X=1\n/root/v.m3u8\n', 'http://h.tv:8080/a/b.m3u8').variant, 'http://h.tv:8080/root/v.m3u8');
  assert.equal(Probe.parse('#EXTM3U\n#EXT-X-STREAM-INF:X=1\n//other.tv/v.m3u8\n', 'https://h.tv/a.m3u8').variant, 'https://other.tv/v.m3u8');
  assert.equal(Probe.parse('#EXTM3U\n#EXT-X-STREAM-INF:X=1\nhttp://abs.tv/v.m3u8\n', 'https://h.tv/a.m3u8').variant, 'http://abs.tv/v.m3u8');
  assert.equal(Probe.parse('#EXTM3U\n#EXT-X-STREAM-INF:X=1\n../v.m3u8\n', 'https://h.tv/a/b/c.m3u8').variant, 'https://h.tv/a/v.m3u8');
});

test('parse: media playlist gives target duration and hold-back', () => {
  const p = Probe.parse('#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,HOLD-BACK=24.5\n', 'https://h/a.m3u8');
  assert.equal(p.master, false);
  assert.equal(p.target, 10);
  assert.equal(p.holdBack, 24.5);
  assert.equal(Probe.parse(LIVE, 'https://h/a.m3u8').holdBack, null);
});

test('check: a live media playlist is alive, with its timing', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  const done = probe.check('https://h/live.m3u8', 4000);
  assert.equal(net.reqs[0].timeout, 4000);
  assert.equal(net.reqs[0].method, 'GET');
  net.advance(420);
  net.reqs[0].respond(200, LIVE);
  const r = await done;
  assert.equal(r.kind, 'alive');
  assert.equal(r.status, 200);
  assert.equal(r.ms, 420);
  assert.equal(r.target, 6);
  assert.equal(r.url, 'https://h/live.m3u8');
});

test('check: an alive master also reads its first variant for the timing', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  const done = probe.check('https://h/m.m3u8', 4000);
  net.reqs[0].respond(200, MASTER);
  await tick();
  assert.equal(net.reqs[1].url, 'https://h/low/index.m3u8');
  net.reqs[1].respond(200, '#EXTM3U\n#EXT-X-TARGETDURATION:4\n');
  const r = await done;
  assert.equal(r.kind, 'alive');
  assert.equal(r.target, 4);
});

test('check: a master whose variant cannot be read is still alive, timing unknown', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  const done = probe.check('https://h/m.m3u8', 4000);
  net.reqs[0].respond(200, MASTER);
  await tick();
  net.reqs[1].respond(404);
  const r = await done;
  assert.equal(r.kind, 'alive');
  assert.equal(r.target, null);
});

test('check: errors, timeouts and HTTP failures', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  const a = probe.check('https://h/a', 4000), b = probe.check('https://h/b', 4000), c = probe.check('https://h/c', 4000);
  net.at('https://h/a')[0].fail();
  net.at('https://h/b')[0].expire();
  net.at('https://h/c')[0].respond(404);
  assert.equal((await a).kind, 'unknown');
  assert.equal((await b).kind, 'transient');
  assert.equal((await c).kind, 'dead');
});

test('check: results are reused for 45 s, then fetched again', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  const first = probe.check('https://h/live.m3u8', 4000);
  net.reqs[0].respond(200, LIVE);
  await first;
  const again = probe.check('https://h/live.m3u8', 4000);   // same promise, no new request
  assert.equal(net.reqs.length, 1);
  assert.equal((await again).kind, 'alive');
  net.advance(45001);
  probe.check('https://h/live.m3u8', 4000);
  assert.equal(net.reqs.length, 2);
});

test('check: a request still in flight is shared, not repeated', () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  probe.check('https://h/x', 4000);
  probe.check('https://h/x', 4000);
  assert.equal(net.reqs.length, 1);
});

test('race: the first-ranked URL alive wins without waiting for the rest', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  let out = null;
  probe.race(['https://h/1', 'https://h/2'], 4000).then((r) => { out = r; });
  net.at('https://h/1')[0].respond(200, LIVE);
  await tick(); await tick();
  assert.ok(out, 'resolved');
  assert.deepEqual(out.map((r) => r.url + ':' + r.kind), ['https://h/1:alive', 'https://h/2:pending']);
});

test('race: a later URL alive waits until the earlier ones have answered', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  let out = null;
  probe.race(['https://h/1', 'https://h/2', 'https://h/3'], 4000).then((r) => { out = r; });
  net.at('https://h/2')[0].respond(200, LIVE);
  await tick(); await tick();
  assert.equal(out, null, 'URL 1 may still be the better choice');
  net.at('https://h/1')[0].respond(404);
  await tick(); await tick();
  assert.deepEqual(out.map((r) => r.kind), ['dead', 'alive', 'pending']);
});

test('race: when nothing is alive it waits for every answer', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  let out = null;
  probe.race(['https://h/1', 'https://h/2'], 4000).then((r) => { out = r; });
  net.at('https://h/1')[0].respond(404);
  await tick(); await tick();
  assert.equal(out, null);
  net.at('https://h/2')[0].respond(403);
  await tick(); await tick();
  assert.deepEqual(out.map((r) => r.kind), ['dead', 'forbidden']);
});

test('warm: checks URLs in the background', () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  probe.warm(['https://h/1', 'https://h/2'], 4000);
  assert.deepEqual(net.reqs.map((r) => r.url), ['https://h/1', 'https://h/2']);
});

test('classify: only an HTML page is invalid; DASH and other bodies are left for <video> to try', () => {
  assert.equal(Probe.classify(200, '<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011">'), 'unknown');
  assert.equal(Probe.classify(200, 'G@\u0000binary'), 'unknown');
  assert.equal(Probe.classify(200, '  <html><body>Not found</body></html>'), 'invalid');
  assert.equal(Probe.classify(200, '<!DOCTYPE html>'), 'invalid');
  assert.equal(Probe.classify(200, ''), 'invalid');
});

test('check: the variant read for timing gets at most 1.5 s', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  probe.check('https://h/master.m3u8', 4000);
  net.reqs[0].respond(200, MASTER);
  await tick();
  assert.equal(net.at('https://h/low/index.m3u8')[0].timeout, 1500);
});

test('check: a variant is resolved against the address the master was served from', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  probe.check('https://h/live.php', 4000);
  net.reqs[0].responseURL = 'https://cdn/x/master.m3u8';
  net.reqs[0].respond(200, MASTER);
  await tick();
  assert.equal(net.at('https://cdn/x/low/index.m3u8').length, 1);
});

test('race: reports answers as they come in', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now), seen = [];
  probe.race(['https://h/a.m3u8', 'https://h/b.m3u8'], 4000, (r) => seen.push(r.map((x) => x.kind).join()));
  net.reqs[0].respond(404);
  await tick();
  assert.deepEqual(seen, ['dead,pending']);
});

test('known: a finished, fresh answer is given at once; nothing while in flight or once stale', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  assert.equal(probe.known('https://h/live.m3u8'), null, 'never asked');
  const p = probe.check('https://h/live.m3u8', 4000);
  assert.equal(probe.known('https://h/live.m3u8'), null, 'still in flight');
  net.reqs[0].respond(200, LIVE);
  await p;
  const r = probe.known('https://h/live.m3u8');
  assert.equal(r.kind, 'alive');
  assert.equal(r.target, 6);
  net.advance(45001);
  assert.equal(probe.known('https://h/live.m3u8'), null, 'stale after 45 s');
});

test('check: stale answers are dropped, so the cache does not grow over a long evening', async () => {
  const net = fakeNet();
  const probe = new Probe(net.factory, net.now);
  for (let i = 0; i < 50; i++) {
    const p = probe.check('https://h/' + i + '.m3u8', 4000);
    net.reqs[net.reqs.length - 1].respond(200, LIVE);
    await p;
    net.advance(60000);                                       // every answer goes stale
  }
  assert.ok(Object.keys(probe.cache).length <= 2, Object.keys(probe.cache).length + ' kept');
});

// ----- audio mode: a radio station is often one endless sound file, so its answer never finishes -----
const SOUND = '\ufffd\ufffd\u0090d\u0000\u0000';                  // MP3 bytes, read as text

test('audio: the first bytes of a station prove it works, and the connection is closed at once', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  const done = probe.check('https://r/live', 4000, true);
  net.advance(300);
  net.reqs[0].flow(200, SOUND);
  assert.equal(net.reqs[0].aborted, true);
  const r = await done;
  assert.equal(r.kind, 'alive');
  assert.equal(r.stream, true);
  assert.equal(r.ms, 300);
  assert.equal(probe.known('https://r/live').kind, 'alive');
});

test('audio: a station with a playlist is read to the end, like a TV channel', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  const done = probe.check('https://r/live.m3u8', 4000, true);
  for (const part of ['', '#EX', LIVE.slice(0, 20)]) net.reqs[0].flow(200, part);
  assert.ok(!net.reqs[0].aborted);
  net.reqs[0].respond(200, LIVE);
  const r = await done;
  assert.equal(r.kind, 'alive');
  assert.equal(r.target, 6);
  assert.ok(!r.stream);
});

test('audio: an error or a web page is not a station', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  const gone = probe.check('https://r/gone', 4000, true), page = probe.check('https://r/page', 4000, true);
  net.reqs[0].flow(404, 'Not found');
  net.reqs[0].respond(404, 'Not found');
  net.reqs[1].flow(200, '\n<html>');
  net.reqs[1].respond(200, '\n<html><body>Closed</body></html>');
  assert.equal((await gone).kind, 'dead');
  assert.equal((await page).kind, 'invalid');
});

test('audio: race and warm check stations the same way', async () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  const raced = probe.race(['https://r/1'], 4000, null, true);
  probe.warm(['https://r/2'], 4000, true);
  net.reqs.forEach((r) => r.flow(200, SOUND));
  assert.equal((await raced)[0].kind, 'alive');
  assert.deepEqual(net.reqs.map((r) => r.aborted), [true, true]);
});

test('a TV channel is never cut short: its check reads the whole answer', () => {
  const net = fakeNet(), probe = new Probe(net.factory, net.now);
  probe.check('https://h/tv', 4000);
  net.reqs[0].flow(200, SOUND);
  assert.ok(!net.reqs[0].aborted);
});
