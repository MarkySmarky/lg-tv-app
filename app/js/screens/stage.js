// The Screen: Home for a theme with `stage` (theme.js). The focused channel plays, silent, inside the icon's
// frame; its name beside it, the channels in one row, and links to the rest. The live picture is GuidePanel's (list.js).
(function (App) {
  'use strict';
  var UI = App.UI, Panel = App.Screens.GuidePanel;
  var CHANNELS = 20;
  // The frame on screen, px. The picture sits EDGE inside it; the frame's round corners cover the picture's square ones.
  var RING = { left: 730, top: 56, width: 1100, height: 633 }, EDGE = 16, ROUND = 52;
  var LINKS = [['favorites', 'Favorites'], ['countries', 'Countries'], ['categories', 'Categories'], ['radio', 'Radio'], ['search', 'Search'], ['settings', 'Settings']];

  function Stage(ctx) {
    var self = this;
    this.ctx = ctx;
    this.section = 'home';
    this.stage = true;
    this.silent = true;
    this.spot = { left: RING.left + EDGE, top: RING.top + EDGE, width: RING.width - 2 * EDGE, height: RING.height - 2 * EDGE };
    this.items = [];
    this.grid = { index: 0, setIndex: function (i) { self.rows.focus({ r: 0, c: i }); } };  // what GuidePanel asks of its list
    this.el = UI.el('div', 'screen home stage');
    var logo = this.el.appendChild(UI.el('img', 'stage-logo'));
    logo.src = 'largeIcon.png';
    this.info = this.el.appendChild(UI.el('div', 'stage-info'));
    this.box = this.el.appendChild(UI.el('div', 'stage-box'));
    this.box.style.left = this.spot.left + 'px';
    this.box.style.top = this.spot.top + 'px';
    this.box.style.width = this.spot.width + 'px';
    this.box.style.height = this.spot.height + 'px';
    this.pstate = this.box.appendChild(UI.el('div', 'pstate'));
    this.el.appendChild(ring());
  }
  Stage.prototype = Object.create(Panel.prototype);

  function svg(tag, attrs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  // The icon's line, cream to coral, round a hole.
  function ring() {
    var w = RING.width, h = RING.height;
    var s = svg('svg', { 'class': 'stage-ring', width: w, height: h, viewBox: '0 0 ' + w + ' ' + h });
    var g = svg('linearGradient', { id: 'ring', x1: 0, y1: 0, x2: 1, y2: 1 });
    g.appendChild(svg('stop', { offset: 0, 'class': 'ring-from' }));
    g.appendChild(svg('stop', { offset: 1, 'class': 'ring-to' }));
    s.appendChild(g);
    s.appendChild(svg('rect', { x: EDGE / 2, y: EDGE / 2, width: w - EDGE, height: h - EDGE, rx: ROUND - EDGE / 2, fill: 'none', stroke: 'url(#ring)', 'stroke-width': EDGE }));
    s.style.left = RING.left + 'px';
    s.style.top = RING.top + 'px';
    return s;
  }

  // Recent and Favorites (the person's order, minus what they hid), then their country. Each channel once.
  Stage.prototype.channels = function () {
    var cat = this.ctx.catalog, store = this.ctx.store, seen = {}, list = [];
    App.Nav.arrangeRows(['recent', 'favorites'], store.homeOrder()).forEach(function (k) {
      if (!store.isHidden(k)) list = list.concat(cat.listFor(k));
    });
    return list.concat(cat.listFor('country', this.ctx.localCountry))
      .filter(function (ch) { return !seen[ch.id] && (seen[ch.id] = true); }).slice(0, CHANNELS);
  };

  Stage.prototype.build = function () {
    var self = this, ctx = this.ctx, was = this.rows && this.rows.pos, old = this.current();
    this.items = this.channels();
    var links = LINKS.map(function (l) {
      return { make: function () { return UI.el('div', 'tile', l[1]); }, ok: function () { self.stopPreview(); ctx.goSection(l[0]); } };
    });
    if (!ctx.store.isHidden('browse')) ctx.store.pins().forEach(function (p) {
      if (!(p.type === 'country' ? ctx.catalog.countryByCode : ctx.catalog.categoryById)[p.id]) return;
      links.push({ make: function () { return UI.el('div', 'tile', ctx.catalog.titleFor(p.type, p.id)); }, ok: function () { self.stopPreview(); ctx.openList(p.type, p.id); } });
    });
    if (this.rows) this.el.removeChild(this.rows.el);
    this.rows = new UI.Rows([
      { cls: 'stage-channels', items: this.items.map(function (ch, i) {
        return { ch: ch, make: function () { return self.tile(ch); }, ok: function () { self.play(i); } };
      }) },
      { cls: 'stage-links', items: links }
    ], function (item) { self.onFocus(item); });
    this.el.appendChild(this.rows.el);
    var at = old ? this.items.indexOf(old) : 0;
    this.grid.index = this.rows.mem[0] = Math.max(0, at);
    this.pending = was && was.r === 1 ? was : this.items.length ? { r: 0, c: this.grid.index } : { r: 1, c: 0 };
  };

  Stage.prototype.tile = function (ch) {
    var t = UI.el('div', 'tile');
    t.appendChild(UI.plate(ch, 'art', true));
    if (this.ctx.store.isFav(ch.id)) t.appendChild(UI.favBadge('favorites'));
    if (this.ctx.store.isFailed(ch.id)) t.appendChild(UI.el('div', 'badge off', 'May be off-air'));
    return t;
  };

  Stage.prototype.play = function (i) {
    var self = this;
    clearTimeout(this.timer);
    this.ctx.play(this.items, i, function (end) { self.resumed = end; }, 'Home');
  };

  Stage.prototype.onFocus = function (item) {
    this.ctx.bar.drop();
    if (item.ch && this.items.indexOf(item.ch) !== this.grid.index) {
      this.grid.index = this.items.indexOf(item.ch);
      this.focusChanged();
    }
    this.hints();
  };

  Stage.prototype.hints = function () {
    var ch = this.rows.current().ch;
    if (this.hintsFor === (ch || 1)) return;   // drawn again only when it changes
    this.hintsFor = ch || 1;
    UI.hints(ch ? [['OK', 'Full screen'], ['down', 'More']].concat(this.ctx.bar.shown() ? [['up', 'Radio']] : [], [['', this.ctx.store.isFav(ch.id) ? 'Remove favorite' : 'Favorite', 'yellow'], ['Back', 'Exit']])
      : [['OK', 'Open'], ['up', 'Channels'], ['Back', 'Exit']]);
  };

  // The radio's player takes the foot of the left column. Once the radio stops, the picture comes back.
  Stage.prototype.onRadio = function () {
    var bar = this.ctx.bar;
    this.el.classList.toggle('with-radio', bar.shown());
    if (this.rows && !this.held() && this.wasOn && !bar.on) this.focusChanged();
    this.wasOn = bar.on;
  };

  // GuidePanel's: the name, the country, what is on now and what comes next.
  Stage.prototype.showInfo = function (ch) {
    Panel.prototype.showInfo.call(this, ch);
    this.info.classList.toggle('long', ch.n.length > 14);
  };

  // The card's badges: new contents, the same tile (it holds the focus and the pointer's listeners).
  Stage.prototype.refreshRow = function (i) {
    var tile = this.rows.tracks[0].children[i], fresh = this.tile(this.items[i]);
    tile.textContent = '';
    while (fresh.firstChild) tile.appendChild(fresh.firstChild);
  };

  Stage.prototype.onShow = function () {
    var self = this, d = this.ctx.store.d, cat = this.ctx.catalog, back = this.resumed;
    var sig = JSON.stringify([d.favorites, d.recent, d.pins, d.failed, d.home, d.settings, this.ctx.localCountry]);
    this.hintsFor = null;
    clearInterval(this.minute);
    this.minute = setInterval(function () { var ch = self.current(); if (ch) self.showInfo(ch); }, 60000);  // what is on moves along
    if (back !== undefined) {        // from full screen: the row keeps its order, and the stream goes on
      this.resumed = undefined;
      this.resumeAt(back);
      this.hints();
      return;
    }
    if (sig !== this.builtSig || cat !== this.builtFrom) {
      this.build();
      this.builtSig = sig;
      this.builtFrom = cat;
      this.rows.focus(this.pending);
    }
    this.previewing = null;
    this.focusChanged();
    this.hints();
  };

  Stage.prototype.onHide = function () { clearTimeout(this.timer); clearTimeout(this.warmTimer); clearInterval(this.minute); };
  Stage.prototype.destroy = function () { this.onHide(); this.stopPreview(); };
  Stage.prototype.onVisibility = function (hidden) { if (hidden) this.stopPreview(); else this.focusChanged(); };

  Stage.prototype.onAction = function (a) {
    var item = this.rows.current();
    if (a === 'ok') { item.ok(); return true; }
    if (a === 'fav' && item.ch) {
      this.ctx.toggleFav(item.ch);
      this.refreshRow(this.grid.index);
      this.hintsFor = null;
      this.hints();
      return true;
    }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') { return this.rows.move(a) || a !== 'up'; }  // no side menu here: the links are it. Up from the channels: the radio
    return false;
  };

  App.Screens.Stage = Stage;
})(window.App = window.App || {});
