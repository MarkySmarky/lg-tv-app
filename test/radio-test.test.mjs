// tools/radio-test: the radio test page for real TVs. It must run on the oldest TVs, and never touch Live TV itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'acorn';
import { buildRadio, loadRadioInstaller, SAMSUNG_ID } from '../tools/radio-test/run.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const tmp = () => mkdtempSync(join(tmpdir(), 'radio-test-'));

test('the page runs on the oldest TVs: ES2017, script files only, old CSS, no symbol characters', () => {
  const js = read('tools/radio-test/page/radio.js'), html = read('tools/radio-test/page/index.html'), css = read('tools/radio-test/page/radio.css');
  assert.doesNotThrow(() => parse(js, { ecmaVersion: 2017, sourceType: 'script' }));
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>|\son[a-z]+=/i);
  assert.doesNotMatch(css, /[;{\s](?:(?:row-|column-)?gap|inset|aspect-ratio|backdrop-filter|grid[a-z-]*)\s*:|[\s:(,](?:min|max|clamp)\(/);
  assert.doesNotMatch(js + html + css, /[\u2190-\u21ff\u2300-\u2bff\ufe0f]|[\ud800-\udbff][\udc00-\udfff]/);
});

test('it installs as its own app, next to Live TV and not over it', () => {
  const lg = JSON.parse(read('tools/radio-test/lg/appinfo.json')), xml = read('tools/radio-test/samsung/config.xml');
  assert.equal(lg.id, 'com.family.radiotest');
  assert.notEqual(lg.id, JSON.parse(read('platforms/lg/files/appinfo.json')).id);
  const pkg = (x) => /<tizen:application id="([^".]+)\.([^"]+)" package="([^"]+)"/.exec(x);
  const mine = pkg(xml), app = pkg(read('platforms/samsung/files/config.xml'));
  assert.equal(`${mine[1]}.${mine[2]}`, SAMSUNG_ID);
  assert.equal(mine[1], mine[3]);
  assert.match(mine[1], /^[0-9A-Za-z]{10}$/);
  assert.notEqual(mine[3], app[3]);
});

for (const brand of ['lg', 'samsung', 'browser']) {
  test(`${brand} build: the page, that TV's remote keys and, on a TV, its manifest`, () => {
    const out = buildRadio(brand, join(tmp(), brand));
    for (const f of ['index.html', 'radio.js', 'radio.css', 'icon.png', 'largeIcon.png']) assert.ok(existsSync(join(out, f)), f);
    assert.equal(readFileSync(join(out, 'platform.js'), 'utf8'), read(`platforms/${brand}/platform.js`));
    assert.equal(existsSync(join(out, 'appinfo.json')), brand === 'lg');
    assert.equal(existsSync(join(out, 'config.xml')), brand === 'samsung');
  });
}

test('Samsung: the installer opens the radio test, with the same signing certificate as Live TV', async () => {
  const stateDir = tmp(), distDir = buildRadio('samsung', join(tmp(), 'samsung')), calls = [];
  writeFileSync(join(stateDir, 'author.pwd'), 'x');
  const inst = await loadRadioInstaller('samsung');
  await inst.install({ tv: '192.0.2.5', distDir, stateDir, log() {}, opts: {}, net: {}, run: async (c, a) => { calls.push(a); return { code: 0, stdout: '', stderr: '' }; } });
  assert.ok(calls[0].includes(`APP_ID=${SAMSUNG_ID}`));
  assert.ok(!calls[0].some((a) => /LiveTVapp1/.test(a)));
  assert.ok(calls[0].includes(`${stateDir}:/state`));
});

test('only LG and Samsung', async () => {
  await assert.rejects(loadRadioInstaller('android'), /lg or samsung/);
});
