// The contract every TV brand in platforms/ must pass. A new folder is picked up automatically:
// copy the closest brand, edit it, and run `npm test` until its group is green.
// The contract in prose: platforms/README.md.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'acorn';
import { brands, readBrand, build } from '../scripts/build.mjs';
import { loadApp } from './load-browser.mjs';

const repo = new URL('../', import.meta.url).pathname;
const STATUSES = ['supported', 'experimental', 'dev'];
const ACTIONS = ['back', 'chup', 'chdown', 'fav', 'red', 'green', 'blue'];
const REQUIRED_ACTIONS = ['back', 'chup', 'chdown', 'fav'];
const SHARED_CODES = ['13', '37', '38', '39', '40'];
const PLATFORM_MEMBERS = ['exit', 'id', 'keys', 'onResume', 'registerKeys'];
const INSTALLER_EXPORTS = ['checks', 'detect', 'install', 'remote'];
const INSTALLER_REQUIRED = ['checks', 'detect', 'install'];

// A window where every property exists and every call is recorded: exit() must do *something*.
function recordingWindow() {
  const calls = [];
  const node = (path) => new Proxy(function () {}, {
    get: (t, k) => (typeof k === 'symbol' ? undefined : node(path + '.' + k)),
    apply: () => { calls.push(path + '()'); return node(path + '()'); },
  });
  return { win: node('window'), calls };
}

for (const id of brands()) {
  const dir = join(repo, 'platforms', id);
  describe(`platforms/${id}`, () => {
    let brand;
    test('brand.json has the required fields', () => {
      brand = readBrand(id);
      for (const f of ['name', 'os', 'minVersion']) assert.equal(typeof brand[f], 'string', `${id}: ${f} must be a string`);
      assert.ok(Array.isArray(brand.testedModels), `${id}: testedModels must be a list`);
      assert.ok(STATUSES.includes(brand.status), `${id}: status must be one of ${STATUSES.join(', ')}`);
      if (brand.status === 'supported') assert.ok(brand.testedModels.length > 0, `${id}: a supported brand names the models it was tested on`);
    });

    test('platform.js is ES2017 and defines exactly the App.Platform contract', () => {
      const src = readFileSync(join(dir, 'platform.js'), 'utf8');
      assert.doesNotThrow(() => parse(src, { ecmaVersion: 2017, sourceType: 'script' }), `${id}: platform.js must be ES2017`);
      const P = loadApp([], { platform: id }).Platform;
      assert.ok(P, `${id}: platform.js must set App.Platform`);
      assert.deepEqual(Object.keys(P).sort(), PLATFORM_MEMBERS, `${id}: App.Platform members (add a new one through platforms/README.md first)`);
      assert.equal(P.id, id, `${id}: App.Platform.id must equal the folder name`);
      for (const f of ['registerKeys', 'exit', 'onResume']) assert.equal(typeof P[f], 'function', `${id}: ${f}`);
    });

    test('keys map the required actions and leave arrows/OK alone', () => {
      const keys = loadApp([], { platform: id }).Platform.keys;
      for (const [code, action] of Object.entries(keys)) {
        assert.ok(ACTIONS.includes(action), `${id}: key ${code} maps to unknown action "${action}"`);
        assert.ok(!SHARED_CODES.includes(code), `${id}: key ${code} is shared (arrows/OK) and can't be remapped`);
      }
      for (const a of REQUIRED_ACTIONS) assert.ok(Object.values(keys).includes(a), `${id}: no key for "${a}"`);
    });

    test('registerKeys/onResume are safe on any window; exit does something', () => {
      const P = loadApp([], { platform: id }).Platform;
      assert.doesNotThrow(() => P.registerKeys({}), `${id}: registerKeys({})`);
      assert.doesNotThrow(() => P.onResume({}, () => {}), `${id}: onResume({}, fn)`);
      const { win, calls } = recordingWindow();
      P.exit(win);
      assert.ok(calls.length > 0, `${id}: exit(win) called nothing on the window`);
    });

    test('a TV brand has an installer with the contract exports', async () => {
      if (readBrand(id).status === 'dev') return;
      const file = join(dir, 'installer.mjs');
      assert.ok(existsSync(file), `${id}: platforms/${id}/installer.mjs is missing`);
      const mod = await import(file);
      const names = Object.keys(mod).sort();
      for (const n of names) assert.ok(INSTALLER_EXPORTS.includes(n), `${id}: installer exports "${n}", not in the contract`);
      for (const n of INSTALLER_REQUIRED) assert.equal(typeof mod[n], 'function', `${id}: installer must export ${n}()`);
    });

    test('a TV brand ships its manifest files, and only its own', () => {
      if (readBrand(id).status === 'dev') return;
      const files = join(dir, 'files');
      assert.ok(existsSync(files) && readdirSync(files).length > 0, `${id}: platforms/${id}/files/ (the TV's app manifest) is missing`);
      const out = build(id, { outDir: join(mkdtempSync(join(tmpdir(), 'livetv-contract-')), id) });
      for (const f of readdirSync(files)) assert.ok(existsSync(join(out, f)), `${id}: build is missing ${f}`);
      for (const other of brands()) {
        if (other === id || !existsSync(join(repo, 'platforms', other, 'files'))) continue;
        for (const f of readdirSync(join(repo, 'platforms', other, 'files'))) {
          if (!readdirSync(files).includes(f)) assert.ok(!existsSync(join(out, f)), `${id}: build contains ${other}'s ${f}`);
        }
      }
    });
  });
}

test('a brand folder without brand.json is reported by name', () => {
  const root = mkdtempSync(join(tmpdir(), 'livetv-nobrand-'));
  mkdirSync(join(root, 'platforms', 'newtv'), { recursive: true });
  assert.deepEqual(brands({ root }), ['newtv']);
  assert.throws(() => readBrand('newtv', { root }), /platforms\/newtv\/brand\.json: missing/);
});
