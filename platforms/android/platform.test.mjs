// Android (Android TV / Google TV / Fire TV / head unit) adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../../test/load-browser.mjs';

const Platform = () => loadApp([], { platform: 'android' }).Platform;
const same = (actual, expected, msg) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg);

test('Android keys are the forwarded KeyEvent code + 1000 (Fire TV: FF/RW zap, Menu is favorite)', () => {
  same(Platform().keys, { 1004: 'back', 1166: 'chup', 1167: 'chdown', 1090: 'chup', 1089: 'chdown',
    1185: 'fav', 1082: 'fav', 1183: 'red', 1184: 'green', 1186: 'blue' });
});

test('exit uses the wrapper bridge, window.close when there is none', () => {
  let n = 0;
  Platform().exit({ LiveTV: { exit: () => { n++; } }, close: () => { n += 10; } });
  assert.equal(n, 1);
  Platform().exit({ close: () => { n += 10; } });
  assert.equal(n, 11);
});
