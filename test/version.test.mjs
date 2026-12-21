import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the version the app shows matches every TV manifest', () => {
  const shown = /version:\s*'([\d.]+)'/.exec(read('app/js/config.js'))[1];
  assert.equal(JSON.parse(read('platforms/lg/files/appinfo.json')).version, shown);
  assert.match(read('platforms/samsung/files/config.xml'), new RegExp('version="' + shown.replace(/\./g, '\\.') + '"'));
});
