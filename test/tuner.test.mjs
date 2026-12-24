import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-browser.mjs';

const App = loadApp(['config.js', 'tuner.js']);

// A stand-in for the TV's <video>: we fire its media events by hand.
function fakeVideo() {
  const v = new EventTarget();
  let src = null;
  v.getAttribute = (k) => (k === 'src' ? src : null);
  v.setAttribute = (k, val) => { if (k === 'src') src = String(val); };
  v.removeAttribute = (k) => { if (k === 'src') src = null; };
  Object.defineProperty(v, 'src', { get: () => src || '', set: (val) => { src = String(val); } });
  v.loads = 0;
  v.plays = 0;
  v.load = () => { v.loads++; };
  v.play = () => { v.plays++; return Promise.resolve(); };
  v.pause = () => { v.paused = true; };
  v.muted = false;
  v.videoHeight = 0;
  v.currentTime = 0;
  v.duration = NaN;
  v.window = null; // [start, end] of the live window, or null
  Object.defineProperty(v, 'seekable', { get: () => (v.window
    ? { length: 1, start: () => v.window[0], end: () => v.window[1] } : { length: 0 }) });
  v.style = {};
  v.paused = false;
  v.seeking = false;
  v.ranges = [];                   // [[start, end], ...] buffered
  Object.defineProperty(v, 'buffered', { get: () => ({ length: v.ranges.length, start: (i) => v.ranges[i][0], end: (i) => v.ranges[i][1] }) });
  v.running = false;               // the picture moves while true (see fakeClock's onAdvance)
  v.fire = (type) => {
    if (type === 'playing') v.running = true;
    if (type === 'waiting' || type === 'error' || type === 'ended') v.running = false;
    v.dispatchEvent(new Event(type));
  };
  const load = v.load;
  v.load = () => { v.running = false; load(); };
  return v;
}

// Timers we advance by hand, firing due callbacks in time order.
function fakeClock(onAdvance) {
  let now = 0, seq = 0, list = [];
  const move = (to) => { if (onAdvance && to > now) onAdvance(to - now); now = to; };
  return {
    set(fn, ms) { const id = ++seq; list.push({ id, at: now + ms, fn }); return id; },
    clear(id) { list = list.filter((t) => t.id !== id); },
    tick(ms) {
      const end = now + ms;
      for (;;) {
        const due = list.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        list = list.filter((t) => t !== due);
        move(due.at);
        due.fn();
      }
      move(end);
    },
  };
}

const A = { id: 'a', n: 'A', s: [{ u: 'https://a/1.m3u8' }, { u: 'https://a/2.m3u8' }] };
const B = { id: 'b', n: 'B', s: [{ u: 'https://b/1.m3u8' }, { u: 'https://b/2.m3u8' }] };
const ONE = { id: 'one', n: 'One', s: [{ u: 'https://one/1.m3u8' }] };

function setup() {
  const video = fakeVideo(), clock = fakeClock((ms) => { if (video.running) video.currentTime += ms / 1000; }), states = [];
  const tuner = new App.Tuner(video, { startTimeout: 1000, stallDelay: 600, stuckMs: 10000, pollMs: 250, stallMs: 1500, timers: clock });
  const listener = (s) => states.push(s.type + ':' + (s.source || s.note || s.height || ''));
  return { video, clock, states, tuner, listener };
}

test('tunes the first source and reports tuning 1 of N', () => {
  const { video, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  assert.equal(video.getAttribute('src'), 'https://a/1.m3u8');
  assert.deepEqual(states, ['tuning:1']);
  assert.equal(tuner.state.total, 2);
});

test('error moves to the next source', () => {
  const { video, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('error');
  assert.equal(video.getAttribute('src'), 'https://a/2.m3u8');
  assert.deepEqual(states, ['tuning:1', 'tuning:2']);
  assert.equal(video.loads, 2);
});

test('a source that never starts times out to the next', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  clock.tick(999);
  assert.deepEqual(states, ['tuning:1']);
  clock.tick(1);
  assert.deepEqual(states, ['tuning:1', 'tuning:2']);
  assert.equal(video.getAttribute('src'), 'https://a/2.m3u8');
});

test('all sources failing ends off-air with src cleared', () => {
  const { video, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('error');
  video.fire('error');
  assert.deepEqual(states, ['tuning:1', 'tuning:2', 'offair:']);
  assert.equal(video.getAttribute('src'), null);
  assert.equal(tuner.state.type, 'offair');
});

test('playing reports the picture height', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.videoHeight = 1080;
  video.fire('playing');
  clock.tick(5000); // the start timeout must be cancelled
  assert.deepEqual(states, ['tuning:1', 'playing:1080']);
});

test("short stalls don't show buffering", () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(500);
  video.fire('playing');
  clock.tick(20000);
  assert.ok(!states.some((s) => s.startsWith('buffering')), states.join());
});

test('a stall shows Buffering… after 600ms', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(599);
  assert.equal(states.at(-1), 'playing:');
  clock.tick(1);
  assert.equal(states.at(-1), 'buffering:Buffering…');
});

test('stuck 10s reconnects the same source, then tries the next', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(600);
  assert.equal(video.loads, 1);
  clock.tick(10000);
  assert.equal(states.at(-1), 'buffering:Reconnecting…');
  assert.equal(video.getAttribute('src'), 'https://a/1.m3u8');
  assert.equal(video.loads, 2);
  clock.tick(10000);
  assert.equal(states.at(-1), 'buffering:Trying source 2 of 2…');
  assert.equal(video.getAttribute('src'), 'https://a/2.m3u8');
  video.fire('playing');
  assert.equal(states.at(-1), 'playing:');
});

test('stuck on the last source ends off-air', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(ONE, listener);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(600 + 10000 + 10000);
  assert.equal(states.at(-1), 'offair:');
  assert.equal(video.getAttribute('src'), null);
});

test('events from an abandoned channel are ignored', () => {
  const { video, clock, tuner, listener } = setup();
  const statesA = [], statesB = [];
  tuner.tune(A, (s) => statesA.push(s.type + ':' + (s.source || '')));
  clock.tick(500);
  tuner.tune(B, (s) => statesB.push(s.type + ':' + (s.source || '')));
  clock.tick(600); // A's start timeout (t=1000) fires here and must do nothing
  assert.deepEqual(statesA, ['tuning:1']);
  assert.deepEqual(statesB, ['tuning:1']);
  assert.equal(video.getAttribute('src'), 'https://b/1.m3u8');
  clock.tick(400); // B's own timeout (t=1500)
  assert.deepEqual(statesB, ['tuning:1', 'tuning:2']);
  assert.equal(video.getAttribute('src'), 'https://b/2.m3u8');
  void listener;
});

test('re-tuning the playing channel swaps the listener without reloading', () => {
  const { video, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.videoHeight = 720;
  video.fire('playing');
  const second = [];
  tuner.tune(A, (s) => second.push(s.type + ':' + (s.height || '')));
  assert.equal(video.loads, 1);
  assert.deepEqual(second, ['playing:720']);
  video.fire('waiting');
  assert.deepEqual(states, ['tuning:1', 'playing:720']); // old listener no longer told anything
});

test('place and setMuted', () => {
  const { video, tuner } = setup();
  tuner.place({ left: 920, top: 180, width: 930, height: 523 });
  assert.deepEqual([video.style.left, video.style.top, video.style.width, video.style.height], ['920px', '180px', '930px', '523px']);
  tuner.place(null);
  assert.deepEqual([video.style.left, video.style.top, video.style.width, video.style.height], ['0px', '0px', '1920px', '1080px']);
  tuner.setMuted(true);
  assert.equal(video.muted, true);
  tuner.setMuted(false);
  assert.equal(video.muted, false);
});

test('stop releases the stream', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  tuner.stop();
  assert.equal(video.getAttribute('src'), null);
  assert.equal(tuner.state.type, 'idle');
  clock.tick(20000);
  video.fire('error');
  assert.deepEqual(states, ['tuning:1']);
});

test("'stalled' (no new data for a while) is not a stall: the picture may still be playing", () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  video.fire('stalled');
  clock.tick(20000);
  assert.deepEqual(states, ['tuning:1', 'playing:']);
  assert.equal(video.loads, 1);
});

test('a stall clears when the picture moves again, even without a playing event', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.currentTime = 30;
  video.fire('playing');
  video.fire('waiting');
  clock.tick(1000);
  assert.equal(states.at(-1), 'buffering:Buffering…');
  video.currentTime = 31;
  video.running = true;             // and it keeps playing
  video.fire('timeupdate');
  assert.equal(states.at(-1), 'playing:');
  clock.tick(20000);
  assert.equal(video.loads, 1, 'no reconnect');
});

test('timeupdate without progress does not end a stall', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.currentTime = 30;
  video.fire('playing');
  video.fire('waiting');
  clock.tick(1000);
  video.fire('timeupdate');
  assert.equal(states.at(-1), 'buffering:Buffering…');
  clock.tick(10000);
  assert.equal(states.at(-1), 'buffering:Reconnecting…');
});

function live(video, start, end, at) {
  video.duration = Infinity;
  video.window = [start, end];
  video.currentTime = at;
}

// 2026-12-19, measured on the TV: jumping back at the start made the TV throw its buffer away and
// refetch: the picture moved ~2.3 s later than where the TV starts by itself (~2 s from live).
test('a live channel starts where the TV puts it: no jump, so the picture moves at once', () => {
  const { video, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 58, 84, 83.7);
  video.fire('loadedmetadata');
  video.fire('playing');
  assert.equal(video.currentTime, 83.7);
});

test('a stall near live that shows Buffering… jumps back 16 s, where the server has already published', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 58, 84, 83.7);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(599);
  assert.equal(video.currentTime, 83.7, 'a short wait is left alone');
  clock.tick(1);
  assert.equal(states.at(-1), 'buffering:Buffering…');
  assert.equal(video.currentTime, 68);
});

test('a frozen picture near live jumps back as soon as the watchdog notices', () => {
  const { video, clock, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 58, 84, 82);
  video.fire('playing');
  video.running = false;
  clock.tick(1750);
  assert.equal(video.currentTime, 68);
});

test('a short live window jumps back only as far as it allows', () => {
  const { video, clock, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 0, 12, 11);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(600);
  assert.equal(video.currentTime, 4, 'keeps 4 s from the start of the window, which is about to be dropped');
});

test('already far enough behind live, or a recorded video: a stall does not jump back', () => {
  const s1 = setup();
  s1.tuner.tune(A, s1.listener);
  live(s1.video, 202, 228, 210);
  s1.video.fire('playing');
  s1.video.fire('waiting');
  s1.clock.tick(600);
  assert.equal(s1.video.currentTime, 210);
  const s2 = setup();
  s2.tuner.tune(B, s2.listener);
  s2.video.duration = 600; s2.video.window = [0, 600]; s2.video.currentTime = 0;
  s2.video.fire('playing');
  s2.video.fire('waiting');
  s2.clock.tick(600);
  assert.equal(s2.video.currentTime, 0);
});

test('the jump back happens once per load: later stalls use the usual fixes', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 58, 84, 83.7);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(600);
  assert.equal(video.currentTime, 68);
  video.fire('seeked');
  video.fire('playing');
  clock.tick(1000);
  assert.equal(states.at(-1), 'playing:');
  video.window = [70, 96];
  video.currentTime = 95;                    // somehow back near live
  video.fire('waiting');
  clock.tick(600);
  assert.equal(video.currentTime, 95);
});

test('falling out of the live window jumps back in', () => {
  const { video, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 58, 84, 70);
  video.fire('playing');
  video.window = [90, 116];        // the window moved on while we were stuck
  video.fire('timeupdate');
  assert.equal(video.currentTime, 100);
});

// ----- probing before tuning -----
const tick = () => new Promise((r) => setImmediate(r));
const THREE = { id: 'three', n: 'Three', s: [{ u: 'https://t/1.m3u8' }, { u: 'https://t/2.m3u8' }, { u: 'https://t/3.m3u8' }] };

function fakeProbe(known) {
  const calls = [];
  return {
    calls,
    known: (u) => (known && known[u]) || null,
    race(urls, ms, onUpdate, audio) {
      const results = (kinds, extra) => urls.map((u, i) => Object.assign({ url: u, kind: kinds[i] }, (extra || [])[i]));
      return new Promise((resolve) => calls.push({ urls, ms, audio,
        answer: (kinds, extra) => resolve(results(kinds, extra)),
        partial: (kinds) => onUpdate && onUpdate(results(kinds)) }));
    },
  };
}

function probed() {
  const video = fakeVideo(), states = [], probe = fakeProbe(), played = [];
  const clock = fakeClock((ms) => { if (video.running) video.currentTime += ms / 1000; });
  const load = video.load;
  video.load = () => { if (video.getAttribute('src')) played.push(video.getAttribute('src')); load(); };
  const tuner = new App.Tuner(video, { startTimeout: 12000, probedStartMs: 8000, probeMs: 4000, stallDelay: 600, stuckMs: 10000, timers: clock, probe });
  const listener = (s) => states.push(s.type + ':' + (s.source || s.note || s.reason || s.height || '') + (s.total ? '/' + s.total : ''));
  return { video, clock, states, tuner, listener, probe, played };
}

test('fast start: the first URL goes to <video> at once while every URL is checked', () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  assert.deepEqual(t.states, ['tuning:1/3']);
  assert.deepEqual(t.played, ['https://t/1.m3u8'], 'no waiting for the check');
  assert.deepEqual(t.probe.calls[0].urls, ['https://t/1.m3u8', 'https://t/2.m3u8', 'https://t/3.m3u8']);
  assert.equal(t.probe.calls[0].ms, 4000);
});

test('fast start: a URL the check finds dead or blocked is dropped at once for a live one', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['dead', 'forbidden', 'alive']);
  await tick();
  assert.deepEqual(t.played, ['https://t/1.m3u8', 'https://t/3.m3u8']);
  assert.equal(t.states.at(-1), 'tuning:2/2');
});

test('fast start: the first answer is enough: a dead URL is dropped before slow URLs answer', () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].partial(['dead', 'pending', 'pending']);
  assert.equal(t.video.getAttribute('src'), 'https://t/2.m3u8');
});

test('fast start: a URL the check is unsure of keeps its chance', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['unknown', 'alive', 'alive']);
  await tick();
  assert.deepEqual(t.played, ['https://t/1.m3u8']);
});

test('fast start: a server error is left for a URL the check found alive', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['transient', 'unknown', 'alive']);
  await tick();
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
});

test('fast start: fallbacks follow the check: alive, then unsure, then server errors', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['unknown', 'transient', 'alive']);
  await tick();
  assert.equal(t.video.getAttribute('src'), 'https://t/1.m3u8');
  t.video.fire('error');
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
  t.video.fire('error');
  assert.equal(t.video.getAttribute('src'), 'https://t/2.m3u8');
});

test('fast start: an unchecked URL gets 12 s to start, one the check found alive 8 s', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['dead', 'alive', 'unknown']);
  await tick();
  assert.equal(t.video.getAttribute('src'), 'https://t/2.m3u8');
  t.clock.tick(7999);
  assert.equal(t.video.getAttribute('src'), 'https://t/2.m3u8');
  t.clock.tick(1);
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
  t.clock.tick(11999);
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
  t.clock.tick(1);
  assert.equal(t.states.at(-1), 'offair:down');
});

test('fast start: all dead is off-air at once, with the reason', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['dead', 'invalid', 'dead']);
  await tick();
  assert.equal(t.states.at(-1), 'offair:gone');
  assert.equal(t.video.getAttribute('src'), null);
});

test('fast start: blocked in this country is reported as such', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['forbidden', 'dead', 'forbidden']);
  await tick();
  assert.equal(t.states.at(-1), 'offair:geo');
});

test('fast start: an answer for a channel the viewer already left is ignored', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.tuner.tune(A, t.listener);
  t.probe.calls[0].answer(['dead', 'dead', 'dead']);
  await tick();
  assert.equal(t.video.getAttribute('src'), 'https://a/1.m3u8');
  assert.equal(t.states.at(-1), 'tuning:1/2');
});

test('fast start: once the picture plays, a late answer never switches it', async () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.video.fire('playing');
  t.probe.calls[0].answer(['forbidden', 'alive', 'alive']);
  await tick();
  assert.equal(t.video.getAttribute('src'), 'https://t/1.m3u8');
  assert.equal(t.states.at(-1), 'playing:');
});

test('fast start: a probe that never answers changes nothing: <video> tries in catalog order', () => {
  const t = probed();
  t.tuner.tune(THREE, t.listener);
  t.clock.tick(12000);
  assert.deepEqual(t.played, ['https://t/1.m3u8', 'https://t/2.m3u8']);
});

test('fast start: answers already known (warmed neighbours) pick the first URL before loading', () => {
  const video = fakeVideo(), states = [], played = [];
  const load = video.load;
  video.load = () => { if (video.getAttribute('src')) played.push(video.getAttribute('src')); load(); };
  const probe = fakeProbe({ 'https://t/1.m3u8': { url: 'https://t/1.m3u8', kind: 'dead' }, 'https://t/2.m3u8': { url: 'https://t/2.m3u8', kind: 'alive', target: 4 } });
  const tuner = new App.Tuner(video, { probeMs: 4000, probedStartMs: 8000, startTimeout: 12000, timers: fakeClock(), probe });
  tuner.tune(THREE, (st) => states.push(st.type));
  assert.deepEqual(played, ['https://t/2.m3u8']);
});

test('fast start: every URL already known dead is off-air without loading anything', () => {
  const video = fakeVideo(), states = [];
  const dead = (u) => ({ url: u, kind: 'dead' });
  const probe = fakeProbe({ 'https://a/1.m3u8': dead('https://a/1.m3u8'), 'https://a/2.m3u8': dead('https://a/2.m3u8') });
  const tuner = new App.Tuner(video, { probeMs: 4000, timers: fakeClock(), probe });
  tuner.tune(A, (st) => states.push(st.type + ':' + (st.reason || '')));
  assert.deepEqual(states, ['offair:gone']);
  assert.equal(video.loads, 0);
});

// ----- remembering URLs -----
function memory(good, fails) {
  const m = { good: Object.assign({}, good), fails: Object.assign({}, fails), log: [] };
  return Object.assign(m, {
    goodUrl: (id) => m.good[id] || null,
    setGoodUrl: (id, u) => { m.good[id] = u; m.log.push('good ' + u); },
    urlFailed: (u, k) => { m.fails[u] = k; m.log.push(k + ' ' + u); },
    urlFailure: (u) => m.fails[u] || null,
  });
}

function remembering(mem, withProbe) {
  const video = fakeVideo(), clock = fakeClock(), states = [], probe = withProbe ? fakeProbe() : undefined;
  const tuner = new App.Tuner(video, { startTimeout: 12000, probedStartMs: 8000, probeMs: 4000, stuckMs: 10000, stallDelay: 600, timers: clock, probe, memory: mem });
  return { video, clock, states, tuner, probe, listener: (s) => states.push(s.type) };
}

test('memory: the URL that worked last time is tried first', () => {
  const t = remembering(memory({ three: 'https://t/3.m3u8' }));
  t.tuner.tune(THREE, t.listener);
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
});

test('memory: URLs that failed recently go last', () => {
  const t = remembering(memory({}, { 'https://t/1.m3u8': 'video' }));
  t.tuner.tune(THREE, t.listener);
  assert.equal(t.video.getAttribute('src'), 'https://t/2.m3u8');
  t.video.fire('error');
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
  t.video.fire('error');
  assert.equal(t.video.getAttribute('src'), 'https://t/1.m3u8');
});

test('memory: the remembered URL starts at once; the check orders the fallbacks, memory breaks ties', async () => {
  const t = remembering(memory({ three: 'https://t/3.m3u8' }), true);
  t.tuner.tune(THREE, t.listener);
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8');
  const asked = t.probe.calls[0].urls;
  assert.equal(asked[0], 'https://t/3.m3u8', 'the remembered URL is checked as the first choice');
  const kinds = { 'https://t/1.m3u8': 'unknown', 'https://t/2.m3u8': 'alive', 'https://t/3.m3u8': 'unknown' };
  t.probe.calls[0].answer(asked.map((u) => kinds[u]));
  await tick();
  assert.equal(t.video.getAttribute('src'), 'https://t/3.m3u8', 'unsure is no reason to leave it');
  t.video.fire('error');
  assert.equal(t.video.getAttribute('src'), 'https://t/2.m3u8', 'alive before unsure');
});

test('memory: playing records the good URL; failures are recorded with their kind', async () => {
  const mem = memory();
  const t = remembering(mem, true);
  t.tuner.tune(THREE, t.listener);
  t.probe.calls[0].answer(['forbidden', 'alive', 'alive']);
  await tick();
  t.video.fire('error');                                  // 2 fails in <video>
  t.video.fire('playing');                                // 3 plays
  assert.deepEqual(mem.log, ['forbidden https://t/1.m3u8', 'video https://t/2.m3u8', 'good https://t/3.m3u8']);
});

// ----- watchdog: the picture's clock, not the TV's events -----
test('watchdog: a picture that freezes without any event is noticed after 1.5 s', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  clock.tick(3000);
  assert.equal(states.at(-1), 'playing:');
  video.running = false;            // frozen, and the TV says nothing
  clock.tick(1250);
  assert.equal(states.at(-1), 'playing:');
  clock.tick(500);
  assert.equal(states.at(-1), 'buffering:Buffering…');
});

test('watchdog: a frozen picture with buffer ahead is nudged forward, not reloaded', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  clock.tick(1000);
  video.running = false;
  const t = video.currentTime;
  video.ranges = [[0, t + 8]];
  clock.tick(1750);                 // stall noticed
  clock.tick(1000);
  assert.equal(video.currentTime, t, 'no nudge in the first 2 s: the TV may just be refilling');
  clock.tick(1000);
  assert.ok(Math.abs(video.currentTime - (t + 0.1)) < 1e-9, 'nudged +0.1');
  assert.equal(states.at(-1), 'buffering:Buffering…', 'our own nudge is not progress');
  clock.tick(1000);
  assert.ok(Math.abs(video.currentTime - (t + 0.3)) < 1e-9, 'then +0.2');
  video.running = true;             // it moves again
  clock.tick(500);
  assert.equal(states.at(-1), 'playing:');
  assert.equal(video.loads, 1);
});

test('watchdog: a hole in the buffer is jumped over', () => {
  const { video, clock, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  clock.tick(1000);
  video.running = false;
  video.ranges = [[0, video.currentTime], [video.currentTime + 2, video.currentTime + 12]];
  const next = video.ranges[1][0];
  clock.tick(2750);
  assert.ok(Math.abs(video.currentTime - (next + 0.1)) < 1e-9);
});

test('watchdog: a picture left behind the live window jumps back in', () => {
  const { video, clock, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 0, 30, 14);
  video.fire('playing');            // already 16 s behind: no seek
  video.running = false;
  video.window = [40, 70];
  clock.tick(2750);
  assert.equal(video.currentTime, 54);
});

test('watchdog: when the server stops publishing, go to the next URL without reloading', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 0, 30, 14);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(10600);                // the live window never moved
  assert.equal(video.getAttribute('src'), 'https://a/2.m3u8');
  assert.ok(!states.includes('buffering:Reconnecting…'), states.join());
});

test('watchdog: a live window that keeps moving is reloaded first, as before', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 0, 30, 14);
  video.fire('playing');
  video.fire('waiting');
  video.window = [10, 40];
  clock.tick(10600);
  assert.equal(states.at(-1), 'buffering:Reconnecting…');
  assert.equal(video.getAttribute('src'), 'https://a/1.m3u8');
});

test('a network error while watching reconnects once before trying the next URL', () => {
  const { video, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  video.fire('error');
  assert.equal(states.at(-1), 'buffering:Reconnecting…');
  assert.equal(video.getAttribute('src'), 'https://a/1.m3u8');
  video.fire('error');
  assert.equal(video.getAttribute('src'), 'https://a/2.m3u8');
});

test("a live stream that 'ends' is reconnected", () => {
  const { video, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  video.fire('ended');
  assert.equal(states.at(-1), 'buffering:Reconnecting…');
});

test('watchdog: nothing is checked once stopped or off-air', () => {
  const { video, clock, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  tuner.stop();
  video.currentTime = 5;
  video.ranges = [[0, 20]];
  clock.tick(30000);
  assert.equal(video.currentTime, 5, 'no nudges after stop');
});

// ----- the cushion follows the stream's own segment length -----
async function playingProbed(extra, win, steady) {
  const t = probed();
  t.tuner.tune(ONE, t.listener);
  t.probe.calls[0].answer(['alive'], [extra]);
  await tick();
  live(t.video, win[0], win[1], win[2]);
  t.video.fire('playing');
  if (steady) return t;
  t.video.fire('waiting');
  t.clock.tick(600);                         // a stall: the jump back to the cushion
  return t;
}

test('cushion: three segments behind live (10 s segments: 30 s)', async () => {
  const t = await playingProbed({ target: 10 }, [0, 60, 59]);
  assert.equal(t.video.currentTime, 30);
});

test('cushion: the stream\'s own HOLD-BACK wins', async () => {
  const t = await playingProbed({ target: 6, holdBack: 24.5 }, [0, 60, 59]);
  assert.equal(t.video.currentTime, 35.5);
});

test('cushion: never less than 12 s, never closer than 4 s to the window start', async () => {
  const short = await playingProbed({ target: 2 }, [0, 60, 59]);
  assert.equal(short.video.currentTime, 48);
  const narrow = await playingProbed({ target: 10 }, [0, 26, 25]);
  assert.equal(narrow.video.currentTime, 4);
});

test('cushion: grows by 1 s after each stall on a stream that keeps stalling', async () => {
  const t = await playingProbed({ target: 6 }, [0, 60, 59]);   // 18 s: at 42
  assert.equal(t.video.currentTime, 42);
  t.video.fire('seeked');
  t.clock.tick(1000);
  t.video.currentTime += 1; t.video.running = true;
  t.video.fire('timeupdate');                                  // recovered
  t.video.window = [100, 160];                                 // fell out of the window
  t.video.fire('timeupdate');
  assert.equal(t.video.currentTime, 141, '19 s behind now');
});

test('cushion: drifting far behind live jumps forward again, at most every 5 s', async () => {
  const t = await playingProbed({ target: 6 }, [0, 60, 59], true);   // 18 s, no stalls
  t.video.window = [0, 200];
  t.video.currentTime = 150;                                   // 50 s behind (> 18 + 12)
  t.clock.tick(250);
  assert.ok(Math.abs(t.video.currentTime - 182) < 0.3, String(t.video.currentTime));
  t.video.window = [0, 300];
  t.clock.tick(2000);
  assert.ok(t.video.currentTime < 200, 'not again within 5 s');
  t.clock.tick(3500);
  assert.ok(Math.abs(t.video.currentTime - 282) < 1, String(t.video.currentTime));
});

test('diagnostics: the tuner logs what it decided, with the channel and host', async () => {
  const entries = [];
  const video = fakeVideo(), states = [], probe = fakeProbe();
  const clock = fakeClock((ms) => { if (video.running) video.currentTime += ms / 1000; });
  const tuner = new App.Tuner(video, { timers: clock, probe, probeMs: 4000, stuckMs: 10000, stallDelay: 600, pollMs: 250, stallMs: 1500, log: (e) => entries.push(e) });
  tuner.tune(THREE, (s) => states.push(s));
  probe.calls[0].answer(['dead', 'alive', 'forbidden'], [{ ms: 300 }, { ms: 420 }, { ms: 900 }]);
  await tick();
  video.fire('playing');
  clock.tick(1000);
  video.running = false;
  video.ranges = [[0, video.currentTime + 5]];
  clock.tick(4000);                       // frozen 1.5 s = stall, +2 s = first nudge
  const evs = entries.map((e) => e.ev);
  assert.deepEqual(evs.slice(0, 5), ['load', 'probe', 'load', 'playing', 'stall']);
  assert.ok(evs.includes('nudge'), evs.join());
  assert.equal(entries[1].ch, 'three');
  assert.equal(entries[1].d, 'dead 300ms, alive 420ms, forbidden 900ms');
  assert.equal(entries[2].host, 't');
});

// ----- seen on the TV (2026-12-18 diagnostics): our own seeks set off 'waiting' loops -----
test("TV: the refill after our jump back gets no nudges, even after 'seeked'", () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  live(video, 0, 30, 29.5);
  video.fire('playing');
  video.fire('waiting');
  clock.tick(600);                           // at the edge: we jump back to 14
  assert.equal(video.currentTime, 14);
  video.fire('seeked');                      // webOS: right away...
  video.fire('waiting');                     // ...then it refills
  clock.tick(3000);
  assert.equal(video.currentTime, 14, 'no nudges');
  video.fire('playing');
  clock.tick(1000);
  assert.equal(states.at(-1), 'playing:');
});

test('TV: a nudge does not set off the next stall', () => {
  const { video, clock, states, tuner, listener } = setup();
  const seeks = [];
  tuner.tune(A, listener);
  video.fire('playing');
  clock.tick(1000);
  video.ranges = [[0, 30]];
  video.fire('waiting');                     // a real stall, buffer ahead
  clock.tick(2600);                          // nudged once
  const after = video.currentTime;
  video.fire('seeked');
  video.fire('playing');                     // the TV takes the nudge...
  video.fire('waiting');                     // ...refills for it...
  clock.tick(800);
  video.fire('playing');                     // ...and plays on
  clock.tick(5000);
  assert.ok(video.currentTime > after + 4, 'playing on');
  assert.equal(states.filter((s) => s === 'buffering:Buffering…').length, 1, states.join());
});

// ----- final review fixes -----
test("a 'playing' event in a frozen stall does not cancel the reload", () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  clock.tick(1000);
  video.running = false;                       // the picture freezes
  video.ranges = [[0, video.currentTime + 5]];
  clock.tick(1750);                            // stall noticed
  for (let i = 0; i < 6; i++) {                // the TV says 'playing' after each nudge, still frozen
    clock.tick(2000);
    video.fire('seeked');
    video.fire('playing');
    video.running = false;                     // ...but nothing moves
  }
  assert.ok(states.includes('buffering:Reconnecting…'), states.join());
});

test("a stall that ends with 'playing' and a moving picture grows the cushion", () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  video.fire('playing');
  clock.tick(1000);
  video.ranges = [[0, 30]];
  video.fire('waiting');
  clock.tick(1000);
  assert.equal(tuner.extra, 0);
  video.fire('playing');
  clock.tick(500);                             // the picture moves again
  assert.equal(tuner.extra, 1, 'one more second of cushion');
  assert.equal(states.at(-1), 'playing:');
});

test('fast start: when <video> gives up before the check answers, the check still says why', async () => {
  const t = probed();
  t.tuner.tune(A, t.listener);
  t.video.fire('error');
  t.video.fire('error');                     // both refused before the check answered
  assert.equal(t.states.at(-1), 'tuning:2/2', 'no verdict yet');
  assert.equal(t.video.getAttribute('src'), null, 'nothing left playing');
  t.probe.calls[0].answer(['forbidden', 'forbidden']);
  await tick();
  assert.equal(t.states.at(-1), 'offair:geo');
});

test('fast start: ...and if the check never answers, off-air after its time limit', () => {
  const t = probed();
  t.tuner.tune(A, t.listener);
  t.video.fire('error');
  t.video.fire('error');
  t.clock.tick(4999);
  assert.equal(t.states.at(-1), 'tuning:2/2');
  t.clock.tick(1);
  assert.equal(t.states.at(-1), 'offair:down');
});

test('fast start: while waiting for the verdict, stray events from the emptied player change nothing', async () => {
  const t = probed();
  t.tuner.tune(A, t.listener);
  t.video.fire('error');
  t.video.fire('error');                     // waiting for the check now, nothing loaded
  t.video.fire('playing');
  t.video.fire('error');
  assert.equal(t.states.at(-1), 'tuning:2/2');
  t.probe.calls[0].answer(['forbidden', 'forbidden']);
  await tick();
  assert.equal(t.states.at(-1), 'offair:geo');
});

// Moving along a guide: tearing the decoder down (load()) blocks a TV for a moment on every
// arrow press, so the preview is only paused; the next tune-in replaces the stream.
test('hush pauses the stream and stops reporting, without freeing the decoder', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(A, listener);
  const src = video.getAttribute('src');
  tuner.hush();
  assert.equal(video.paused, true);
  assert.equal(video.getAttribute('src'), src);
  assert.equal(tuner.state.type, 'idle');
  clock.tick(20000);
  video.fire('error');
  assert.deepEqual(states, ['tuning:1']);
  tuner.tune(A, listener);                     // the same channel again: a fresh tune-in
  assert.deepEqual(states, ['tuning:1', 'tuning:1']);
});

// ----- audio mode: a channel marked `r` is sound only -----
const RADIO = { id: 'radio', n: 'Radio', r: 1, s: [{ u: 'https://r/live' }] };

async function radio(win) {
  const t = probed();
  t.tuner.tune(RADIO, t.listener);
  t.probe.calls[0].answer(['alive'], [{ stream: true }]);
  await tick();
  live(t.video, win[0], win[1], 0);
  t.seeks = [];
  let at = 0;
  Object.defineProperty(t.video, 'currentTime', { get: () => at, set: (v) => { if (!t.video.running) t.seeks.push(v); at = v; } });
  t.video.fire('playing');
  return t;
}

test('audio: the check is told when a channel is sound only', () => {
  const t = probed();
  t.tuner.tune(RADIO, t.listener);
  t.tuner.tune(ONE, t.listener);
  assert.deepEqual(t.probe.calls.map((c) => !!c.audio), [true, false]);
});

// Chromium, 2026-12-24: an endless MP3 has a live window of [0, Infinity]; seeking to its end threw every 5 s.
test('a stream whose live window has no end plays on without a jump', () => {
  const { video, clock, states, tuner, listener } = setup();
  tuner.tune(ONE, listener);
  live(video, 0, Infinity, 0);
  video.fire('playing');
  clock.tick(20000);
  assert.ok(Math.abs(video.currentTime - 20) < 0.01, String(video.currentTime));
  video.fire('waiting');
  clock.tick(600);
  assert.equal(states.at(-1), 'buffering:Buffering…');
  assert.ok(Math.abs(video.currentTime - 20) < 0.01, String(video.currentTime));
});

test('audio: an endless station is never moved, even far behind what the TV calls live', async () => {
  const t = await radio([0, 300]);
  t.clock.tick(6000);
  assert.ok(Math.abs(t.video.currentTime - 6) < 0.01, String(t.video.currentTime));
});

test('audio: a silent station is not nudged; it reconnects after 10 s', async () => {
  const t = await radio([0, Infinity]);
  t.clock.tick(1000);
  t.video.ranges = [[0, 1], [3, 9]];
  t.video.fire('waiting');
  t.clock.tick(10000);
  assert.deepEqual(t.seeks, [], 'a jump could make the server start over');
  assert.equal(t.states.at(-1), 'buffering:Buffering…');
  t.clock.tick(600);
  assert.equal(t.states.at(-1), 'buffering:Reconnecting…');
  assert.deepEqual(t.played, ['https://r/live', 'https://r/live']);
});

// LG webOS 5, 2026-12-24: an endless MP3 played, but took 10.6 s to start; a TV channel's 8 s would give up on it.
test('audio: a station gets 20 s to start, also when it is known to work and when it reconnects', async () => {
  const t = probed();
  t.probe.known = (u) => ({ url: u, kind: 'alive', stream: true });
  t.tuner.tune(RADIO, t.listener);
  t.probe.calls[0].answer(['alive'], [{ stream: true }]);
  await tick();
  t.clock.tick(19000);
  assert.equal(t.states.at(-1), 'tuning:1/1');
  t.video.fire('playing');
  t.clock.tick(300);                               // heard
  t.video.fire('ended');
  assert.equal(t.states.at(-1), 'buffering:Reconnecting…');
  t.clock.tick(19999);
  assert.equal(t.states.at(-1), 'buffering:Reconnecting…');
  t.clock.tick(1);
  assert.equal(t.states.at(-1), 'offair:down');
});

// LG webOS 5, 2026-12-24: 'playing' came after 2.3 s, the sound (and the clock) 7.5 s later.
test('audio: a station counts as playing once its clock moves, not when the TV says so', () => {
  const t = setup();
  t.tuner.tune(RADIO, t.listener);
  t.video.fire('playing');
  t.video.running = false;                         // the TV said so, but nothing is heard yet
  t.clock.tick(5000);
  t.video.fire('playing');
  t.video.running = false;
  t.clock.tick(2000);
  assert.deepEqual(t.states, ['tuning:1']);
  t.video.running = true;
  t.clock.tick(500);
  assert.deepEqual(t.states, ['tuning:1', 'playing:']);
  t.clock.tick(30000);
  assert.equal(t.states.length, 2, 'the start limit is off');
});

test('audio: a station that says it plays but never moves is given up after 20 s', () => {
  const t = setup();
  t.tuner.tune(RADIO, t.listener);
  t.video.fire('playing');
  t.video.running = false;
  t.clock.tick(19000);
  assert.equal(t.states.at(-1), 'tuning:1');
  t.clock.tick(1500);
  assert.equal(t.states.at(-1), 'offair:');
});
