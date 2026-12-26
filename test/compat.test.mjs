// The app must run on old TV browser engines: LG webOS 4 (Chromium 53, 2018) and Samsung Tizen 4.0
// (Chromium 56, 2018). Node runs newer JavaScript happily, so unit tests alone don't catch a
// too-new feature; this parses every app script as ES2016 (webOS 4 has no async functions) and fails on anything newer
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
  test(`ES2016 only: ${file.slice(root.length)}`, () => {
    assert.doesNotThrow(() => parse(readFileSync(file, 'utf8'), { ecmaVersion: 2016, sourceType: 'script' }));
  });
}

// Names that Chromium 53 doesn't have. They parse, so only a TV would find out: as a call after a dot, or on their own.
const NEW_METHODS = new Set(['padStart', 'padEnd', 'finally', 'append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren',
  'toggleAttribute', 'flat', 'flatMap', 'at', 'matchAll', 'replaceAll', 'trimStart', 'trimEnd', 'allSettled', 'fromEntries', 'formatToParts']);
const NEW_GLOBALS = new Set(['AbortController', 'ResizeObserver', 'queueMicrotask', 'globalThis', 'BigInt', 'structuredClone']);
function tooNewNames(code) {
  const t = [], found = [];
  parse(code, { ecmaVersion: 2016, sourceType: 'script', onToken: t });
  const text = (i) => (t[i] ? code.slice(t[i].start, t[i].end) : '');
  t.forEach((_, i) => {
    const name = text(i), member = text(i - 1) === '.';
    if (member && text(i + 1) === '(' && NEW_METHODS.has(name)) found.push('.' + name);
    if (member && text(i - 2) === 'Object' && /^(values|entries|getOwnPropertyDescriptors)$/.test(name)) found.push('Object.' + name);
    if (NEW_GLOBALS.has(name) && (!member || text(i - 2) === 'window')) found.push(name);
  });
  return found;
}

test('scripts call only what the oldest TV engine has', () => {
  for (const file of scripts(root)) assert.deepEqual(tooNewNames(readFileSync(file, 'utf8')), [], file.slice(root.length));
  assert.deepEqual(tooNewNames("Object.entries(a); a.padStart(2); p.finally(f); new window.AbortController(); m.values(); a.before; '.append('"),
    ['Object.entries', '.padStart', '.finally', 'AbortController'], 'the check itself works');
});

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

// CI only runs a current Chromium, which accepts all of these; 2018 TVs (LG: Chromium 53, Samsung: Chromium 56) ignore them.
test('styles use only what the oldest TV engine has', () => {
  const css = ['styles.css', 'themes.css'].map((f) => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8')).join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const tooNew = /[;{\s](?:(?:row-|column-)?gap|inset|aspect-ratio|backdrop-filter)\s*:|[\s:(,](?:min|max|clamp)\(/g;
  assert.deepEqual(css.match(tooNew), null);
  assert.ok('a { gap: 3px; width: min(1px, 2px); inset: 0; }'.match(tooNew).length === 3, 'the check itself works');
  // Newer than webOS 4: grid, sticky, display: contents, colours with alpha in hex, and these selectors.
  const newer = /display\s*:\s*(?:inline-)?grid|display\s*:\s*contents|position\s*:\s*sticky|:\s*[^;{}]*#(?:[\da-f]{8}|[\da-f]{4})\b|:focus-(?:within|visible)|:(?:is|where)\(|conic-gradient\(/gi;
  assert.deepEqual(css.match(newer), null);
  assert.equal('a:focus-within { display: grid; } b { position: sticky; } c { color: #11223344; } d { color: #112233; }'.match(newer).length, 4, 'the check itself works');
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
