// tools/radio-test: the page that is opened on a real TV, driven here with the keyboard as the remote. The stations are faked
// (e2e/fixtures.mjs style): only a real TV can say what plays there. This checks that the page asks, records and recovers.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync } from 'node:fs';
import { buildRadio } from '../tools/radio-test/run.mjs';

const dir = buildRadio('browser', mkdtempSync(join(tmpdir(), 'radio-e2e-')));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' };

// play() works in a <video> or <audio> unless the test says that kind of element, or that address, fails.
function fakeMedia() {
  window.RADIO_TIMES = { start: 600, moved: 0.2, saver: 60000, settle: 500, tick: 100, gap: 5000 };
  window.fail = JSON.parse(localStorage.getItem('fail') || '{}');
  const P = HTMLMediaElement.prototype, st = new WeakMap(), of = (m) => st.get(m) || st.set(m, { t: 0, since: 0, on: false }).get(m);
  const now = (s) => s.t + (s.on ? (performance.now() - s.since) / 1000 : 0);
  window.addEventListener('error', (e) => { if (e.isTrusted && e.target instanceof HTMLMediaElement) e.stopImmediatePropagation(); }, true);
  Object.defineProperty(P, 'currentTime', { get() { return now(of(this)); } });
  Object.defineProperty(P, 'paused', { get() { return !of(this).on; } });
  P.load = function () {};
  P.pause = function () { const s = of(this); s.t = now(s); s.on = false; };
  P.play = function () {
    const kind = this.tagName.toLowerCase(), src = this.getAttribute('src'), s = of(this);
    window.playing = this;
    setTimeout(() => {
      if (Object.keys(window.fail).some((k) => (k === kind || src.includes(k)) && window.fail[k])) { this.dispatchEvent(new Event('error')); return; }
      if (window.oneAtATime) document.querySelectorAll('#player > *').forEach((m) => { if (m !== this) m.pause(); });
      s.on = true; s.since = performance.now();
      this.dispatchEvent(new Event('playing'));
    }, 20);
    return Promise.resolve();
  };
  window.setHidden = (h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(fakeMedia);
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'radio.test') return r.fulfill({ status: u.pathname.includes('mp3') ? 200 : 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'x' });
    const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    return r.fulfill({ body: readFileSync(join(dir, f)), contentType: TYPES[f.split('.').pop()] });
  });
  await page.goto('http://radio.test/');
});

const key = (page, ...ks) => ks.reduce((p, k) => p.then(() => page.keyboard.press(k)), Promise.resolve());
const row = (page, name) => page.locator('.row').filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });
const open = async (page, name) => {
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp');
  for (let i = 0; i < 20 && await page.locator('.row.focused .name').textContent() !== name; i++) await key(page, 'ArrowDown');
  await key(page, 'Enter');
};
const title = (page) => page.locator('#title');

test('all formats: asks after each one, and the list shows every result, also after a restart', async ({ page }) => {
  await key(page, 'Enter');
  for (let i = 1; i <= 7; i++) {
    await expect(title(page)).toHaveText('Do you hear music?');
    await key(page, ...(i === 3 ? ['ArrowDown', 'Enter'] : ['Enter']));    // the third one is silent
  }
  await expect(title(page)).toHaveText('Choose a test');
  await expect(page.locator('.result .good')).toHaveCount(6);
  await expect(row(page, 'AAC')).toContainText('Silent');
  await page.reload();
  await expect(page.locator('.result .good')).toHaveCount(6);
});

test('a format only the audio player can play says so, and one that nothing plays is told from a station that is down', async ({ page }) => {
  await page.evaluate(() => { window.fail = { video: true }; });
  await open(page, 'MP3');
  await expect(title(page)).toHaveText('Do you hear music?');
  await key(page, 'Enter');
  await expect(row(page, 'MP3')).toContainText('audio player only');
  await page.evaluate(() => { window.fail = { video: true, audio: true }; });
  await open(page, 'MP3');
  await expect(row(page, 'MP3')).toContainText('Does not play');            // the fake station answers 200
  await open(page, 'AAC');
  await expect(row(page, 'AAC')).toContainText('No answer');                // 404
});

test('screen saver: any button ends the wait and the answer is recorded with its time', async ({ page }) => {
  for (const [name, tag] of [['Screen saver, video player', 'video'], ['Screen saver, audio player', 'audio']]) {
    await open(page, name);
    await expect(title(page)).toHaveText('Put the remote down');
    await expect(page.locator('#player ' + tag)).toHaveCount(1);
    await (tag === 'video' ? key(page, 'x') : page.mouse.click(900, 1060));   // a button, or a click of LG's pointer
    await expect(title(page)).toHaveText('What happened?');
    await key(page, 'Enter');
    await expect(row(page, name)).toContainText('Saver, radio on at about 0:0');
  }
});

test('the long tests use a format that played: a TV without MP3 can still do them', async ({ page }) => {
  await page.evaluate(() => { window.fail = { mp3: true }; });
  await open(page, 'MP3');
  await expect(row(page, 'MP3')).toContainText('Does not play');
  await open(page, 'AAC');
  await expect(title(page)).toHaveText('Do you hear music?');
  await key(page, 'Enter');
  for (const [name, ready] of [['Screen saver, video player', 'Put the remote down'], ['Leave and come back', 'Leave the app now']]) {
    await open(page, name);
    await expect(title(page)).toHaveText(ready);
    expect(await page.evaluate(() => window.playing.getAttribute('src'))).toContain('aaclc');
    await key(page, 'Escape', 'Escape');
  }
});

test('leave and come back: says whether the radio went on by itself or needed a new start', async ({ page }) => {
  const go = async (pauseIt) => {
    await open(page, 'Leave and come back');
    await expect(title(page)).toHaveText('Leave the app now');
    await page.evaluate(() => window.setHidden(true));
    if (pauseIt) await page.evaluate(() => { window.playing.pause(); });
    await page.evaluate(() => window.setHidden(false));
    await expect(title(page)).toHaveText('Did the radio go on while you were away?');
    await key(page, 'Enter');
  };
  await go(false);
  await expect(row(page, 'Leave and come back')).toContainText('Goes on by itself');
  await go(true);
  await expect(row(page, 'Leave and come back')).toContainText('Goes on after Play');
});

test('leave and come back: a TV that closed the app is noticed at the next start; Back is not taken for that', async ({ page }) => {
  await open(page, 'Leave and come back');
  await expect(title(page)).toHaveText('Leave the app now');
  await key(page, 'Escape');
  await page.reload();
  await expect(row(page, 'Leave and come back')).toContainText('Not tested');
  await open(page, 'Leave and come back');
  await expect(title(page)).toHaveText('Leave the app now');
  await page.reload();
  await expect(row(page, 'Leave and come back')).toContainText('TV closed the app');
});

const BOTH = 'Radio with silent video';

test('radio with silent video: radio in the audio player, a muted video that changes like a preview, then it asks', async ({ page }) => {
  await open(page, BOTH);
  await expect(title(page)).toHaveText('Picture and music?');
  await expect(page.locator('#player audio')).toHaveCount(1);
  await expect(page.locator('#player video')).toHaveCount(1);
  expect(await page.locator('#player video').evaluate((v) => v.muted && !v.paused)).toBe(true);
  expect(await page.locator('#player audio').evaluate((a) => !a.muted && !a.paused)).toBe(true);
  await key(page, 'Enter');
  await expect(row(page, BOTH)).toContainText('Both play');
  await expect(row(page, BOTH)).toContainText('radio in the audio player');
  await expect(page.locator('#player > *')).toHaveCount(0);
});

test('radio with silent video: a TV that plays one thing at a time is recorded without asking', async ({ page }) => {
  await page.evaluate(() => { window.oneAtATime = true; });
  await open(page, BOTH);
  await expect(row(page, BOTH)).toContainText('One at a time');
  await expect(title(page)).toHaveText('Choose a test');
});

test('radio with silent video: when the viewer says no, the radio is tried in a second video player before giving up', async ({ page }) => {
  await open(page, BOTH);
  await expect(title(page)).toHaveText('Picture and music?');
  await key(page, 'ArrowDown', 'Enter');                                   // picture, no music
  await expect(page.locator('#player video')).toHaveCount(2);
  await expect(title(page)).toHaveText('Picture and music?');
  await key(page, 'ArrowDown', 'ArrowDown', 'Enter');                      // music, no picture
  await expect(row(page, BOTH)).toContainText('Radio only');
});

test('radio with silent video: a video that does not play even alone says nothing about the TV', async ({ page }) => {
  await page.evaluate(() => { window.fail = { 'angel-one': true }; });
  await open(page, BOTH);
  await expect(row(page, BOTH)).toContainText('Not tested');
});

test('everything fits on the screen with the longest results', async ({ page }) => {
  await page.evaluate(() => {
    const d = 'video: never started, audio: never started', results = {};
    ['mp3', 'mp3-http', 'aac', 'aacp', 'aacp2', 'hls-aac', 'hls-mp3'].forEach((id) => { results[id] = { how: 'bad', words: 'Does not play', detail: d }; });
    results['saver-video'] = results['saver-audio'] = { how: 'unsure', words: 'Saver, radio on', detail: 'at about 12:34, app hidden at 12:30, app shown at 12:34' };
    results.both = { how: 'bad', words: 'One at a time', detail: 'audio player: radio stopped, video player: video stopped' };
    results.leave = { how: 'good', words: 'Goes on after Play', detail: 'away 100 s, player moved 100 s, silent while away' };
    localStorage.setItem('radio-test', JSON.stringify({ results }));
  });
  await page.reload();
  const bad = await page.locator('.row, .result, #text').evaluateAll((els) => els.filter((e) => {
    const r = e.getBoundingClientRect();
    return r.bottom > 1070 || r.right > 1880 || r.height > 68 && e.className === 'result';
  }).map((e) => e.textContent));
  expect(bad).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});
