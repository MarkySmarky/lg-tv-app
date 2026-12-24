// Themes: one block of colours each in app/themes.css, and no colour anywhere else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { colourLiterals, declarations, problems, runtimeNames, shipped } from './design-rules.mjs';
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

test('seven themes, the same ones in theme.js, the store and themes.css', () => {
  assert.deepEqual(ids, ['sunset', 'signal', 'ocean', 'aurora', 'velvet', 'black', 'daylight']);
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
  const atRunTime = runtimeNames();   // set by a script, so the styles may use it without setting it, or not use it yet
  assert.deepEqual([...used].filter((v) => !set.has(v) && !atRunTime.includes(v)), [], 'used but never set');
  assert.deepEqual([...set].filter((v) => !used.has(v) && !atRunTime.includes(v)), [], 'set but never used');
});

test('every hour of the day has its light in themes.css and its place in styles.css', () => {
  const skies = (text) => [...new Set(declarations(text).filter((d) => /^\.sky-\w+$/.test(d.where)).map((d) => d.where + ' ' + d.prop))].sort();
  const names = ['afternoon', 'dawn', 'earlybird', 'evening', 'midday', 'morning', 'night', 'plain', 'sunset'];
  assert.deepEqual(skies(css), names.flatMap((n) => [`.sky-${n} --deep`, `.sky-${n} --light`]));
  assert.deepEqual(skies(read('styles.css')), names.map((n) => `.sky-${n} --sun`));
});

test('the colour check catches every way to write a colour, and nothing else', () => {
  const caught = (file, text) => colourLiterals(file, text).map((f) => f.value);
  assert.deepEqual(caught('a.css', 'a { color: #fff; background: rgba(0, 0, 0, 0.5); border-color: rgba(var(--ink), 0.1); }'), ['#fff', 'rgba(0, 0, 0, 0.5)']);
  for (const value of ['red', 'RebeccaPurple', 'white', 'Canvas', 'hwb(0 0% 0%)', 'lab(50% 40 59)', 'lch(50% 70 40)', 'oklab(0.6 0.1 0.1)',
    'oklch(60% 0.1 40)', 'color(display-p3 1 0 0)', 'hsl(10, 20%, 30%)', 'rgb(1 2 3)']) {
    assert.deepEqual(caught('a.css', `a { border: 1px solid ${value}; }`), [value], value);
  }
  assert.deepEqual(caught('a.css', 'a { --light: 214, 178, 170; --deep: 1 2 3; --sun: 0% 80%; --x: tan; }'), ['214, 178, 170', '1 2 3', 'tan']);
  assert.deepEqual(caught('a.css', 'a { color: rgba(var(--r), 20, 30, 1); }').length, 1);
  assert.deepEqual(caught('a.css', `a { background: url("data:image/svg+xml,%3Csvg fill='navy' stroke='%23123456'/%3E"); }`), ['%23123456', 'navy']);
  assert.deepEqual(caught('a.css', `/* red #fff */ .red, #tan { color: currentColor; background: transparent; fill: none; color: var(--red);
    animation: snow 1s; font-family: "Black", linen; content: "gold"; background: linear-gradient(90deg, transparent, var(--text)); }`), []);
  assert.deepEqual(caught('a.html', '<style>a { color: red }</style><p style="border: 1px solid teal"><font color="navy">Red, white and blue &#8230;</p>').sort(), ['navy', 'red', 'teal']);
  assert.deepEqual(caught('a.js', `x({ fill: 'red' }); y = '#123456'; z = "background:pink"; keys = { 403: 'red', 406: 'blue' }; t = 'Off in Black';`), ['#123456', 'red', 'pink']);
  assert.deepEqual(colourLiterals('a.json', '{\n "bgColor": "#0c0d0f", "splash": { "backgroundColor": "black" }, "title": "Red" }').map((f) => [f.line, f.where, f.value]),
    [[2, 'bgColor', '#0c0d0f'], [2, 'backgroundColor', 'black']]);
  assert.deepEqual(caught('a.xml', '<a android:background="teal" id="http://x.y/z"/><color name="bg">#FF102030</color>').sort(), ['#FF102030', 'teal']);
});

test('colours are written only in themes.css', () => {
  const files = shipped('css', 'html', 'js', 'json', 'xml').filter((f) => f !== 'app/themes.css');
  const lines = problems(files.flatMap((f) => colourLiterals(f, readFileSync(new URL('../' + f, import.meta.url), 'utf8'))), 'Colour exceptions',
    'is a colour outside app/themes.css. Use one of its variables, as in color: var(--t1) or rgba(var(--ink), 0.1); if none fits, add one to every theme there');
  assert.ok(!lines.length, '\n' + lines.join('\n') + '\n');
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
    // The icon's line, on every part of its tile and on the screen drawn in it.
    check(['--icon-from', '--icon-to'], ['--icon-top', '--icon-bottom', '--icon-screen'].map((n) => colours(v[n])[0]), 3, 'its tile');
    assert.deepEqual(low, []);
  });
}
