// scripts/build.mjs: one package folder per TV brand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brands, build } from '../scripts/build.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'livetv-build-'));
const repo = (p) => new URL('../' + p, import.meta.url);

test('brands() lists the brand folders', () => {
  for (const b of ['browser', 'lg', 'samsung']) assert.ok(brands().includes(b), b);
});

test('lg build: the shared app, the LG adapter as js/platform.js, and appinfo.json', () => {
  const out = build('lg', { outDir: join(tmp(), 'lg') });
  assert.ok(existsSync(join(out, 'index.html')));
  assert.equal(readFileSync(join(out, 'js/platform.js'), 'utf8'), readFileSync(repo('platforms/lg/platform.js'), 'utf8'));
  assert.equal(JSON.parse(readFileSync(join(out, 'appinfo.json'), 'utf8')).id, 'com.family.livetv');
});

test('the notes for coding agents stay out of the package', () => {
  const out = build('lg', { outDir: join(tmp(), 'lg') });
  assert.ok(existsSync(repo('app/AGENTS.md')));
  assert.deepEqual(readdirSync(out, { recursive: true }).filter((f) => f.endsWith('.md')), []);
});

test('samsung build has config.xml and no LG manifest', () => {
  const out = build('samsung', { outDir: join(tmp(), 'samsung') });
  assert.ok(existsSync(join(out, 'config.xml')));
  assert.ok(!existsSync(join(out, 'appinfo.json')));
});

// A new id installs a second app, with empty favorites.
test('the app ids never change', () => {
  const file = (p) => readFileSync(new URL('../platforms/' + p, import.meta.url), 'utf8');
  assert.equal(JSON.parse(file('lg/files/appinfo.json')).id, 'com.family.livetv');
  assert.match(file('samsung/files/config.xml'), /<tizen:application id="LiveTVapp1\.LiveTV" package="LiveTVapp1"/);
  assert.match(file('samsung/container.mjs'), /APP_ID = 'LiveTVapp1\.LiveTV'/);
  assert.match(file('android/container.mjs'), /APP_ID = 'com\.family\.livetv'/);
});

test('unknown or path-like brands are refused with the known list', () => {
  for (const bad of ['nope', '../app', '']) {
    // The list comes from the folders, so adding a brand never breaks this test.
    assert.throws(() => build(bad, { outDir: join(tmp(), 'x') }), (e) => /^Unknown brand /.test(e.message) &&
      e.message.endsWith('Known: ' + brands().join(', ')));
  }
});

test('building one brand leaves the other brands\' builds alone', () => {
  const dist = tmp();
  mkdirSync(join(dist, 'samsung'));
  writeFileSync(join(dist, 'samsung', 'keep.txt'), 'x');
  build('lg', { outDir: join(dist, 'lg') });
  build('lg', { outDir: join(dist, 'lg') });
  assert.ok(existsSync(join(dist, 'samsung', 'keep.txt')));
});
