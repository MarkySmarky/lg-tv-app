// Shared UI building blocks: element helper, tiles, horizontal rows, a virtualized grid, toast, hint bar.
(function (App) {
  'use strict';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Punctuation and symbols (ASCII, Latin-1, general punctuation); letters of every script stay.
  // Not /[^\p{L}\p{N} ]/u: that is ES2018, and Samsung's 2018 TV engine throws on it.
  var PUNCTUATION = /[!-\/:-@\[-`{-~¡-¿×÷‐-⁞]/g;

  function initials(name) {
    var words = name.replace(PUNCTUATION, '').split(/\s+/).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
  }

  // iptv-org uses UK where the flag service (ISO 3166) uses GB.
  var FLAG_CODES = { UK: 'gb' };
  function flagUrl(code) { return 'https://flagcdn.com/w160/' + (FLAG_CODES[code] || code.toLowerCase()) + '.png'; }

  // imgur refuses TV browsers (429), so its logos ship in the install (scripts/fetch-logos.mjs).
  function logoSrc(ch) {
    return /imgur\.com/.test(ch.l) ? 'data/logos/' + String(ch.id).replace(/[^\w.-]/g, '_') + '.webp' : ch.l;
  }

  // Logo on a light plate (white logos get a thin dark outline); initials until the logo loads.
  // named: no logo shows the whole name as type (imgur refuses TV browsers, so this is common).
  function plate(ch, cls, named) {
    var p = el('div', 'plate' + (cls ? ' ' + cls : ''));
    p.appendChild(el('div', 'initials', named ? ch.n : initials(ch.n)));
    if (ch.l) {
      var img = new Image();
      img.className = 'logo';
      img.onload = function () { img.classList.add('loaded'); p.classList.add('has-logo'); };
      img.onerror = function () {
        // No bundled copy (preview, or a channel added since install): try the original once.
        if (img.src.indexOf('data/logos/') >= 0) { img.src = ch.l; return; }
        if (img.parentNode) img.parentNode.removeChild(img);
      };
      img.src = logoSrc(ch);
      p.appendChild(img);
    }
    return p;
  }

  // "flag · country name" line, for lists that mix countries.
  function where(country) {
    var w = el('div', 'where');
    var f = new Image();
    f.className = 'mini-flag';
    f.onerror = function () { if (f.parentNode) f.parentNode.removeChild(f); };
    f.src = flagUrl(country.code);
    w.appendChild(f);
    w.appendChild(el('span', null, country.name));
    return w;
  }

  function spinner(cls) { return el('div', 'spinner' + (cls ? ' ' + cls : '')); }

  // Tuning: a thin line of light sweeping across a track.
  function loadbar() { var b = el('div', 'loadbar'); b.appendChild(el('i')); return b; }

  // Channel tile: logo plate + name (+ country line) + favorite/offline badges.
  // opts: {showCountry: bool, country: Country, card: bool (Home: a wide logo card)}
  function channelTile(ch, store, opts) {
    var t = el('div', 'tile channel' + (opts && opts.card ? ' card' : ''));
    var art = plate(ch, 'art', opts && opts.card);
    t.appendChild(art);
    t.appendChild(el('div', 'name', ch.n));
    if (opts && opts.showCountry && opts.country) t.appendChild(where(opts.country));
    if (store.isFav(ch.id)) t.appendChild(el('div', 'badge fav', '★'));
    if (store.isFailed(ch.id)) {
      t.classList.add('failed');
      t.appendChild(el('div', 'badge off', 'May be off-air'));
    }
    return t;
  }

  function countryTile(country, store) {
    var t = el('div', 'tile country');
    var art = el('div', 'art');
    var code = el('div', 'initials', country.code);
    art.appendChild(code);
    var img = new Image();
    img.className = 'flag';
    img.onload = function () { code.style.display = 'none'; };
    img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
    img.src = flagUrl(country.code);
    art.appendChild(img);
    t.appendChild(art);
    t.appendChild(el('div', 'name', country.name));
    t.appendChild(el('div', 'sub', App.Format.channels(country.count)));
    if (store.isPinned('country', country.code)) t.appendChild(el('div', 'badge fav', '📌'));
    return t;
  }

  var CATEGORY_GRADIENTS = [
    ['#ff5f6d', '#c2185b'], ['#43e97b', '#1b8a5a'], ['#ffb347', '#e8710a'], ['#7f7fd5', '#4b3fa8'],
    ['#00c6ff', '#0072ff'], ['#a8e063', '#4f8a10'], ['#f7797d', '#a33c8c'], ['#36d1dc', '#2a6fdb']
  ];
  function categoryTile(cat, store, i) {
    var t = el('div', 'tile category');
    var g = CATEGORY_GRADIENTS[i % CATEGORY_GRADIENTS.length];
    t.style.background = 'linear-gradient(135deg, ' + g[0] + ', ' + g[1] + ')';
    t.appendChild(el('div', 'name big', App.Format.categoryIcon(cat.id) + ' ' + cat.name));
    t.appendChild(el('div', 'sub', App.Format.channels(cat.count)));
    if (store.isPinned('category', cat.id)) t.appendChild(el('div', 'badge fav', '📌'));
    return t;
  }

  function actionTile(label, sub, cls) {
    var t = el('div', 'tile action ' + (cls || ''));
    t.appendChild(el('div', 'name big', label));
    if (sub) t.appendChild(el('div', 'sub', sub));
    return t;
  }

  // ---------- Rows: vertical list of horizontal carousels (home screen) ----------
  // rows: [{title, items: [{make(): Element, ok(), fav()}]}]
  function Rows(rows, onFocusChange) {
    this.rows = rows;
    this.mem = rows.map(function () { return 0; });
    this.pos = null;
    this.onFocusChange = onFocusChange || function () {};
    this.el = el('div', 'rows');
    this.inner = el('div', 'rows-inner');
    this.el.appendChild(this.inner);
    this.rowEls = [];
    this.tracks = [];
    var self = this;
    rows.forEach(function (row, r) {
      var rowEl = el('section', 'row' + (row.cls ? ' ' + row.cls : ''));
      if (row.title) rowEl.appendChild(el('h2', null, row.title));
      var track = el('div', 'track');
      row.items.forEach(function (item, c) {
        var t = item.make();
        t.addEventListener('mouseenter', function () { self.focus({ r: r, c: c }); });
        t.addEventListener('click', function () { self.focus({ r: r, c: c }); item.ok(); });
        track.appendChild(t);
      });
      rowEl.appendChild(track);
      self.inner.appendChild(rowEl);
      self.rowEls.push(rowEl);
      self.tracks.push(track);
    });
  }

  Rows.prototype.lengths = function () { return this.rows.map(function (r) { return r.items.length; }); };

  Rows.prototype.first = function () {
    var L = this.lengths();
    for (var r = 0; r < L.length; r++) if (L[r]) return { r: r, c: 0 };
    return null;
  };

  Rows.prototype.focus = function (pos) {
    if (!pos) return;
    if (this.pos) {
      var old = this.tracks[this.pos.r].children[this.pos.c];
      if (old) old.classList.remove('focused');
    }
    this.pos = pos;
    this.mem[pos.r] = pos.c;
    var tile = this.tracks[pos.r].children[pos.c];
    tile.classList.add('focused');
    // Horizontal: keep the focused tile in view with a little left context.
    // (offsetLeft is measured from .rows, so take away where the track itself starts.)
    // Never scroll a row whose tiles all fit, and never past its last tile.
    var track = this.tracks[pos.r], room = this.el.clientWidth - track.offsetLeft - 90;
    var x = Math.max(0, Math.min(tile.offsetLeft - track.offsetLeft - 140, track.scrollWidth - room));
    track.style.transform = 'translateX(' + -x + 'px)';
    // Vertical: bring the focused row to the top, but not past the end: then stop at the first row
    // that keeps the last one in view, so no row is ever half cut at the top.
    var y = this.rowEls[pos.r].offsetTop, end = this.inner.offsetHeight - this.el.clientHeight;
    if (y > end) for (var i = 0; i <= pos.r; i++) if (this.rowEls[i].offsetTop >= end) { y = this.rowEls[i].offsetTop; break; }
    y = Math.max(0, y);
    this.inner.style.transform = 'translateY(' + -y + 'px)';
    this.onFocusChange(this.current());
  };

  Rows.prototype.current = function () { return this.pos ? this.rows[this.pos.r].items[this.pos.c] : null; };

  Rows.prototype.move = function (dir) {
    if (!this.pos) { this.focus(this.first()); return true; }
    var next = App.Nav.rowsMove(this.pos, this.lengths(), this.mem, dir);
    if (!next) return false;
    this.focus(next);
    return true;
  };

  // Restore focus near a remembered row key / column after a rebuild.
  Rows.prototype.restore = function (key, c) {
    for (var r = 0; r < this.rows.length; r++) {
      if (this.rows[r].key === key && this.rows[r].items.length) {
        this.focus({ r: r, c: Math.min(c, this.rows[r].items.length - 1) });
        return;
      }
    }
    this.focus(this.first());
  };

  // ---------- VirtualGrid: only renders the tiles near the viewport ----------
  var PAD = 22; // room for the focused tile's scale-up at the edges
  // opts: {items, cols, tileH, rowGap, height, make(item, i): Element, ok(item, i), onFocus(i)}
  function VirtualGrid(opts) {
    this.o = opts;
    this.index = -1;
    this.top = 0;
    this.live = {};
    this.el = el('div', 'vgrid');
    this.el.style.height = opts.height + 'px';
    this.inner = el('div', 'vgrid-inner');
    this.el.appendChild(this.inner);
    var rows = Math.ceil(opts.items.length / opts.cols);
    this.inner.style.height = PAD * 2 + rows * this.rowH() + 'px';
    if (!opts.items.length) this.el.appendChild(el('div', 'empty', opts.emptyText || 'Nothing here yet.'));
    this.render();
  }

  VirtualGrid.prototype.rowH = function () { return this.o.tileH + this.o.rowGap; };

  VirtualGrid.prototype.render = function () {
    var o = this.o, rowH = this.rowH(), self = this;
    var firstRow = Math.max(0, Math.floor(this.top / rowH) - 1);
    var lastRow = Math.ceil((this.top + o.height) / rowH) + 1;
    var from = firstRow * o.cols, to = Math.min(o.items.length, (lastRow + 1) * o.cols);
    var keep = {};
    for (var i = from; i < to; i++) {
      keep[i] = true;
      if (this.live[i]) continue;
      var t = o.make(o.items[i], i);
      t.style.position = 'absolute';
      t.style.left = (i % o.cols) * (100 / o.cols) + '%';
      t.style.width = 'calc(' + 100 / o.cols + '% - ' + o.colGap + 'px)';
      t.style.top = PAD + Math.floor(i / o.cols) * rowH + 'px';
      (function (idx) {
        t.addEventListener('mouseenter', function () { self.setIndex(idx); });
        t.addEventListener('click', function () { self.setIndex(idx); o.ok(o.items[idx], idx); });
      })(i);
      if (i === this.index) t.classList.add('focused');
      this.inner.appendChild(t);
      this.live[i] = t;
    }
    for (var k in this.live) {
      if (!keep[k]) { this.inner.removeChild(this.live[k]); delete this.live[k]; }
    }
    this.inner.style.transform = 'translateY(' + -this.top + 'px)';
  };

  VirtualGrid.prototype.setIndex = function (i) {
    if (i < 0 || i >= this.o.items.length) return;
    if (this.live[this.index]) this.live[this.index].classList.remove('focused');
    this.index = i;
    var rowH = this.rowH(), rowTop = Math.floor(i / this.o.cols) * rowH;
    if (rowTop < this.top) this.top = rowTop;
    else if (rowTop + rowH + PAD * 2 > this.top + this.o.height) this.top = rowTop + rowH + PAD * 2 - this.o.height;
    this.render();
    if (this.live[i]) this.live[i].classList.add('focused');
    if (this.o.onFocus) this.o.onFocus(i);
  };

  VirtualGrid.prototype.blur = function () {
    if (this.live[this.index]) this.live[this.index].classList.remove('focused');
  };
  VirtualGrid.prototype.refocus = function () { this.setIndex(this.index < 0 ? 0 : this.index); };

  VirtualGrid.prototype.move = function (dir) {
    if (this.index < 0) { this.setIndex(0); return true; }
    var n = App.Nav.gridMove(this.index, this.o.items.length, this.o.cols, dir);
    if (n === -1) return false;
    this.setIndex(n);
    return true;
  };

  VirtualGrid.prototype.current = function () { return this.o.items[this.index]; };

  // Re-render every visible tile (badges may have changed while another screen was open).
  VirtualGrid.prototype.refreshAll = function () {
    for (var k in this.live) this.inner.removeChild(this.live[k]);
    this.live = {};
    this.render();
    if (this.live[this.index]) this.live[this.index].classList.add('focused');
  };

  // Re-render a tile in place (e.g. after favoriting) without moving focus.
  VirtualGrid.prototype.refreshTile = function (i) {
    if (!this.live[i]) return;
    this.inner.removeChild(this.live[i]);
    delete this.live[i];
    this.render();
    if (i === this.index && this.live[i]) this.live[i].classList.add('focused');
  };

  // ---------- toast + hint bar ----------
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  // hints: [[keyLabel, text, cls?]]
  function hints(list) {
    var bar = document.getElementById('hints');
    bar.innerHTML = '';
    list.forEach(function (h) {
      var item = el('span', 'hint');
      item.appendChild(el('span', 'key ' + (h[2] || ''), h[0]));
      item.appendChild(document.createTextNode(h[1]));
      bar.appendChild(item);
    });
  }

  App.UI = {
    el: el, channelTile: channelTile, countryTile: countryTile, categoryTile: categoryTile,
    actionTile: actionTile, plate: plate, where: where, spinner: spinner, loadbar: loadbar, flagUrl: flagUrl, logoSrc: logoSrc, initials: initials, Rows: Rows, VirtualGrid: VirtualGrid, toast: toast, hints: hints
  };
})(window.App = window.App || {});
