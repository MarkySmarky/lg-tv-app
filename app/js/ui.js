// Shared UI building blocks: element helper, tiles, horizontal rows, a virtualized grid, toast, hint bar.
(function (App) {
  'use strict';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Every icon, drawn as SVG lines (24×24): TV fonts lack many symbols and emoji and show squares.
  var SVG = 'http://www.w3.org/2000/svg';
  var ICONS = {
    radio: 'M3 9h18v11H3zM6.5 9L17 4M8.5 12a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM14.5 12.5H18M14.5 16H18',
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5L21 21',
    favorites: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z',
    countries: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    categories: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
    pin: 'M8 3h8l-1.5 7 3.5 3v2H6v-2l3.5-3zM12 15v6',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    up: 'M5 15l7-7 7 7',
    down: 'M5 9l7 7 7-7',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    play: 'M7 4l13 8-13 8z',
    stop: 'M7 7h10v10H7z',
    prev: 'M19 5L9 12l10 7zM5 5v14',
    next: 'M5 5l10 7-10 7zM19 5v14',
    updown: 'M6 9l6-6 6 6M6 15l6 6 6-6',
    leftright: 'M9 6l-6 6 6 6M15 6l6 6-6 6',
    // Radio genres (news, religious and sports are below).
    pop: 'M12 3a3.5 3.5 0 0 0-3.5 3.5v5a3.5 3.5 0 0 0 7 0v-5A3.5 3.5 0 0 0 12 3zM5 11a7 7 0 0 0 14 0M12 18v3',
    rock: 'M13 2L5 14h6l-1 8 8-12h-6z',
    dance: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4',
    classical: 'M3 5h18v14H3zM9 13v6M15 13v6M7.5 5v8h3V5M13.5 5v8h3V5',
    jazz: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM6.5 12A5.5 5.5 0 0 1 12 6.5',
    // Channel categories, by iptv-org id.
    animation: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 12v.5M9.5 7.8v.5M14.5 7.8v.5',
    auto: 'M3 16v-4l2-1 2-5h10l2 5 2 1v4zM5 11h14M6 16v3M18 16v3M7 13.5h1M16 13.5h1',
    business: 'M3 8h18v12H3zM8 8V4h8v4M3 13h18',
    classic: 'M2 6h20v12H2zM8 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM16 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM8 14.5h8',
    comedy: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8.5 9v.5M15.5 9v.5M7.5 13.5h9c0 5-9 5-9 0z',
    cooking: 'M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2 12h3M19 12h3M9 4v3M15 4v3',
    culture: 'M5 4h14v7c0 5-3 9-7 9s-7-4-7-9zM8.5 9H10M14 9h1.5M9 14c2 1.6 4 1.6 6 0',
    documentary: 'M5 19C4 10 9 4 20 4c0 11-6 16-15 15zM5 19c3-5 6-8 10-10',
    education: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
    entertainment: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
    family: 'M8 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM2 20c0-8 12-8 12 0M17 8a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM17 16c3 0 5 1.5 5 4',
    general: 'M3 7h18v12H3zM8 3l4 4 4-4M8 22h8',
    interactive: 'M7 7h10a5 5 0 0 1 5 5v2a3.5 3.5 0 0 1-6.5 1.8L15 15H9l-.5.8A3.5 3.5 0 0 1 2 14v-2a5 5 0 0 1 5-5zM7 9.5v3M5.5 11h3M16 10v.5M18 12v.5',
    kids: 'M12 6a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM5.6 10.2A3 3 0 1 1 9 6.7M15 6.7a3 3 0 1 1 3.4 3.5M9.5 12v.5M14.5 12v.5M10 16c1.3 1 2.7 1 4 0',
    legislative: 'M3 9l9-6 9 6zM5 9v11M10 9v11M14 9v11M19 9v11M3 20h18',
    lifestyle: 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM9.5 10.5a3.5 3.5 0 1 1 5 0M13.5 9.5a3.5 3.5 0 1 1 0 5M14.5 13.5a3.5 3.5 0 1 1-5 0M10.5 14.5a3.5 3.5 0 1 1 0-5',
    movies: 'M4 10h16v10H4zM4 10l-.6-3.4 15.4-3 .6 3.4zM9 5.5l2 3M14 4.5l2 3',
    music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0zM20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0z',
    news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2h-1M7 9h7M7 12.5h7M7 16h4',
    outdoor: 'M12 4L2 20h20zM12 12l-4 8M12 12l4 8',
    public: 'M12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12 12v9M7.8 14.2a6 6 0 0 1 0-8.4M16.2 5.8a6 6 0 0 1 0 8.4M4.9 17a10 10 0 0 1 0-14M19.1 3a10 10 0 0 1 0 14',
    relax: 'M12 3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM12 8v6M5 15l7-5 7 5M4 20c5 0 8-2 8-6 0 4 3 6 8 6',
    religious: 'M9 11h6v10H9zM12 11V9M12 2c3 3.5 2.5 6 0 7-2.5-1-3-3.5 0-7zM5 21h14',
    science: 'M9 3h6M10 3v6L4.5 19a1.4 1.4 0 0 0 1.2 2h12.6a1.4 1.4 0 0 0 1.2-2L14 9V3M7.5 15h9',
    series: 'M3 5h18v14H3zM7 5v14M17 5v14M3 9.7h4M3 14.3h4M17 9.7h4M17 14.3h4',
    shop: 'M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4',
    sports: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 8.5l3.5 2.5-1.3 4H9.8l-1.3-4zM12 3v5.5M3.5 9.5l5 1.5M20.5 9.5l-5 1.5M6.5 19l3.3-4M17.5 19l-3.3-4',
    travel: 'M12 2c1.2 0 2 1.5 2 3v4l8 5v2l-8-2.5V18l2.5 2v1.5L12 20.5l-4.5 1V20l2.5-2v-4.5L2 16v-2l8-5V5c0-1.5.8-3 2-3z',
    weather: 'M7 20a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.3 3.3 0 0 1 17.5 20zM12.5 6.3a4 4 0 0 1 7 4M15.8 2v1M21.2 4.8l-.8.8M23 10h-1'
  };
  ICONS.oldies = ICONS.classic;
  function icon(name) {
    var svg = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    p.setAttribute('d', ICONS[name] || ICONS.general);
    svg.appendChild(p);
    return svg;
  }

  // An icon and its label, in place of what e held.
  function label(e, name, text) {
    e.textContent = '';
    e.appendChild(icon(name));
    e.appendChild(document.createTextNode(' ' + text));
    return e;
  }

  function favBadge(name) { var b = el('div', 'badge fav'); b.appendChild(icon(name)); return b; }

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
    return /imgur\.com/.test(ch.l) && !ch.r ? 'data/logos/' + String(ch.id).replace(/[^\w.-]/g, '_') + '.webp' : ch.l;
  }

  // Logo on a light plate (white logos get a thin dark outline); initials until the logo loads.
  // named: no logo shows the whole name as type (imgur refuses TV browsers, so this is common).
  function plate(ch, cls, named) {
    var p = el('div', 'plate' + (cls ? ' ' + cls : '') + (ch.r ? ' sq' : ''));   // sq: station logos are square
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

  // A station's logo, or a drawn radio when it has none (names are long) or one too small to look at (min: px).
  function stationPlate(ch, cls, min) {
    var p = plate(ch, cls), img = p.querySelector('.logo'), none = p.querySelector('.initials');
    none.textContent = '';
    none.appendChild(icon('radio'));
    if (img && min) img.addEventListener('load', function () {
      if (img.naturalWidth < min) { p.classList.remove('has-logo'); if (img.parentNode) p.removeChild(img); }
    });
    return p;
  }
  // Where TV has a picture, radio has this: the station's logo with rings around it, which ripple while it connects.
  function disc(ch, cls) {
    var d = el('div', 'disc ' + cls);
    d.appendChild(el('i', 'ring'));
    d.appendChild(el('i', 'ring r2'));
    d.appendChild(stationPlate(ch, 'lit', 96));
    return d;
  }

  // n bars that dance while it plays.
  function waves(n) {
    var w = el('div', 'waves');
    while (n--) w.appendChild(el('i'));
    return w;
  }

  // The country as its flag, beside a name. Its name in words when the flag can't be had.
  function flag(country) {
    var f = new Image();
    f.className = 'flag';
    f.onerror = function () { if (f.parentNode) f.parentNode.replaceChild(el('span', 'flag-name', country.name), f); };
    f.src = flagUrl(country.code);
    return f;
  }

  // A page's title. A country in it is its flag, after the words before it (lead) if there are any.
  // The whole title in words when the flag can't be had.
  function title(words, country, lead) {
    if (!country) return el('h1', null, words);
    var h = el('h1', 'with-flag'), f = new Image();
    if (lead) h.appendChild(el('span', null, lead));
    f.className = 'title-flag';
    f.alt = country.name;
    f.onerror = function () { h.className = ''; h.textContent = words; };
    f.src = flagUrl(country.code);
    h.appendChild(f);
    return h;
  }

  // "flag · country name" line, for lists that mix countries.
  // radio: marks a station among TV channels.
  function where(country, radio) {
    var w = el('div', 'where');
    var f = new Image();
    f.className = 'mini-flag';
    f.onerror = function () { if (f.parentNode) f.parentNode.removeChild(f); };
    f.src = flagUrl(country.code);
    w.appendChild(f);
    w.appendChild(el('span', null, country.name));
    if (radio) w.appendChild(icon('radio'));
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
    if (opts && opts.showCountry && opts.country) t.appendChild(where(opts.country, opts.mark && ch.r));
    if (store.isFav(ch.id)) t.appendChild(favBadge('favorites'));
    if (store.isFailed(ch.id)) {
      t.classList.add('failed');
      t.appendChild(el('div', 'badge off', 'May be off-air'));
    }
    return t;
  }

  // A country's flag; its code until the flag loads.
  function flagArt(country) {
    var art = el('div', 'art');
    var code = el('div', 'initials', country.code);
    art.appendChild(code);
    var img = new Image();
    img.className = 'flag-art';   // .flag is the one beside a name
    img.onload = function () { code.style.display = 'none'; };
    img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
    img.src = flagUrl(country.code);
    art.appendChild(img);
    return art;
  }
  function iconArt(name) { var art = el('div', 'art'); art.appendChild(icon(name)); return art; }

  // Home's Browse: a circle (flagArt or iconArt) with its name under it.
  function roundTile(name, art, cls) {
    var t = el('div', 'tile round' + (cls ? ' ' + cls : ''));
    t.appendChild(art);
    t.appendChild(el('div', 'name', name));
    return t;
  }

  function countryTile(country, store, radio) {
    var t = el('div', 'tile country');
    t.appendChild(flagArt(country));
    t.appendChild(el('div', 'name', country.name));
    t.appendChild(el('div', 'sub', App.Format.channels(country.count, radio)));
    if (store.isPinned('country', country.code)) t.appendChild(favBadge('pin'));
    return t;
  }

  function categoryTile(cat, store, radio) {
    var t = el('div', 'tile category');
    t.appendChild(label(el('div', 'name big'), cat.id, cat.name));
    t.appendChild(el('div', 'sub', App.Format.channels(cat.count, radio)));
    if (store.isPinned('category', cat.id)) t.appendChild(favBadge('pin'));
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
    var track = this.tracks[pos.r];
    var x = Math.max(0, Math.min(tile.offsetLeft - track.offsetLeft - 140, track.scrollWidth - track.clientWidth));
    track.style.transform = 'translateX(' + -x + 'px)';
    // Vertical: bring the focused row to the top, but not past the end: then stop at the first row
    // that keeps the last one in view, so no row is ever half cut at the top.
    var y = this.rowEls[pos.r].offsetTop, end = this.inner.offsetHeight - this.el.clientHeight;
    if (y > end) for (var i = 0; i <= pos.r; i++) if (this.rowEls[i].offsetTop >= end) { y = this.rowEls[i].offsetTop; break; }
    y = Math.max(0, y);
    this.inner.style.transform = 'translateY(' + -y + 'px)';
    this.onFocusChange(this.current());
  };

  // The focus is elsewhere on the screen; focus(pos) brings it back.
  Rows.prototype.blur = function () { if (this.pos) this.tracks[this.pos.r].children[this.pos.c].classList.remove('focused'); };

  Rows.prototype.unblur = function () { if (this.pos) this.tracks[this.pos.r].children[this.pos.c].classList.add('focused'); };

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
      if (i === this.index && !this.blurred) t.classList.add('focused');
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
    this.blurred = false;
    var rowH = this.rowH(), rowTop = Math.floor(i / this.o.cols) * rowH;
    if (rowTop < this.top) this.top = rowTop;
    else if (rowTop + rowH + PAD * 2 > this.top + this.o.height) this.top = rowTop + rowH + PAD * 2 - this.o.height;
    this.render();
    if (this.live[i]) this.live[i].classList.add('focused');
    if (this.o.onFocus) this.o.onFocus(i);
  };

  VirtualGrid.prototype.blur = function () {
    this.blurred = true;  // focus is elsewhere on the screen: redrawn tiles stay plain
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
  };

  // Re-render a tile in place (e.g. after favoriting) without moving focus.
  VirtualGrid.prototype.refreshTile = function (i) {
    if (!this.live[i]) return;
    this.inner.removeChild(this.live[i]);
    delete this.live[i];
    this.render();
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

  // hints: [[keyLabel or icon name, text, cls?]]
  function hints(list) {
    var bar = document.getElementById('hints');
    bar.innerHTML = '';
    list.forEach(function (h) {
      var item = el('span', 'hint');
      var key = item.appendChild(el('span', 'key ' + (h[2] || ''), ICONS[h[0]] ? null : h[0]));
      if (ICONS[h[0]]) key.appendChild(icon(h[0]));
      item.appendChild(document.createTextNode(h[1]));
      bar.appendChild(item);
    });
  }

  // A clock's text. "9:05 PM": the PM is small.
  function time(box, date, h12) {
    var parts = App.Format.clock(date, h12).split(' ');
    box.textContent = parts[0];
    if (parts[1]) box.appendChild(el('small', null, ' ' + parts[1]));
  }

  App.UI = {
    time: time, el: el, icon: icon, label: label, favBadge: favBadge, channelTile: channelTile, countryTile: countryTile, categoryTile: categoryTile,
    flagArt: flagArt, iconArt: iconArt, roundTile: roundTile,
    actionTile: actionTile, plate: plate, stationPlate: stationPlate, disc: disc, waves: waves, where: where, flag: flag, title: title, spinner: spinner, loadbar: loadbar, flagUrl: flagUrl, logoSrc: logoSrc, initials: initials, Rows: Rows, VirtualGrid: VirtualGrid, toast: toast, hints: hints
  };
})(window.App = window.App || {});
