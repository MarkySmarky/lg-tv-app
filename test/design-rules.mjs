// What theme.test.mjs and design.test.mjs share: the files that ship, a small CSS reader, the lists in
// docs/design-system.md, and the checks. A check returns findings { file, line, where, value, at }.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { parse } from 'acorn';

const root = new URL('../', import.meta.url);
export const DOC = 'docs/design-system.md';
export const read = (p) => readFileSync(new URL(p, root), 'utf8');
const finding = (file, line, where, value) => ({ file, line, where, value, at: `${file}:${line} ${where}:` });
const lineAt = (text, i) => text.slice(0, i).split('\n').length;

// Everything that ends up in a package, by extension: app/ (not the downloaded list) and each brand's adapter and files.
export function shipped(...types) {
  const walk = (p) => !existsSync(new URL(p, root)) || p === 'app/data' ? []
    : statSync(new URL(p, root)).isDirectory() ? readdirSync(new URL(p, root)).flatMap((f) => walk(p + '/' + f)) : [p];
  const brands = readdirSync(new URL('platforms', root));
  return ['app', ...brands.flatMap((b) => [`platforms/${b}/platform.js`, `platforms/${b}/files`])].flatMap(walk)
    .filter((p) => types.includes(p.split('.').pop())).sort();
}

// ----- the document -----
// "**Name:** `a` `b`": the values in that paragraph.
export function listed(name) {
  const text = read(DOC).split(`**${name}:**`)[1];
  if (!text) throw new Error(`${DOC} has no "**${name}:**" list`);
  return [...text.split(/\n\s*\n/)[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}
// "**Name:**", then a table: File | Where | Value | Why.
export function exceptions(name) {
  const text = read(DOC).split(`**${name}:**`)[1];
  if (!text) throw new Error(`${DOC} has no "**${name}:**" table`);
  const rows = /\n\n((?:\|.*\n)+)/.exec(text)[1].trim().split('\n').slice(2);
  return rows.map((r) => {
    const [file, where, value, why] = r.split('|').slice(1, 5).map((c) => c.trim().replace(/^`(.*)`$/, '$1'));
    return { file, where, value, why };
  });
}
export const runtimeNames = () => listed('Set at run time');

// The lines to show: what no exception covers, and the exceptions nothing needs any more.
export function problems(found, name, fix, allowed = name ? exceptions(name) : []) {
  const same = (f, e) => f.file === e.file && f.where === e.where && f.value === e.value;
  return found.filter((f) => !allowed.some((e) => same(f, e)))
    .map((f) => `${f.at} ${f.value} ${fix}.` + (name ? ` Only if there is no other way: add it to "${name}" in ${DOC}, with the reason.` : ''))
    .concat(allowed.filter((e) => !found.some((f) => same(f, e)))
      .map((e) => `${DOC}: "${name}" lists ${e.file} ${e.where} (${e.value}), which is no longer needed: remove that line.`));
}

// ----- CSS -----
// Every declaration, with its line and the selector it is under. Throws on unbalanced braces, so nothing is skipped in silence.
export function declarations(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')), out = [], blocks = [];
  let from = 0, depth = 0, quote = '';
  const end = (i) => {
    const m = /^(\s*)([\w-]+)\s*:\s*([\s\S]+)$/.exec(text.slice(from, i));
    if (m) {
      out.push({
        line: lineAt(text, from + m[1].length), prop: m[2].startsWith('--') ? m[2] : m[2].toLowerCase(),
        where: blocks.filter((b) => !/^@(media|supports)/i.test(b)).join(' '),
        value: m[3].replace(/\s*!important\s*$/i, '').trim().replace(/\s+/g, ' '),
        keyframes: blocks.some((b) => /^@(-\w+-)?keyframes/i.test(b)),
      });
    }
    from = i + 1;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth) continue;
    else if (c === '{') { blocks.push(text.slice(from, i).trim().replace(/\s+/g, ' ')); from = i + 1; }
    else if (c === ';') end(i);
    else if (c === '}') {
      end(i);
      if (!blocks.length) throw new Error(`line ${lineAt(text, i)}: one } too many`);
      blocks.pop();
    }
  }
  if (blocks.length || quote || depth) throw new Error(`${blocks[0] || 'the stylesheet'}: something is never closed`);
  return out;
}
// A check on one declaration at a time: pick() gives the values that are wrong.
const perDeclaration = (pick) => (file, css) => declarations(css).flatMap((d) => pick(d).map((v) => finding(file, d.line, d.where, v)));

export const type = (file, css, prop) => perDeclaration((d) =>
  d.prop === prop || (d.prop === 'font' && prop === 'font-size') ? [d.value] : [])(file, css);

export const corners = perDeclaration((d) => /^(-webkit-)?border-(.+-)?radius$/.test(d.prop) ? d.value.split(/[\s/]+/).filter((v) => v !== '0') : []);

const SMOOTH = ['transform', 'opacity'];
export const motion = perDeclaration((d) => {
  const prop = d.prop.replace(/^-\w+-/, '');
  if (d.keyframes) return SMOOTH.includes(prop) || prop === 'animation-timing-function' ? [] : [prop];
  if (prop !== 'transition' && prop !== 'transition-property') return [];
  if (d.value === 'none') return [];
  return d.value.replace(/\([^()]*\)/g, '').split(',').flatMap((part) => {
    const names = part.trim().split(/\s+/).filter((w) => !/^([\d.+-]+m?s|ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|steps|cubic-bezier|var)$/.test(w))
      .map((w) => w.replace(/^-webkit-/, ''));
    return (names.length ? names : ['all']).filter((n) => !SMOOTH.includes(n));   // no name means everything
  });
});

export const filters = perDeclaration((d) => (/(^|-)filter$/.test(d.prop) && d.value !== 'none') || /\bblur\(/i.test(d.value)
  ? [(d.prop.endsWith('backdrop-filter') ? 'backdrop-filter: ' : '') + d.value] : []);

// A channel's own colour, set by a script (Set at run time in the document): behind things, never on them.
export const channelColourMisuse = perDeclaration((d) => runtimeNames().some((n) => new RegExp(`var\\(\\s*${n}(?![\\w-])`).test(d.value)) && (!/^background(-color|-image)?$/.test(d.prop) || /focus/.test(d.where))
  ? [`${d.prop}: ${d.value}`] : []);

// ----- colours -----
const NAMES = ('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse ' +
  'chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta ' +
  'darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet ' +
  'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green ' +
  'greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
  'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey ' +
  'lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
  'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive ' +
  'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
  'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey ' +
  'snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen ' +
  // the browser's own: they follow its settings, not the theme
  'accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas canvastext field fieldtext graytext highlight highlighttext ' +
  'linktext mark marktext selecteditem selecteditemtext visitedtext').split(' ').join('|');
// #hex, and any colour function but rgba(var(--ink), 0.1), which takes its colour from a variable.
const WRITTEN = /(?<!&)#[0-9a-f]{3,8}\b|%23[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\((?!\s*var\(--[\w-]+\)\s*(?:,\s*[\d.]+%?\s*)?\))[^)]*\)|\b(?:hwb|(?:ok)?l(?:ab|ch)|color-mix)\([^)]*\)|\bcolor\(\s*(?:from|srgb|display-p3|a98|prophoto|rec2020|xyz)[^)]*\)/gi;
const NAMED = new RegExp(`(?<![\\w-#.])(?:${NAMES})(?![\\w-(])`, 'gi');
// Outside CSS an ordinary word can be a colour's name (the remote's 'red' button), so it counts only next to a colour property.
const NAMED_FOR = new RegExp(`(?:color|background|fill|stroke|border|outline|shadow)[\\w-]*["']?\\s*[:=,(]\\s*["'\\\\]*(?:[\\d.]+\\w* \\w+ )?(${NAMES})(?![\\w-])|:\\s*(white|black)\\b`, 'gi');
const NOT_COLOURS = /^(animation|transition|font|will-change|content|counter|grid)/;
const TRIPLE = /^[\d.]+(?:deg)?%?(?:\s*,\s*|\s+)[\d.]+%?(?:\s*,\s*|\s+)[\d.]+%?$/;

const cssColours = perDeclaration((d) => {
  const plain = d.value.replace(/"[^"]*"|'[^']*'/g, ' ').replace(/url\([^)]*\)/g, ' ');
  return [
    ...(d.value.match(WRITTEN) || []),
    ...(NOT_COLOURS.test(d.prop) ? [] : plain.match(NAMED) || []),
    ...[...(/url\(/.test(d.value) ? d.value : '').matchAll(NAMED_FOR)].map((m) => m[1] || m[2]),      // inside a picture
    ...(d.prop.startsWith('--') && TRIPLE.test(d.value) ? [d.value] : []),
  ];
});

// The CSS in a page: its <style> blocks, and its style attributes.
function pageCss(html) {
  const out = [];
  const rest = html.replace(/<style[^>]*>([\s\S]*?)<\/style>|\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (all, block, a, b, i) => {
    out.push({ line: lineAt(html, i), css: block != null ? block : `style { ${a != null ? a : b} }`, inline: block == null });
    return all.replace(/[^\n]/g, ' ');
  });
  return { css: out, rest };
}
const inPage = (check) => (file, p) => check(file, p.css).map((f) => finding(file, p.line + f.line - 1, f.where, f.value));

export function colourLiterals(file, text) {
  if (file.endsWith('.css')) return cssColours(file, text);
  const page = file.endsWith('.html') ? pageCss(text) : { css: [], rest: text };
  const at = (m, value) => {
    const i = m.index + m[0].lastIndexOf(value), name = /([\w-]+)["']?\s*[:=]\s*["']?$/.exec(page.rest.slice(0, i));
    return finding(file, lineAt(page.rest, i), name ? name[1] : '', value);
  };
  return [
    ...page.css.flatMap((p) => inPage(cssColours)(file, p)),
    ...[...page.rest.matchAll(WRITTEN)].map((m) => at(m, m[0])),
    ...[...page.rest.matchAll(NAMED_FOR)].map((m) => at(m, m[1] || m[2])),
  ];
}

// ----- what scripts and pages may not set -----
const COLOUR_PROP = /color|shadow|^background|^border(?!.*(radius|width|style|spacing|collapse))|^outline(?!.*(width|style|offset))|^(fill|stroke)(style)?$|^csstext$/i;
const DESIGN_PROP = /^font|radius$|filter$|^(webkit|-webkit-)?(transition|animation)/i;
const ORDINARY = /^(color|fill|stroke|background|border|outline)$/;       // on its own, also a fine name for other things

export const inlineStyles = (file, html) => pageCss(html).css.filter((p) => p.inline).flatMap((p) => inPage(perDeclaration((d) =>
  COLOUR_PROP.test(d.prop) || DESIGN_PROP.test(d.prop) || d.prop.startsWith('--') ? [d.prop] : []))(file, p));

export function runtimeStyles(file, code) {
  const out = [], styles = new Set(), nodes = [];
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (typeof n.type === 'string') nodes.push(n);
    for (const k of Object.keys(n)) if (typeof n[k] === 'object') walk(n[k]);
  })(parse(code, { ecmaVersion: 'latest', sourceType: 'script' }));

  const text = (n) => !n ? null : n.type === 'Literal' ? String(n.value) : n.type === 'TemplateLiteral' && !n.expressions.length ? n.quasis[0].value.cooked : null;
  const member = (n) => n.type !== 'MemberExpression' ? null : n.computed ? text(n.property) : n.property.name;
  const isStyle = (n) => member(n) === 'style' || (n.type === 'Identifier' && styles.has(n.name));    // el.style, or var s = el.style
  const add = (n, value) => out.push(finding(file, lineAt(code, n.start), code.slice(n.start, n.end).split('\n')[0].slice(0, 80), value));
  for (const n of nodes) {
    if (n.type === 'VariableDeclarator' && n.init && n.id.type === 'Identifier' && member(n.init) === 'style') styles.add(n.id.name);
    if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && member(n.right) === 'style') styles.add(n.left.name);
  }
  for (const n of nodes) {
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') {
      const name = member(n.left), style = isStyle(n.left.object);
      if (name === null) { if (style) add(n, 'style[…]'); }
      else if (name === 'style' || (COLOUR_PROP.test(name) && (style || !ORDINARY.test(name))) || (style && DESIGN_PROP.test(name))) add(n, name);
    } else if (n.type === 'CallExpression') {
      const call = member(n.callee), [a, b] = n.arguments;
      if (call === 'setProperty') {
        const name = text(a);
        if (name === null) add(n, 'setProperty(…)');
        else if (name.startsWith('--') ? !runtimeNames().includes(name) : COLOUR_PROP.test(name) || DESIGN_PROP.test(name)) add(n, name);
      } else if (call === 'setAttribute' || call === 'setAttributeNS') {
        const [name, value] = call === 'setAttribute' ? [text(a), text(b)] : [text(b), text(n.arguments[2])];
        if (name === 'style' || (name && (COLOUR_PROP.test(name) || DESIGN_PROP.test(name)) && !/^(none|currentColor|transparent|inherit)$/.test(value))) add(n, name);
      } else if (call === 'assign' && a && isStyle(a)) add(n, 'Object.assign(style)');
      else if (call === 'createElement' && /^style$/i.test(text(a))) add(n, '<style>');
      else if (call === 'insertRule') add(n, 'insertRule');
      else if (call === 'animate') {
        const frames = a && a.type === 'ArrayExpression' ? a.elements : [a];
        if (!frames.every((f) => f && f.type === 'ObjectExpression' && f.properties.every((p) => p.type === 'Property' && !p.computed))) add(n, 'animate(…)');
        else frames.flatMap((f) => f.properties).map((p) => p.key.name || p.key.value)
          .filter((k) => !SMOOTH.concat('offset', 'easing', 'composite').includes(k)).forEach((k) => add(n, `animate(${k})`));
      }
    } else if ((n.type === 'Literal' && typeof n.value === 'string' && /\bstyle\s*=/i.test(n.value)) ||
        (n.type === 'TemplateElement' && /\bstyle\s*=/i.test(n.value.raw))) add(n, 'style="…"');
  }
  return out;
}
