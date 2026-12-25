import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appVersion, notes } from '../scripts/release-notes.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the version the app shows matches every TV manifest', () => {
  const shown = /version:\s*'([\d.]+)'/.exec(read('app/js/config.js'))[1];
  assert.equal(JSON.parse(read('platforms/lg/files/appinfo.json')).version, shown);
  assert.match(read('platforms/samsung/files/config.xml'), new RegExp('version="' + shown.replace(/\./g, '\\.') + '"'));
});

test('CHANGELOG.md says what is in the version the app shows, and keeps a place for the next one', () => {
  assert.ok(notes(read('CHANGELOG.md'), appVersion()).length > 0);
  assert.match(read('CHANGELOG.md'), /^## Unreleased$/m);
});

test('release notes: only that version, with links that work on GitHub', () => {
  const log = '# Changelog\n\n## Unreleased\n\nnext\n\n## 1.1.0\n\nnew [guide](docs/a.md#b) [site](https://x.test)\n\n## 1.0.0\n\nold\n';
  assert.equal(notes(log, '1.1.0'), 'new [guide](https://github.com/MarkySmarky/live-tv/blob/v1.1.0/docs/a.md#b) [site](https://x.test)');
  assert.equal(notes(log, '1.0.0'), 'old');
  assert.throws(() => notes(log, '2.0.0'), /says nothing about 2\.0\.0/);
});

test('a release is published only when the owner starts it, from main', () => {
  const t = read('.github/workflows/release.yml');
  assert.match(t, /^on:\n  workflow_dispatch:\n\n/m);
  assert.match(t, /if: github\.ref == 'refs\/heads\/main'/);
});
