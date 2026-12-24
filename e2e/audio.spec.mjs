// Audio-only stations, with Chromium's real player and a real endless stream (the other scenarios use a pretend player).
// The stream is AAC, not MP3: Chromium 161 starts an MP3 only once the file has ended, so never an endless one
// (measured 2026-12-24 with a bare <video>; 159 starts both).
import { createServer } from 'node:http';
import { test as base, expect } from '@playwright/test';
import { catalog } from './fixtures.mjs';

// One silent AAC frame: stereo, 44.1 kHz, 23 ms, 16 bytes (7 of them the ADTS header).
const FRAME = Buffer.from('fff15080021ffc210049900219002380', 'hex');
const frames = (n) => Buffer.concat(Array(n).fill(FRAME));

const test = base.extend({
  // A station that never stops sending. station.open: the connections open now; station.asked: all there were.
  station: async ({}, use) => {
    const station = { asked: 0, open: 0 };
    const server = createServer((req, res) => {
      station.asked++; station.open++;
      res.writeHead(200, { 'Content-Type': 'audio/aac', 'Access-Control-Allow-Origin': '*' });
      res.write(frames(4096));                                         // 64 KB at once, as Icecast sends
      const more = setInterval(() => res.write(frames(9)), 200);
      res.on('close', () => { clearInterval(more); station.open--; });
    });
    await new Promise((up) => server.listen(0, 'localhost', up));
    station.url = `http://localhost:${server.address().port}/live`;
    await use(station);
    server.closeAllConnections();
    server.close();
  },
});

test('an endless station plays on one connection, with no errors', async ({ page, station }) => {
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
