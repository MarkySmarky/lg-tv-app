import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, memoryStorage } from './load-browser.mjs';

const App = loadApp(['diag.js']);

test('diagnostics keep the last 200 entries and survive a restart', () => {
  let t = 0;
  const storage = memoryStorage();
  const d = new App.Diag(storage, () => t, (fn) => fn());
  for (let i = 0; i < 205; i++) { t = i; d.log({ ev: 'e' + i }); }
  const back = new App.Diag(storage, () => t).dump();
  assert.equal(back.length, 200);
  assert.equal(back[0].ev, 'e5');
  assert.equal(back[199].ev, 'e204');
  assert.equal(back[199].t, 204);
});

test('diagnostics survive broken storage', () => {
  const d = new App.Diag(memoryStorage({ 'livetv.diag': 'not json' }), () => 1, (fn) => fn());
  d.log({ ev: 'x' });
  assert.equal(d.dump().length, 1);
});

test('diagnostics are written together a moment later, or on flush', () => {
  const storage = memoryStorage(), later = [];
  let writes = 0;
  const set = storage.setItem;
  storage.setItem = (k, v) => { writes++; set(k, v); };
  const d = new App.Diag(storage, () => 1, (fn) => later.push(fn));
  d.log({ ev: 'a' });
  d.log({ ev: 'b' });
  assert.equal(writes, 0);
  assert.equal(later.length, 1);
  later[0]();
  assert.equal(writes, 1);
  assert.equal(new App.Diag(storage, () => 1).dump().length, 2);
  d.log({ ev: 'c' });
  d.flush();
  assert.equal(writes, 2);
  assert.equal(new App.Diag(storage, () => 1).dump().length, 3);
});
