// The app must run on old TV browser engines: LG webOS 5 (Chromium 68) and Samsung Tizen 4.0
// (2018, older still). Node runs newer JavaScript happily, so unit tests alone don't catch a
// too-new feature; this parses every app script as ES2017 and fails on anything newer
// (e.g. the \p{L} regex escape, ES2018, which broke opening a country on the Samsung).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';
import { loadApp } from './load-browser.mjs';

const root = new URL('../app/js/', import.meta.url).pathname;
function scripts(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? scripts(p) : p.endsWith('.js') ? [p] : [];
  });
}

for (const file of scripts(root)) {
  test(`ES2017 only: ${file.slice(root.length)}`, () => {
    assert.doesNotThrow(() => parse(readFileSync(file, 'utf8'), { ecmaVersion: 2017, sourceType: 'script' }));
  });
}

test('tile initials keep letters and digits of any script, drop punctuation', () => {
  const { initials } = loadApp(['ui.js']).UI;
  assert.equal(initials('Kan 11'), 'K1');
  assert.equal(initials('i24 News'), 'IN');
  assert.equal(initials('A&E'), 'AE');
  assert.equal(initials('France 24 (English)'), 'F2');
  assert.equal(initials('כאן 11'), 'כ1');
  assert.equal(initials('Первый канал'), 'ПК');
  assert.equal(initials('!!!'), '?');
});

test('index.html has no inline script (Samsung only runs scripts from files)', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'inline <script> block');
  assert.doesNotMatch(html, /\son[a-z]+=/i, 'inline event handler attribute');
});

// CI only runs a current Chromium, which accepts all of these; the 2018 Samsung (Chromium 56) ignores them.
test('styles use only what the oldest TV engine has', () => {
  const css = readFileSync(new URL('../app/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const tooNew = /[;{\s](?:(?:row-|column-)?gap|inset|aspect-ratio|backdrop-filter)\s*:|[\s:(,](?:min|max|clamp)\(/g;
  assert.deepEqual(css.match(tooNew), null);
  assert.ok('a { gap: 3px; width: min(1px, 2px); inset: 0; }'.match(tooNew).length === 3, 'the check itself works');
});

// A TV font without a symbol shows a square (webOS 5 lacks 8 of the emoji once used for categories): draw it with UI.icon.
test('no symbol characters on screen: icons are drawn', () => {
  const symbol = /[\u2190-\u21ff\u2300-\u2bff\ufe0f]|[\ud800-\udbff][\udc00-\udfff]/g;
  const found = [];
  for (const file of scripts(root)) {
    parse(readFileSync(file, 'utf8'), { ecmaVersion: 2017, sourceType: 'script', onToken: (t) => {
      if (typeof t.value === 'string' && symbol.test(t.value)) found.push(`${file.slice(root.length)}: ${t.value}`);
      symbol.lastIndex = 0;
    } });
  }
  for (const f of ['styles.css', 'index.html']) {
    const text = readFileSync(new URL('../app/' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '');
    (text.match(symbol) || []).forEach((c) => found.push(`${f}: ${c}`));
  }
  assert.deepEqual(found, []);
});

test('the app never says on screen where the channel list comes from', () => {
  const RADIO = ['https://all.api.radio-browser.info/json/servers', 'de1.api.radio-browser.info', 'fi1.api.radio-browser.info'];
  const found = [];
  for (const file of scripts(root)) {
    parse(readFileSync(file, 'utf8'), { ecmaVersion: 2017, sourceType: 'script', onToken: (t) => {
      if (typeof t.value === 'string' && /iptv-org|radio-browser/i.test(t.value)) found.push(`${file.slice(root.length)}: ${t.value}`);
    } });
  }
  assert.deepEqual(found, ['config.js: https://iptv-org.github.io/api/', ...RADIO.map((a) => 'config.js: ' + a)], 'only the addresses it downloads from');
});
