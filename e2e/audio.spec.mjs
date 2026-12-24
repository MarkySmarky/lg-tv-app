// Audio-only stations, with Chromium's real player and a real endless MP3 (the other scenarios use a pretend player).
import { createServer } from 'node:http';
import { test as base, expect } from '@playwright/test';
import { catalog } from './fixtures.mjs';

// One silent MP3 frame: 128 kbit/s, 44.1 kHz, 26 ms.
const FRAME = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413)]);
const frames = (n) => Buffer.concat(Array(n).fill(FRAME));

const test = base.extend({
  // A station that never stops sending. station.open: the connections open now; station.asked: all there were.
  station: async ({}, use) => {
    const station = { asked: 0, open: 0 };
    const server = createServer((req, res) => {
      station.asked++; station.open++;
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Access-Control-Allow-Origin': '*' });
      res.write(frames(Number(new URL(req.url, station.url).searchParams.get('burst')) || 1000));   // a burst first, as real stations send
      const more = setInterval(() => res.write(frames(8)), 200);
      res.on('close', () => { clearInterval(more); station.open--; });
    });
    await new Promise((up) => server.listen(0, 'localhost', up));
    station.url = `http://localhost:${server.address().port}/live`;
    await use(station);
    server.closeAllConnections();
    server.close();
  },
});

test('an endless MP3 station plays on one connection, with no errors', async ({ page, station }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/data/catalog.json', (r) => r.fulfill({ json: catalog }));
  await page.route(/^https:/, (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('.home .tile.focused')).toBeVisible();

  await page.evaluate((u) => {
    App.ctx.tuner.setMuted(true);        // Chromium starts sound by itself only when muted
    App.ctx.tuner.tune({ id: 'radio', n: 'Radio', r: 1, s: [{ u }] }, (st) => { window.__state = st.type; });
  }, station.url);
  await expect.poll(() => page.evaluate(() => window.__state)).toBe('playing');
  await expect.poll(() => page.evaluate((u) => (App.ctx.probe.known(u) || {}).kind, station.url)).toBe('alive');
  await expect.poll(() => station.open).toBe(1);                       // the check has hung up

  await page.waitForTimeout(6000);                                     // the jump to live used to fail every 5 s
  expect(await page.evaluate(() => document.getElementById('video').currentTime)).toBeGreaterThan(5);
  expect(await page.evaluate(() => window.__state)).toBe('playing');
  expect(errors).toEqual([]);
  expect(station.asked).toBe(2);                                       // the player, and one short check

  await page.evaluate(() => App.ctx.warm([{ id: 'radio2', n: 'Radio 2', r: 1, s: [{ u: App.ctx.tuner.curSrc + '?2' }] }]));
  await expect.poll(() => station.asked).toBe(3);
  await expect.poll(() => station.open).toBe(1);                       // checking the next station hangs up too
});

// TEMPORARY: how much sound does this Chromium want before it starts? Removed once CI has answered.
for (const burst of [100, 200, 400, 1000]) {
  test(`diagnose: start after a burst of ${burst} frames`, async ({ page, station, browser }) => {
    await page.route(/^https:/, (r) => r.abort());
    await page.goto('/');
    const r = await page.evaluate((u) => new Promise((done) => {
      const v = document.createElement('video'), t = performance.now(), seen = [];
      const at = (what) => seen.push(what + ' ' + Math.round(performance.now() - t));
      for (const e of ['loadedmetadata', 'canplay', 'playing', 'waiting', 'stalled', 'error']) v.addEventListener(e, () => { at(e); if (e === 'playing' || e === 'error') done(seen); });
      setTimeout(() => done(seen.concat('gave up', 'readyState ' + v.readyState, 'networkState ' + v.networkState)), 20000);
      v.muted = true; v.src = u; v.play().catch((e) => at(e.name));
    }), station.url + '?burst=' + burst);
    console.log(`DIAG ${browser.version()} burst ${burst}: ${r.join(', ')}; asked ${station.asked}`);
  });
}
