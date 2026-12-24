// Countries: your country and pinned ones first, then every country A–Z.
// CH+/CH- jump a letter at a time. Categories: the same cards, for one country or all.
(function (App) {
  'use strict';
  var UI = App.UI, Nav = App.Nav;
  var COLS = 4, GAP = 24;
  function rowsHeight(rows, tileH) { return rows * (tileH + GAP) + 44; } // whole rows + the grid's own padding
  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  // onPick(country): Settings choosing the person's country; OK picks instead of opening the list.
  // category: a category list choosing a country; only countries with channels in it.
  function Countries(ctx, onPick, category) {
    this.ctx = ctx;
    this.onPick = onPick;
    this.category = category;
    this.section = ctx.stations ? 'radio' : category ? null : onPick ? 'settings' : 'countries';
    this.el = UI.el('div', 'screen countries-screen');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, category ? ctx.catalog.titleFor('category', category) + ' by country'
      : onPick ? 'Choose your country' : ctx.stations ? 'Radio by country' : 'Countries'));
    var self = this, sections = ctx.catalog.countrySections(ctx.localCountry, category);
    var total = (category ? ctx.catalog.listFor('category', category) : ctx.catalog.data.channels).length;
    if (ctx.stations) total = sections.az.reduce(function (n, c) { return n + c.count; }, 0);
    header.appendChild(UI.el('div', 'count', sections.az.length + ' countries · ' + App.Format.channels(total, ctx.stations)));
    this.el.appendChild(header);
    this.mineWrap = UI.el('div', 'mine');
    this.el.appendChild(this.mineWrap);
    this.azTitle = this.el.appendChild(UI.el('h2', 'az-title', 'A–Z'));
    this.az = sections.az;
    this.names = this.az.map(function (c) { return c.name; });
    this.grid = new UI.VirtualGrid({
      items: this.az, cols: COLS, tileH: 108, rowGap: GAP, colGap: GAP, height: rowsHeight(6, 108),
      make: function (c) { return UI.countryTile(c, ctx.store, ctx.stations); },
      ok: function (c) { self.open(c); },
      onFocus: function (i) { self.markLetter(i); }
    });
    this.grid.el.classList.add('cgrid');
    this.el.appendChild(this.grid.el);
    this.strip = UI.el('div', 'az');
    this.letterEls = {};
    LETTERS.forEach(function (l) { self.letterEls[l] = self.strip.appendChild(UI.el('div', null, l)); });
    this.el.appendChild(this.strip);
    this.inMine = false;
    this.mi = 0;
    this.buildMine(sections.mine);
    if (this.mine.length && this.mine[0].code === ctx.localCountry) this.focusMine(0);
    else this.focusGrid(0);
  }

  Countries.prototype.buildMine = function (mine) {
    var self = this, ctx = this.ctx;
    this.mine = mine;
    this.mineWrap.innerHTML = '';
    this.mineWrap.style.display = this.azTitle.style.display = mine.length ? '' : 'none';
    this.grid.o.height = rowsHeight(mine.length ? 4 : 6, 108);
    this.grid.el.style.height = this.grid.o.height + 'px';
    if (!this.inMine) this.grid.setIndex(this.grid.index);   // still in view in the new height
    this.mineWrap.appendChild(UI.el('h2', null, 'Yours & pinned'));
    var track = this.track = UI.el('div', 'track');
    this.mineEls = mine.map(function (c, i) {
      var t = UI.countryTile(c, ctx.store, ctx.stations);
      t.addEventListener('mouseenter', function () { self.focusMine(i); });
      t.addEventListener('click', function () { self.open(c); });
      return track.appendChild(t);
    });
    this.mineWrap.appendChild(track);
    if (this.inMine) {
      if (mine.length) this.focusMine(Math.min(this.mi, mine.length - 1)); else this.focusGrid(0);
    }
  };

  Countries.prototype.focusMine = function (i) {
    if (!this.mine.length) return;
    this.inMine = true;
    this.grid.blur();
    if (this.mineEls[this.mi]) this.mineEls[this.mi].classList.remove('focused');
    this.mi = Math.max(0, i);
    this.mineEls[this.mi].classList.add('focused');
    this.track.style.transform = 'translateX(' + -Math.max(0, this.mi - COLS + 1) * 100 / COLS + '%)';
    this.markLetter(-1);
  };

  Countries.prototype.focusGrid = function (i) {
    this.inMine = false;
    if (this.mineEls[this.mi]) this.mineEls[this.mi].classList.remove('focused');
    this.grid.setIndex(i);
  };

  Countries.prototype.markLetter = function (i) {
    var on = i >= 0 ? Nav.letterOf(this.names[i]) : '';
    for (var l in this.letterEls) this.letterEls[l].className = l === on ? 'on' : '';
  };

  Countries.prototype.open = function (c) {
    if (this.onPick) this.onPick(c); else this.ctx.openList('country', c.code);
  };

  Countries.prototype.current = function () { return this.inMine ? this.mine[this.mi] : this.grid.current(); };

  Countries.prototype.onShow = function () {
    if (this.inMine) this.focusMine(this.mi); else this.grid.refocus();
    UI.hints(this.onPick ? [['OK', 'Choose'], ['CH+/CH−', 'Jump letter'], ['Back', this.category ? 'Back' : 'Settings']]
      : [['OK', 'Open'], ['CH+/CH−', 'Jump letter']].concat(this.ctx.stations ? [] : [['', 'Pin to Home', 'yellow']], [['left', 'Menu']]));
  };

  Countries.prototype.togglePin = function () {
    var c = this.current();
    if (!c || this.ctx.stations) return;
    this.ctx.togglePin('country', c.code);
    var i = this.az.indexOf(c);
    if (i >= 0) this.grid.refreshTile(i);
    this.buildMine(this.ctx.catalog.countrySections(this.ctx.localCountry).mine);
  };

  Countries.prototype.onAction = function (a) {
    if (a === 'fav') { if (!this.onPick) this.togglePin(); return true; }
    if (a === 'ok') { var c = this.current(); if (c) this.open(c); return true; }
    if (this.inMine) {
      if (a === 'left') { if (this.mi === 0) return false; this.focusMine(this.mi - 1); return true; }
      if (a === 'right') { if (this.mi < this.mine.length - 1) this.focusMine(this.mi + 1); return true; }
      if (a === 'down' || a === 'chup' || a === 'chdown') { this.focusGrid(Math.max(0, this.grid.index)); return true; }
      return a === 'up';
    }
    if (a === 'chup' || a === 'chdown') {
      this.grid.setIndex(Nav.letterJump(this.names, this.grid.index, a === 'chup' ? 'next' : 'prev'));
      return true;
    }
    if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
      if (this.grid.move(a)) return true;
      if (a === 'up' && this.mine.length) { this.focusMine(Math.min(this.mi, this.mine.length - 1)); return true; }
      return a !== 'left';
    }
    return false;
  };

  // ----- Categories -----
  // A country picker above the grid (◀ ▶ or OK to change): your country, pinned ones, then A–Z,
  // or every country. Only countries with categorized channels. Starts on
  // the given country (a country list's Categories button), else the TV's country if listed.
  function Categories(ctx, country) {
    var self = this, cat = ctx.catalog;
    this.ctx = ctx;
    this.section = ctx.stations ? 'radio' : 'categories';
    this.el = UI.el('div', 'screen categories-screen');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, ctx.stations ? 'Genres · ' + cat.titleFor('country', country) : 'Categories'));
    this.count = UI.el('div', 'count');
    header.appendChild(this.count);
    this.picker = UI.el('div', 'button picker');
    this.picker.addEventListener('mouseenter', function () { self.focusPicker(); });
    this.picker.addEventListener('click', function () { self.step(1); });
    if (!ctx.stations) header.appendChild(this.picker);   // radio has one country at a time
    this.el.appendChild(header);
    var sections = cat.countrySections(ctx.localCountry), seen = {};
    this.options = ctx.stations ? [country] : [null];
    if (!ctx.stations) sections.mine.concat(sections.az).forEach(function (c) {
      // Countries whose channels have no categories would only show an empty grid: leave them out.
      if (!seen[c.code] && (cat.byCountry[c.code] || []).some(function (ch) { return ch.k.some(function (k) { return cat.categoryById[k]; }); })) { seen[c.code] = true; self.options.push(c.code); }
    });
    this.oi = Math.max(0, this.options.indexOf(country || ctx.localCountry));
    this.inPicker = false;
    this.build();
  }

  Categories.prototype.build = function () {
    var ctx = this.ctx, store = ctx.store, country = this.options[this.oi], self = this;
    UI.label(this.picker, 'countries', (country ? ctx.catalog.titleFor('country', country) : 'All countries') + '  ');
    this.picker.appendChild(UI.icon('left'));
    this.picker.appendChild(UI.icon('right'));
    this.items = ctx.catalog.categoriesIn(country);
    this.count.textContent = this.items.length + (ctx.stations ? ' genres' : ' categories');
    if (this.grid) this.el.removeChild(this.grid.el);
    this.grid = new UI.VirtualGrid({
      items: this.items, cols: COLS, tileH: 132, rowGap: GAP, colGap: GAP, height: rowsHeight(5, 132),
      emptyText: 'No categories for this country.',
      make: function (k) { return UI.categoryTile(k, store, ctx.stations); },
      ok: function (k) { self.open(k); },
      onFocus: function () { if (self.inPicker) { self.inPicker = false; self.picker.classList.remove('focused'); } }
    });
    this.el.appendChild(this.grid.el);
    if (this.inPicker || !this.items.length) this.focusPicker(); else this.grid.setIndex(0);
  };

  Categories.prototype.open = function (k) { if (k) this.ctx.openList('category', k.id, this.options[this.oi]); };

  Categories.prototype.step = function (d) {
    this.oi = (this.oi + d + this.options.length) % this.options.length;
    this.build();
  };

  Categories.prototype.focusPicker = function () {
    this.inPicker = true;
    this.grid.blur();
    this.picker.classList.add('focused');
  };

  Categories.prototype.focusGrid = function () {
    if (!this.items.length) return;
    this.inPicker = false;
    this.picker.classList.remove('focused');
    this.grid.refocus();
  };

  Categories.prototype.onShow = function () {
    if (this.inPicker) this.focusPicker(); else this.grid.refocus();
    UI.hints([['OK', 'Open']].concat(this.ctx.stations ? [['Back', 'Back']] : [['up', 'Country'], ['', 'Pin to Home', 'yellow']], [['left', 'Menu']]));
  };

  Categories.prototype.onAction = function (a) {
    if (this.inPicker) {
      if (a === 'ok' || a === 'right') { this.step(1); return true; }
      if (a === 'left') { this.step(-1); return true; }
      if (a === 'down') { this.focusGrid(); return true; }
      return a === 'up';
    }
    var k = this.grid.current();
    if (a === 'ok') { this.open(k); return true; }
    if (a === 'fav') { if (k) { this.ctx.togglePin('category', k.id); this.grid.refreshTile(this.grid.index); } return true; }
    if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
      if (this.grid.move(a)) return true;
      if (a === 'up') { if (!this.ctx.stations) this.focusPicker(); return true; }
      return a !== 'left';
    }
    return false;
  };

  App.Screens = App.Screens || {};
  App.Screens.Countries = Countries;
  App.Screens.Categories = Categories;
})(window.App = window.App || {});
