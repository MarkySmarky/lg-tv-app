// Runs inside the page (page.addInitScript): measures what a person would see. Used by design.spec.mjs.
// What lies behind a text comes from the browser's own hit test, so bars and panels that are not its
// ancestors count too; the layers are then blended like the browser does.
//
// Not measured: pictures (a logo, a flag: counted as white, black and see-through, whichever is worst),
// blurred shadows, rounded corners, filters, and a ::before / ::after that isn't position: absolute.
export function probe() {
  const VIDEO = [12, 13, 15, 1];                                    // the picture counts as a dark one
  const PICTURE = [[255, 255, 255, 1], [0, 0, 0, 1], [0, 0, 0, 0]];
  const SMALL_PRINT = '.menu-ver, .az > div, .grow .num';                    // test/theme.test.mjs allows these 3 as well
  const shown = new Map();                                                   // a screen's element -> its name in App.Screens

  // ----- colours -----
  // 'rgb(1, 2, 3)' or 'rgba(1, 2, 3, 0.4)', also when a place follows it: 'rgb(1, 2, 3) 45%'.
  const rgba = (s) => { const [r, g, b, a = 1] = s.slice(0, s.indexOf(')')).match(/[\d.]+(?:e-?\d+)?/g).map(Number); return [r, g, b, a]; };
  const over = (top, under) => {
    const a = top[3] + under[3] * (1 - top[3]);
    return a ? [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) : [0, 0, 0, 0];
  };
  function light(c) {
    const [r, g, b] = c.map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }
  // Split at the commas outside brackets.
  function split(s) {
    const out = ['']; let depth = 0;
    for (const ch of s) {
      if (ch === '(') depth++; else if (ch === ')') depth--;
      if (ch === ',' && !depth) out.push(''); else out[out.length - 1] += ch;
    }
    return out.map((p) => p.trim()).filter(Boolean);
  }
  const inside = (gradient) => split(gradient.slice(gradient.indexOf('(') + 1, -1));
  const stops = (gradient) => inside(gradient).filter((p) => /^rgb/.test(p));

  // A round light has a place: its colour at x, y. (A straight gradient counts as its worst stop.)
  function radial(gradient, box, x, y) {
    const at = /^(?:(circle)|([\d.]+)px ([\d.]+)px) at (-?[\d.]+)(%|px) (-?[\d.]+)(%|px)/.exec(inside(gradient)[0]);
    if (!at) return stops(gradient).map(rgba);
    const cx = at[5] === '%' ? box.width * at[4] / 100 : +at[4], cy = at[7] === '%' ? box.height * at[6] / 100 : +at[6];
    const far = Math.hypot(Math.max(cx, box.width - cx), Math.max(cy, box.height - cy));
    const rx = at[1] ? far : +at[2], ry = at[1] ? far : +at[3];
    const t = Math.hypot((x - box.left - cx) / rx, (y - box.top - cy) / ry);
    const list = stops(gradient).map((s) => {
      const p = /\)\s+(-?[\d.]+)(%|px)/.exec(s);
      return { c: rgba(s), t: p ? p[1] / (p[2] === '%' ? 100 : rx) : null };
    });
    if (list[0].t === null) list[0].t = 0;
    if (list[list.length - 1].t === null) list[list.length - 1].t = 1;
    list.forEach((s, i) => {
      if (s.t !== null) return;
      let n = i; while (list[n].t === null) n++;
      s.t = list[i - 1].t + (list[n].t - list[i - 1].t) / (n - i + 1);
    });
    const n = list.findIndex((s) => s.t >= t);
    if (n === 0) return [list[0].c];
    if (n === -1) return [list[list.length - 1].c];
    const a = list[n - 1], b = list[n], f = (t - a.t) / (b.t - a.t || 1), alpha = a.c[3] * (1 - f) + b.c[3] * f;
    return [alpha ? [0, 1, 2].map((i) => (a.c[i] * a.c[3] * (1 - f) + b.c[i] * b.c[3] * f) / alpha).concat(alpha) : [0, 0, 0, 0]];
  }

  // ----- layers -----
  // The page is drawn bottom up from layers: { options: the colours it can have here, groups: see-through ancestors }.
  function fill(style, box, x, y) {
    if (style.webkitBackgroundClip === 'text' || x < box.left || x > box.right || y < box.top || y > box.bottom) return [];
    const out = [];
    const colour = rgba(style.backgroundColor);
    if (colour[3]) out.push([colour]);
    for (const image of split(style.backgroundImage).reverse()) {
      if (image === 'none') continue;
      out.push(/^radial/.test(image) ? radial(image, box, x, y) : /^linear/.test(image) ? stops(image).map(rgba) : PICTURE);
    }
    return out;
  }
  function pseudoBox(el, style) {
    let holder = el;
    while (holder.parentElement && getComputedStyle(holder).position === 'static' && getComputedStyle(holder).transform === 'none') holder = holder.parentElement;
    const h = holder.getBoundingClientRect(), left = h.left + holder.clientLeft + parseFloat(style.left), top = h.top + holder.clientTop + parseFloat(style.top);
    const width = parseFloat(style.width), height = parseFloat(style.height);
    return { left, top, width, height, right: left + width, bottom: top + height };
  }
  // Everything about a point that doesn't change with the theme: the elements there, from the bottom up.
  function look(x, y) {
    return { x, y, els: document.elementsFromPoint(x, y).reverse().map((el) => {
      const groups = [];
      for (let e = el; e; e = e.parentElement) { const o = +getComputedStyle(e).opacity; if (o < 1) groups.unshift({ e, o }); }
      return { el, groups, style: getComputedStyle(el), box: el.getBoundingClientRect(), pseudo: ['::before', '::after'].map((p) => getComputedStyle(el, p)) };
    }) };
  }
  function layersOf(point, it) {
    const { x, y } = point;
    if (it.style.display === 'none') return [];   // this theme or light hides it
    let all = fill(it.style, it.box, x, y);
    if (it.el.tagName === 'VIDEO') all = it.el.hasAttribute('src') ? [[VIDEO]] : [];
    if (it.el.tagName === 'IMG') all.push(PICTURE);
    const layers = all.map((options) => ({ options, groups: it.groups }));
    for (const s of it.pseudo) {
      if (s.content === 'none' || s.display === 'none' || s.position !== 'absolute') continue;
      const groups = +s.opacity < 1 ? it.groups.concat({ e: s, o: +s.opacity }) : it.groups;
      for (const options of fill(s, pseudoBox(it.el, s), x, y)) layers.push({ options, groups });
    }
    return layers;
  }
  // Blend layers; the ones inside a see-through element are blended together first.
  function blend(layers, depth) {
    let out = [0, 0, 0, 0];
    for (let i = 0; i < layers.length; i++) {
      const g = layers[i].groups[depth];
      if (!g) { out = over(layers[i].c, out); continue; }
      let n = i; while (n < layers.length && layers[n].groups[depth] && layers[n].groups[depth].e === g.e) n++;
      const c = blend(layers.slice(i, n), depth + 1);
      out = over([c[0], c[1], c[2], c[3] * g.o], out);
      i = n - 1;
    }
    return out;
  }
  // [[without the ink, with it], …] for every combination of colours at a point, or null when something covers it.
  // ink: { el, options }, drawn on top of el's own layers; none = just what is there.
  function pixels(point, ink) {
    let layers = [], at = -1;
    for (const it of point.els) {
      layers = layers.concat(layersOf(point, it));
      if (ink && it.el === ink.el) { at = layers.length; layers.push({ options: ink.options, groups: it.groups, ink: true }); }
    }
    if (ink && at < 0) return null;
    let from = 0;
    layers.forEach((l, i) => { if (!l.ink && !l.groups.length && l.options.every((c) => c[3] === 1)) from = i; });
    if (ink && from > at) return null;
    layers = layers.slice(from);
    let sets = [[]];
    for (const l of layers) sets = sets.flatMap((s) => l.options.map((c) => s.concat({ c, groups: l.groups, ink: l.ink })));
    return sets.map((s) => [blend(s.filter((l) => !l.ink), 0), blend(s, 0)]);
  }

  // ----- finding things -----
  const inPage = (r) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  function name(el) {
    const own = (e) => e.id ? '#' + e.id : e.getAttribute('class') ? '.' + e.getAttribute('class').trim().split(/\s+/).join('.') : e.tagName.toLowerCase();
    const text = (el.placeholder && !el.value ? el.placeholder : el.value || el.textContent).trim().replace(/\s+/g, ' ');
    return (el.parentElement && el.parentElement !== document.body && !el.id ? own(el.parentElement) + ' > ' : '') + own(el) + (text ? ' "' + (text.length > 24 ? text.slice(0, 24) + '…' : text) + '"' : '');
  }
  function findTexts() {
    const out = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (/^(SCRIPT|STYLE)$/.test(el.tagName) || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
      let rects = [];
      if (el.tagName === 'INPUT') {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el), pad = parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth);
        if (el.value || el.placeholder) rects = [new DOMRect(r.left + pad, r.top, r.width - 2 * pad, r.height)];
      } else if (el.matches('svg.icon')) rects = [el.getBoundingClientRect()];   // an icon says something too: 3
      else for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects = rects.concat(Array.from(range.getClientRects()));
      }
      rects = rects.filter(inPage);
      if (!rects.length) continue;
      const points = rects.slice(0, 4).flatMap((r) => [r.left + 2, r.left + r.width / 2, r.right - 2].map((x) => look(x, r.top + r.height / 2)))
        .filter((p) => p.els.some((it) => it.el === el && it.groups.every((g) => g.o)));   // there, and not faded out
      if (points.length) out.push({ el, points, name: name(el) });
    }
    return out;
  }
  function checkText(t) {
    const s = getComputedStyle(t.el), size = parseFloat(s.fontSize), icon = t.el.tagName === 'svg';
    let options = [rgba(s.webkitTextFillColor)];
    if (icon) options = [rgba(s.color)];
    else if (options[0][3] === 0 && s.webkitBackgroundClip === 'text') options = s.backgroundImage === 'none' ? [rgba(s.backgroundColor)] : stops(s.backgroundImage).map(rgba);
    else if (t.el.placeholder && !t.el.value) {
      const p = getComputedStyle(t.el, '::placeholder'), c = rgba(p.color);
      options = [[c[0], c[1], c[2], c[3] * p.opacity]];
    }
    const need = icon || size >= 24 || (size >= 19 && +s.fontWeight >= 700) || t.el.matches(SMALL_PRINT) ? 3 : 4.5;
    let got = Infinity;
    for (const p of t.points) for (const [back, text] of pixels(p, { el: t.el, options }) || []) got = Math.min(got, contrast(back, text));
    return { got, need };
  }

  // ----- the focus -----
  // What can show the focus on an element or anything in it: a fill, a ring, a border.
  function marks(el) {
    const s = getComputedStyle(el), out = [];
    out.push({ kind: 'fill', off: 0, options: s.backgroundImage === 'none' ? [rgba(s.backgroundColor)] : stops(s.backgroundImage).map(rgba) });
    for (const shadow of s.boxShadow === 'none' ? [] : split(s.boxShadow)) {
      const c = shadow.slice(0, shadow.indexOf(')') + 1), [x, y, blur, spread] = shadow.slice(c.length).match(/-?[\d.]+/g).map(Number);
      if (!x && !y && !blur && spread >= 2 && !/inset/.test(shadow)) out.push({ kind: 'ring', off: spread, options: [rgba(c)] });
    }
    if (parseFloat(s.borderTopWidth) >= 2) out.push({ kind: 'border', off: 0, options: [rgba(s.borderTopColor)] });
    return out;
  }
  const around = (r, off) => [[r.left - off, (r.top + r.bottom) / 2], [r.right + off, (r.top + r.bottom) / 2], [(r.left + r.right) / 2, r.top - off], [(r.left + r.right) / 2, r.bottom + off]]
    .filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight).map(([x, y]) => look(x, y));
  function findFocused() {
    return Array.from(document.querySelectorAll('.focused')).filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && inPage(el.getBoundingClientRect()))
      .map((el) => ({ el, name: name(el), parts: [el].concat(Array.from(el.querySelectorAll('div, span, i, b'))).map((part) => ({ part, points: {} })) }));
  }
  // The best mark's contrast: with what surrounds it, and (a fill, a border) with the same thing unfocused.
  function checkFocus(f) {
    const lit = f.parts.map((p) => marks(p.part));
    f.el.classList.remove('focused');
    const plain = f.parts.map((p) => marks(p.part));
    f.el.classList.add('focused');
    let best = 0;
    f.parts.forEach((p, i) => lit[i].forEach((m) => {
      const old = plain[i].filter((o) => o.kind === m.kind);
      if (old.some((o) => JSON.stringify(o) === JSON.stringify(m)) || m.options.every((c) => !c[3])) return;
      const points = p.points[m.off] || (p.points[m.off] = around(p.part.getBoundingClientRect(), m.off + 3));
      let got = Infinity;
      for (const point of points) for (const [back] of pixels(point)) for (const c of m.options) {
        const now = over(c, back);
        got = Math.min(got, contrast(now, back));
        if (m.kind !== 'ring') for (const o of old) for (const was of o.options) got = Math.min(got, contrast(now, over(was, back)));
      }
      if (got !== Infinity) best = Math.max(best, got);
    }));
    return best;
  }

  // ----- the styles -----
  const sheet = (file) => Array.from(document.styleSheets).find((s) => (s.href || '').endsWith('/' + file));
  const rulesOf = (list) => Array.from(list).flatMap((r) => r.selectorText ? [r] : r.cssRules && r.type !== CSSRule.KEYFRAMES_RULE ? rulesOf(r.cssRules) : []);
  // Every selector that gives something a colour: in themes.css all of them, in styles.css those using a colour variable.
  function coloured() {
    const theme = rulesOf(sheet('themes.css').cssRules), style = rulesOf(sheet('styles.css').cssRules);
    const names = new Set(theme.flatMap((r) => r.cssText.match(/--[\w-]+(?=\s*:)/g) || []));
    const uses = (text) => (text.match(/var\(--[\w-]+/g) || []).some((v) => names.has(v.slice(4)));
    for (const r of style) for (const [, n, value] of r.cssText.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) if (uses(value)) names.add(n);   // --edge
    return Array.from(new Set(theme.concat(style.filter((r) => uses(r.cssText))).flatMap((r) => split(r.selectorText))));
  }
  const plainSelector = (s) => s.replace(/::[\w-]+/g, '').replace(/:(hover|focus|active)\b/g, '').trim() || '*';
  const visibleMatch = (s) => Array.from(document.querySelectorAll(plainSelector(s))).some((el) => el.getClientRects().length);

  window.addEventListener('DOMContentLoaded', () => {
    // Nothing moves, so a measurement never depends on when it is made; everything can be hit-tested.
    const still = document.createElement('style');
    still.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; pointer-events: auto !important; }';
    document.head.appendChild(still);
    // Remember which screen made which element.
    for (const key of Object.keys(App.Screens)) {
      if (!isScreen(App.Screens[key])) continue;
      App.Screens[key] = new Proxy(App.Screens[key], { construct(Screen, args) { const s = Reflect.construct(Screen, args); shown.set(s.el, key); return s; } });
    }
  });
  // The app sends every key to the screen's onAction; the helpers next to them have none.
  const isScreen = (S) => typeof S === 'function' && !!S.prototype && typeof S.prototype.onAction === 'function';

  window.__design = {
    screens: () => Object.keys(App.Screens).filter((k) => isScreen(App.Screens[k])),
    selectors: coloured,
    // Pictures on the page have loaded or failed, and their handlers have run. One can join while others load: look again.
    async settled() {
      for (let waiting = true; waiting;) {
        const loading = Array.from(document.images).filter((i) => !i.complete);
        await Promise.all(loading.map((i) => new Promise((r) => { i.addEventListener('load', r); i.addEventListener('error', r); })));
        await new Promise((r) => setTimeout(r));
        waiting = Array.from(document.images).some((i) => !i.complete);
      }
    },
    // What it thinks is behind each text now, to compare with a real screenshot: [{ name, x, y, backs }].
    backs: () => findTexts().flatMap((t) => t.points.map((p) => ({ name: t.name, x: p.x, y: p.y,
      backs: (pixels(p, { el: t.el, options: [[0, 0, 0, 0]] }) || []).map(([back]) => back) }))).filter((p) => p.backs.length),
    // Everything on the page now, in every theme; where the background light shows, in every light.
    measure() {
      const root = document.documentElement, was = [root.className, document.body.className];
      const lit = Array.from(document.querySelectorAll('.home, #splash')).some((e) => e.getClientRects().length);
      const skies = Array.from(new Set(coloured().join().match(/\.sky-\w+/g))).map((s) => s.slice(1));
      const texts = findTexts(), focused = findFocused(), covered = new Set(), low = [];
      const open = new Set(coloured());
      let measured = 0;
      for (const theme of App.Theme.all) {
        App.Theme.apply(theme.id);
        for (const sky of lit ? skies : [was[1].match(/sky-\w+/)[0]]) {
          document.body.className = was[1].replace(/sky-\w+/, sky);
          for (const s of open) if (visibleMatch(s)) { covered.add(s); open.delete(s); }
          for (const t of texts) {
            const { got, need } = checkText(t);
            if (got === Infinity) continue;
            measured++;
            if (got < need) low.push({ theme: theme.id, sky: lit ? sky : '', what: 'text', name: t.name, got, need });
          }
          for (const f of focused) {
            const got = checkFocus(f);
            if (got < 3) low.push({ theme: theme.id, sky: lit ? sky : '', what: 'focus', name: f.name, got, need: 3 });
          }
        }
      }
      [root.className, document.body.className] = was;
      return { low, measured, texts: texts.length, focused: focused.length, covered: Array.from(covered),
        shown: Array.from(shown).filter(([el]) => el.getClientRects().length).map(([, key]) => key) };
    },
  };
}
