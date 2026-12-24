// The design system: docs/design-system.md holds the rules and the allowed values, this holds the app to them.
// A value the document doesn't list fails until someone adds it there. Colours are checked in theme.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOC, declarations, exceptions, listed, problems, read, runtimeNames, shipped } from './design-rules.mjs';
import { channelColourMisuse, corners, filters, inlineStyles, motion, runtimeStyles, type } from './design-rules.mjs';

const sheets = shipped('css');
const every = (check, files = sheets) => files.flatMap((f) => check(f, read(f)));
const values = (found) => found.map((f) => f.value);
const none = (lines) => assert.ok(!lines.length, '\n' + lines.join('\n') + '\n');

test('the checks read every stylesheet, page and script that ships', () => {
  assert.ok(sheets.includes('app/styles.css') && sheets.includes('app/themes.css'));
  assert.ok(shipped('html').includes('app/index.html'));
  assert.ok(shipped('js').includes('app/js/screens/home.js') && shipped('js').includes('platforms/samsung/platform.js'));
  assert.ok(shipped('json', 'xml').includes('platforms/lg/files/appinfo.json') && shipped('json', 'xml').includes('platforms/samsung/files/config.xml'));
  assert.ok(!shipped('json').some((f) => f.startsWith('app/data/')));
  assert.ok(declarations(read('app/styles.css')).length > 500);
});

test('the CSS reader: comments, nesting, line numbers, semicolons inside a picture', () => {
  const css = '/* a { b: c } */\n.a, .b:not(.c) {\n  width: 1px; -webkit-mask: url("data:image/svg+xml;x,{}") }\n@keyframes k { 50% { top: 0 !important } }\n@media screen { .d { --x: 1 } }';
  assert.deepEqual(declarations(css).map((d) => [d.line, d.where, d.prop, d.value, d.keyframes]), [
    [3, '.a, .b:not(.c)', 'width', '1px', false],
    [3, '.a, .b:not(.c)', '-webkit-mask', 'url("data:image/svg+xml;x,{}")', false],
    [4, '@keyframes k 50%', 'top', '0', true],
    [5, '.d', '--x', '1', false],
  ]);
  assert.throws(() => declarations('.a { color: red'), /never closed/);
  assert.throws(() => declarations('.a { color: red } }'), /too many/);
});

// ----- type and corners: the lists in the document -----
for (const [name, section, check, bad, caught] of [
  ['Font sizes', 'Type', (f, css) => type(f, css, 'font-size'), '.a { font-size: 17px; } .b { font: 20px Arial; } .c { font-size: 20px; }', ['17px', '20px Arial', '20px']],
  ['Font weights', 'Type', (f, css) => type(f, css, 'font-weight'), '.a { font-weight: bold; } .b { font-weight: 600; }', ['bold', '600']],
  ['Border radii', 'Corners', corners, '.a { border-radius: 0 0 13px 24px; } .b { border-top-left-radius: 5px; } .c { border-radius: 0; }', ['13px', '24px', '5px']],
]) {
  test(`${name.toLowerCase()}: only those in the document, and no unused one there`, () => {
    assert.deepEqual(values(check('bad.css', bad)), caught, 'the check itself works');
    const allowed = listed(name), found = every(check), used = new Set(values(found));
    none(found.filter((f) => !allowed.includes(f.value)).map((f) => `${f.at} ${f.value} is not one of the ${name.toLowerCase()}. ` +
      `Use one of ${allowed.join(', ')}. If the design really needs a new one, add it to "${name}" in ${DOC} (${section}).`));
    none(allowed.filter((v) => !used.has(v)).map((v) => `Nothing uses ${v} any more: remove it from "${name}" in ${DOC} (${section}).`));
  });
}

// ----- motion and filters -----
test('motion: transitions and keyframes change only transform and opacity', () => {
  const bad = `.a { transition: opacity 0.2s, left 0.2s ease-in; } .b { transition: 0.3s; } .c { transition: all 1s; }
    .d { transition-property: height; } .e { -webkit-transition: color var(--move); } @keyframes k { from { width: 0; } to { opacity: 1; } }
    .ok { transition: transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1) 0.1s, opacity var(--move); } .off { transition: none !important; }`;
  assert.deepEqual(values(motion('bad.css', bad)), ['left', 'all', 'all', 'height', 'color', 'width'], 'the check itself works');
  none(problems(every(motion), 'Motion exceptions',
    'is slow to animate on a TV. Move it with transform or fade it with opacity'));
});

test('no blur, and filters only where the document allows them', () => {
  const bad = `.a { filter: blur(4px); } .b { -webkit-backdrop-filter: saturate(2); } .c { --f: blur(2px); } .d { filter: none; }
    .e { box-shadow: 0 0 4px var(--focus); }`;
  assert.deepEqual(values(filters('bad.css', bad)), ['blur(4px)', 'backdrop-filter: saturate(2)', 'blur(2px)'], 'the check itself works');
  const found = every(filters), never = (f) => /blur|backdrop/.test(f.value);
  none([...problems(found.filter(never), null, `is never allowed: a TV is too slow for it (${DOC}, Motion). Use a solid or see-through colour variable`),
    ...problems(found.filter((f) => !never(f)), 'Filter exceptions', 'is slow to draw on a TV. Take it out; use a colour variable or opacity')]);
});

// ----- what JavaScript may set -----
test('scripts set no colour, type, corner, filter or transition', () => {
  const caught = (js) => values(runtimeStyles('bad.js', js));
  for (const [js, value] of [
    ['el.style.color = c;', 'color'],
    ['el.style["background"] = c;', 'background'],
    ['var s = this.el.style; s.color = c;', 'color'],
    ['function paint(s) { s.backgroundImage = u; }', 'backgroundImage'],
    ['el.style.borderColor = c;', 'borderColor'],
    ['el.style.boxShadow = c;', 'boxShadow'],
    ['el.style.cssText = c;', 'cssText'],
    ['el.style.cssText += c;', 'cssText'],
    ['el.style[name] = c;', 'style[…]'],
    ['el.style = c;', 'style'],
    ['el.style.setProperty("--accent", c);', '--accent'],
    ['el.style.setProperty("background-color", c);', 'background-color'],
    ['el.style.setProperty(name, c);', 'setProperty(…)'],
    ['Object.assign(el.style, { color: c });', 'Object.assign(style)'],
    ['el.setAttribute("style", c);', 'style'],
    ['p.setAttribute("fill", c);', 'fill'],
    ['el.innerHTML = "<b style=\\"color: " + c + "\\">";', 'style="…"'],
    ['el.innerHTML = `<b style="color: ${c}">`;', 'style="…"'],
    ['document.createElement("style");', '<style>'],
    ['sheet.insertRule(r);', 'insertRule'],
    ['g.fillStyle = c;', 'fillStyle'],
    ['el.style.fontSize = n;', 'fontSize'],
    ['el.style.borderRadius = n;', 'borderRadius'],
    ['el.style.filter = f;', 'filter'],
    ['el.style.transition = t;', 'transition'],
    ['el.animate([{ width: 0 }, { opacity: 1 }], 100);', 'animate(width)'],
    ['el.animate(frames, 100);', 'animate(…)'],
  ]) assert.deepEqual(caught(js), [value], 'the check itself works: ' + js);
  assert.deepEqual(caught(`el.style.transform = t; el.style.width = "3px"; this.filter = f; c.color = x; p.setAttribute("fill", "none");
    el.style.setProperty("--glow", c); el.style.setProperty("width", w); el.animate([{ transform: a, opacity: 0 }, { transform: "none" }], 100);`), []);
  none(problems(every(runtimeStyles, shipped('js')), null,
    `may not be set from a script. Add or remove a class and style it in app/styles.css with the variables of app/themes.css (${DOC}, Colours)`));
});

test('pages have no inline colour, type, corner, filter or transition', () => {
  const bad = '<p style="color: var(--t1); width: 3px"><b style=\'border-radius: 3px\'>';
  assert.deepEqual(values(inlineStyles('bad.html', bad)), ['color', 'border-radius'], 'the check itself works');
  none(problems(every(inlineStyles, shipped('html')), null, 'may not be set in a style attribute. Use a class and style it in app/styles.css'));
});

test("a channel's own colour is only ever a background: never text, a line, the focus or another variable", () => {
  assert.deepEqual(runtimeNames(), ['--glow', '--tint']);
  for (const name of runtimeNames()) {
    const bad = `.a { color: rgba(var(--lamp), 1); } .b.focused { background: rgba(var(--lamp), 0.2); } .c { --accent: rgb(var(--lamp)); }
      .d { border-color: rgba(var(--lamp), 0.4); } .home > .glow { background: radial-gradient(rgba(var(--lamp), 0.4), transparent); }`.replace(/--lamp/g, name);
    assert.deepEqual(channelColourMisuse('bad.css', bad).map((f) => f.where), ['.a', '.b.focused', '.c', '.d'], 'the check itself works');
  }
  none(problems(every(channelColourMisuse), null, `may not use a channel's own colour. It is only for the light behind Home and a slight card tint (${DOC}, A channel's own colour)`));
});

// ----- the document -----
test('an exception fails once nothing needs it, and a new problem is not hidden by an old exception', () => {
  const allowed = [{ file: 'a.css', where: '.a', value: 'width', why: 'x' }, { file: 'a.css', where: '.gone', value: 'left', why: 'x' }];
  const lines = problems(motion('a.css', '.a { transition: width 1s; } .b { transition: width 1s; }'), 'Motion exceptions', 'is slow', allowed);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^a\.css:1 \.b: width is slow/);
  assert.match(lines[1], /\.gone.*no longer needed/);
});

test('the document names every variable the styles have, and none that is gone', () => {
  const have = new Set(sheets.flatMap((f) => declarations(read(f))).map((d) => d.prop).filter((p) => p.startsWith('--')));
  runtimeNames().forEach((n) => have.add(n));
  const named = new Set(read(DOC).match(/--[a-z][\w-]*/g));
  none([...have].filter((v) => !named.has(v)).map((v) => `${v}: say what it is for in ${DOC} (Colours).`));
  none([...named].filter((v) => !have.has(v)).map((v) => `${v}: no stylesheet sets it any more, remove it from ${DOC}.`));
});

test('the document is linked, draws no diagram, and gives a reason for every exception', () => {
  assert.ok(read('AGENTS.md').includes(DOC));
  assert.ok(read('docs/architecture.md').includes('design-system.md'));
  assert.doesNotMatch(read(DOC), /```mermaid/);
  for (const name of ['Colour exceptions', 'Motion exceptions', 'Filter exceptions']) {
    for (const e of exceptions(name)) assert.ok(e.why.length > 15, `${name}: give the reason for ${e.where}`);
  }
});
