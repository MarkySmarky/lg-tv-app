// Themes: one block of colours each in app/themes.css, and no colour anywhere else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { loadApp, memoryStorage } from './load-browser.mjs';

const read = (p) => readFileSync(new URL('../app/' + p, import.meta.url), 'utf8');
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare(read('themes.css'));
const App = loadApp(['theme.js', 'store.js']);
const ids = Array.from(App.Theme.all, (t) => t.id);

// The variables a selector sets, from every rule that names it.
function vars(selector) {
  const out = {};
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(',').some((s) => s.trim() === selector)) continue;
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) out[name] = value.trim();
  }
  return out;
}

test('six themes, the same ones in theme.js, the store and themes.css', () => {
  assert.deepEqual(ids, ['sunset', 'ocean', 'aurora', 'velvet', 'black', 'daylight']);
  const s = new App.Store(memoryStorage());
  assert.equal(s.choice('theme'), 'sunset');
  for (const id of ids) {
    s.setChoice('theme', id);
    assert.equal(s.choice('theme'), id);
  }
  assert.deepEqual([...new Set(css.match(/\.theme-\w+/g))].sort(), ids.map((id) => '.theme-' + id).sort());
});

test('every theme sets the same variables', () => {
  const names = Object.keys(vars('.theme-sunset')).sort();
  assert.ok(names.length > 20);
  for (const id of ids) assert.deepEqual(Object.keys(vars('.theme-' + id)).sort(), names, id);
});

test('every variable the styles use is set, and every one set is used', () => {
  const styles = bare(read('styles.css')), all = styles + css;
  const used = new Set([...all.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  const set = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((v) => !set.has(v)), [], 'used but never set');
  assert.deepEqual([...set].filter((v) => !used.has(v)), [], 'set but never used');
});

test('colours are written only in themes.css', () => {
  const colour = /#[0-9a-f]{3,8}\b|%23[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\((?!var\()[^)]*\)|:\s*(?:white|black)\b/gi;
  assert.deepEqual('a { color: #fff; background: rgba(0, 0, 0, 0.5); border-color: rgba(var(--ink), 0.1); }'.match(colour), ['#fff', 'rgba(0, 0, 0, 0.5)']);
  const files = ['styles.css', 'index.html', ...readdirSync(new URL('../app/js/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f)];
  for (const f of files) assert.deepEqual((f.endsWith('.css') ? bare(read(f)) : read(f)).match(colour), null, f);
});

test('the oldest TV engine understands themes.css', () => {
  assert.doesNotMatch(css, /color-mix|:has\(|:is\(|:where\(|oklch|@property|@layer|#[0-9a-f]{8}\b|#[0-9a-f]{4}\b(?![0-9a-f])/i);
});

test('the theme is set before the first paint: in the head, before the styles are used', () => {
  const head = /<head>[\s\S]*<\/head>/.exec(read('index.html'))[0];
  assert.match(head, /<script src="js\/theme\.js"><\/script>/);
  assert.match(head, /themes\.css/);
});

test('theme.js applies the saved theme; anything unknown or unreadable is Sunset', () => {
  const start = (getItem) => {
    const root = { className: '' };
    App.Theme.start(root, { getItem });
    return root.className;
  };
  const saved = (theme) => () => JSON.stringify({ settings: { theme } });
  assert.equal(start(saved('ocean')), 'theme-ocean');
  assert.equal(start(saved('disco')), 'theme-sunset');
  assert.equal(start(() => null), 'theme-sunset');
  assert.equal(start(() => '{broken'), 'theme-sunset');
  assert.equal(start(() => { throw new Error('no storage'); }), 'theme-sunset');
});

test('setChoice saves at once and ignores a value that does not exist', () => {
  const storage = memoryStorage(), s = new App.Store(storage);
  s.setChoice('theme', 'velvet');
  assert.equal(new App.Store(storage).choice('theme'), 'velvet');
  s.setChoice('theme', 'disco');
  assert.equal(s.choice('theme'), 'velvet');
});

// ----- readable from the couch -----
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1);
// Every colour in a value: '#rrggbb', 'rgba(r, g, b, a)', or the stops of a gradient.
function colours(value) {
  return (value.match(/#[0-9a-f]{6}\b|rgba\([^)]*\)/gi) || []).map((c) => c[0] === '#' ? hex(c) : c.match(/[\d.]+/g).map(Number));
}
const over = ([r, g, b, a], under) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a)).concat(1);
function light([r, g, b]) {
  const [x, y, z] = [r, g, b].map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}
function contrast(text, back) {
  const [a, b] = [light(over(text, back)), light(back)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

for (const id of ids) {
  test(`${id}: text is readable on everything it sits on`, () => {
    const v = vars('.theme-' + id), page = colours(v['--base']).concat(colours(v['--night']));
    const pane = page.flatMap((p) => colours(v['--pane']).map((c) => over(c, p)));
    const card = colours(v['--card']), focus = colours(v['--focus']);
    const low = [];
    const check = (names, backs, min, where) => names.forEach((n) => backs.forEach((b) => {
      const c = contrast(colours(v[n])[0], b);
      if (c < min) low.push(`${n} on ${where}: ${c.toFixed(2)}, needs ${min}`);
    }));
    const text = ['--text', '--t1', '--t2', '--t3', '--t4', '--t5', '--t6', '--soft', '--dim', '--accent'];
    check(text, page, 4.5, 'the page');
    check(text, pane, 4.5, 'a pane');
    check(text, card, 4.5, 'a card');
    check(['--t7', '--t8', '--t9'], page, 3, 'the page');            // small print: version, letter strip, row numbers
    check(['--t8'], card, 3, 'a card');
    check(['--on-focus', '--on-focus-2', '--on-focus-accent'], focus, 4.5, 'the focused line');
    check(['--on-focus'], colours(v['--menu-focus']), 4.5, 'the focused menu line');
    check(['--on-accent'], colours(v['--accent']), 4.5, 'a badge');
    check(['--text', '--t4'], colours(v['--menu-bg']).filter((c) => c[3] === 1), 4.5, 'the open menu');
    check(['--focus'], page, 3, 'the page');                          // the ring around a focused card
    assert.deepEqual(low, []);
  });
}
