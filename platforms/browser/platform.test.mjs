// Desktop browser adapter (preview, Playwright, CI): keyboard keys stand in for the remote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../../test/load-browser.mjs';

const Platform = () => loadApp([], { platform: 'browser' }).Platform;

test('keyboard: Escape is Back, PageUp/PageDown are CH+/CH-, y is Yellow, b is Blue', () => {
  const k = Platform().keys;
  assert.equal(k[27], 'back');
  assert.equal(k[33], 'chup');
  assert.equal(k[34], 'chdown');
  assert.equal(k[89], 'fav');
  assert.equal(k[66], 'blue');
});

test('exit closes the window', () => {
  let closed = false;
  Platform().exit({ close: () => { closed = true; } });
  assert.equal(closed, true);
});
