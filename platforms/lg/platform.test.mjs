// LG (webOS) adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../../test/load-browser.mjs';

const Platform = () => loadApp([], { platform: 'lg' }).Platform;

test('LG remote keys: Back, CH+/CH- and the colour buttons', () => {
  const k = Platform().keys;
  assert.equal(k[461], 'back');
  assert.equal(k[33], 'chup');
  assert.equal(k[34], 'chdown');
  assert.equal(k[405], 'fav');
});

test('onResume listens for webOS relaunch (app reopened from the home bar)', () => {
  const heard = {};
  const fn = () => {};
  Platform().onResume({ document: { addEventListener: (type, f) => { heard[type] = f; } } }, fn);
  assert.equal(heard.webOSRelaunch, fn);
});

test('onResume without a document does not throw', () => {
  assert.doesNotThrow(() => Platform().onResume({}, () => {}));
});

test('exit closes the window', () => {
  let closed = false;
  Platform().exit({ close: () => { closed = true; } });
  assert.equal(closed, true);
});
