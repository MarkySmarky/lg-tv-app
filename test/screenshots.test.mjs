// The README's rooms: the app's real screen on a rendered TV, and its light on the room (scripts/screenshots/room.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, light, onto } from '../scripts/screenshots/room.mjs';

const flat = (width, height, rgb) => ({ width, height, data: Uint8Array.from({ length: width * height * 3 }, (_, i) => rgb[i % 3]) });
const pixel = (img, x, y) => [...img.data.subarray((y * img.width + x) * 3, (y * img.width + x) * 3 + 3)];
const corners = [[20, 10], [80, 14], [78, 46], [22, 50]];

test('a point on the TV finds its place on the screen, corner for corner', () => {
  const place = onto(corners);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
    const [x, y] = place(...corners[i]);
    assert.ok(Math.abs(x - u) < 1e-6 && Math.abs(y - v) < 1e-6, `corner ${i}: ${x}, ${y}`);
  });
});

test('the TV shows the screen as it is, and the room takes its colour', () => {
  const room = { base: flat(100, 60, [90, 90, 90]), glow: flat(100, 60, [90, 90, 90]), corners };
  const red = light(room, flat(192, 108, [220, 30, 30])), off = light(room, flat(192, 108, [0, 0, 0]));
  assert.deepEqual(pixel(red, 50, 30), [220, 30, 30]);
  assert.deepEqual(pixel(off, 50, 30), [0, 0, 0]);
  const wall = pixel(red, 5, 30), dark = pixel(off, 5, 30);
  assert.ok(wall[0] > dark[0] + 5, 'a red screen makes the wall redder');
  assert.ok(wall[0] - dark[0] > 3 * (wall[2] - dark[2]), 'and hardly bluer');
});

test('each side of the room takes the colour of its side of the screen', () => {
  const screen = flat(192, 108, [0, 0, 0]);
  for (let i = 0; i < 192 * 108; i++) screen.data[i * 3 + (i % 192 < 96 ? 0 : 2)] = 255;   // red on the left, blue on the right
  const lit = light({ base: flat(100, 60, [0, 0, 0]), glow: flat(100, 60, [120, 120, 120]), corners }, screen);
  const left = pixel(lit, 5, 30), right = pixel(lit, 95, 30);
  assert.ok(left[0] > left[2] * 1.5 && right[2] > right[0] * 1.5, `${left} and ${right}`);
});

test('a room picture keeps light brighter than white, as a lamp is', () => {
  assert.equal(decode(0), 0);
  assert.ok(decode(255) > 2);
});
