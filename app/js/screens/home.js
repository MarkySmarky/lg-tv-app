// Home: a greeting, then Continue watching, Favorites, Categories, Countries (ending in
// an "All" tile) and one row per pin. The side menu (Left) reaches Search and the full screens.
(function (App) {
  'use strict';
  var UI = App.UI;
  var ROW_PREVIEW = 30; // channels shown per pinned row before "See all"
  var COUNTRIES_SHOWN = 40;

  function Home(ctx) {
    this.ctx = ctx;
    this.section = 'home';
    this.el = UI.el('div', 'screen home');
    // The header: greeting, date and clock.
    this.header = UI.el('div', 'header hero-top');
    var hi = UI.el('div', 'hero-hi');
    this.title = UI.el('h1');
    hi.appendChild(this.title);
    this.date = UI.el('div', 'hero-date');
    hi.appendChild(this.date);
    this.header.appendChild(hi);
    this.clock = UI.el('div', 'hero-clock');
    this.header.appendChild(this.clock);
    this.el.appendChild(this.header);
    this.timer = null;
    this.rows = null;      // built by onShow
  }

  // showCountry: lists that mix countries (Continue watching, Favorites, a category pin).
  Home.prototype.channelItem = function (list, i, showCountry) {
    var ctx = this.ctx, ch = list[i];
    return {
      make: function () {
        return UI.channelTile(ch, ctx.store, { showCountry: showCountry, country: ctx.catalog.countryByCode[ch.c], card: true });
      },
      ok: function () { ctx.play(list, i); },
      fav: function () { ctx.toggleFav(ch); }
    };
  };

  Home.prototype.listRow = function (key, title, type, id) {
    var ctx = this.ctx, self = this;
    var list = ctx.catalog.listFor(type, id);
    var showCountry = type !== 'country';
    var items = list.slice(0, ROW_PREVIEW).map(function (ch, i) { return self.channelItem(list, i, showCountry); });
    if (type === 'country' || type === 'category') {
      items.push({
        make: function () { return UI.actionTile('See all', App.Format.channels(list.length), 'more'); },
        ok: function () { ctx.openList(type, id); },
        fav: function () { ctx.togglePin(type, id); }
      });
    }
    return { key: key, title: title, cls: 'channels', items: items };
  };

  Home.prototype.build = function () {
    var ctx = this.ctx, cat = ctx.catalog, store = ctx.store, self = this;
    var rows = [];

    rows.push(this.listRow('recent', 'Continue watching', 'recent'));
    rows.push(this.listRow('favorites', 'Favorites', 'favorites'));

    rows.push({
      key: 'categories', title: 'Categories', cls: 'categories',
      items: cat.data.categories.map(function (k) {
        return {
          make: function () { return UI.categoryTile(k, store); },
          ok: function () { ctx.openList('category', k.id); },
          fav: function () { ctx.togglePin('category', k.id); }
        };
      })
    });

    var countries = cat.homeCountries(ctx.localCountry, COUNTRIES_SHOWN).map(function (c) {
      return {
        code: c.code,
        make: function () { return UI.countryTile(c, store); },
        ok: function () { ctx.openList('country', c.code); },
        fav: function () { ctx.togglePin('country', c.code); }
      };
    });
    countries.push({
      make: function () { return UI.actionTile('All ' + cat.data.countries.length, 'countries', 'all'); },
      ok: function () { ctx.openCountries(); },
      fav: function () {}
    });
    rows.push({ key: 'countries', title: 'Countries', cls: 'countries', items: countries });

    store.pins().forEach(function (p) {  // pins go under Countries unless moved
      var row = self.listRow('pin:' + p.type + ':' + p.id, cat.titleFor(p.type, p.id), p.type, p.id);
      row.pin = p;
      rows.push(row);
    });

    // The person's layout: their order (empty rows included, so they keep their place), minus hidden.
    var byKey = {};
    rows.forEach(function (row) { byKey[row.key] = row; });
    this.allKeys = App.Nav.arrangeRows(Object.keys(byKey), store.homeOrder());
    rows = this.allKeys.map(function (k) { return byKey[k]; })
      .filter(function (row) { return row.items.length && !store.isHidden(row.key); });
    if (!rows.length) {  // every row hidden: one tile brings them back (no hunting through Settings)
      rows.push({ key: 'empty', title: 'Home is empty', fixed: true, items: [{
        make: function () { return UI.actionTile('Show all rows', 'Bring back every Home row', 'all'); },
        ok: function () { store.resetHome(); self.onShow(); },
        fav: function () {}
      }] });
    }

    var prev = this.rows && this.rows.pos ? { key: this.rows.rows[this.rows.pos.r].key, c: this.rows.pos.c } : null;
    // Pinning moves a country's tile: the focus goes with it, so a second Yellow undoes the pin.
    var code = prev && prev.key === 'countries' && this.rows.current().code;
    if (code) countries.forEach(function (it, i) { if (it.code === code) prev.c = i; });
    if (this.rows) this.el.removeChild(this.rows.el);
    this.rows = new UI.Rows(rows);
    this.el.appendChild(this.rows.el);
    this.tick();
    // Focus needs layout (offsets), so do it once attached.
    this.pendingFocus = prev || { key: rows.length ? rows[0].key : null, c: 0 };
  };

  // Everything the rows are made from, besides the channel list itself.
  Home.prototype.signature = function () {
    var d = this.ctx.store.d;
    return JSON.stringify([d.favorites, d.pins, d.recent, d.failed, d.home, d.settings.countriesAZ, d.settings.countriesMixed, this.ctx.localCountry]);
  };

  // Every few seconds: the greeting, sky and clock.
  Home.prototype.tick = function () {
    var now = new Date();
    this.title.textContent = App.Format.greeting(now.getHours());
    this.el.className = 'screen home sky-' + App.Format.dayPart(now);
    this.date.textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) +
      ' · Channel list from ' + String(this.ctx.catalog.data.updated).slice(0, 10);
    this.clock.textContent = App.Format.clock(now, this.ctx.store.setting('h12'));
  };

  Home.prototype.onHide = function () { clearInterval(this.timer); this.timer = null; this.editing = false; };
  Home.prototype.destroy = Home.prototype.onHide;

  Home.prototype.onShow = function () {
    var self = this;
    clearInterval(this.timer);
    this.timer = setInterval(function () {
      self.tick();
    }, 10000);
    // Making every tile again costs the TV a freeze: only when something Home shows has changed.
    var sig = this.signature(), cat = this.ctx.catalog;
    if (sig !== this.builtSig || cat !== this.builtFrom) {
      this.build();
      this.builtSig = sig;
      this.builtFrom = cat;
      var p = this.pendingFocus;
      this.rows.restore(p.key, p.c);
    } else this.tick();
    this.showEditing();
  };

  Home.prototype.showEditing = function () {
    var on = this.editing && this.rows.pos ? this.rows.pos.r : -1;
    this.rows.rowEls.forEach(function (el, r) { el.classList.toggle('editing', r === on); });  // the pointer may have left the edited row
    UI.hints(this.editing ? [['▲▼', 'Move'], ['', 'Hide', 'yellow'], ['OK', 'Done']]
      : [['OK', 'Open'], ['◀', 'Menu'], ['', 'Favorite / Pin', 'yellow'], ['', 'Edit rows', 'blue'], ['Back', 'Exit']]);
  };

  // Edit mode (Blue): Up/Down move the focused row, Yellow hides it, OK/Back/Blue finish.
  Home.prototype.onEdit = function (a) {
    var row = this.rows.rows[this.rows.pos.r], store = this.ctx.store;
    if (a === 'up' || a === 'down') {
      var shown = this.rows.rows.map(function (x) { return x.key; });
      store.setHomeOrder(App.Nav.moveKey(this.allKeys, row.key, a, shown));
    } else if (a === 'fav') {
      if (row.pin) this.ctx.togglePin(row.pin.type, row.pin.id);
      else { store.hideRow(row.key); UI.toast('Hidden. Settings → Reset home rows brings it back'); }
      this.editing = false;
    } else if (a === 'ok' || a === 'back' || a === 'blue') {
      this.editing = false;
    }
    this.onShow();
    return true;  // every other key does nothing while editing
  };

  Home.prototype.onAction = function (a) {
    if (this.editing) return this.onEdit(a);
    if (a === 'blue') { if (this.rows.pos && !this.rows.rows[this.rows.pos.r].fixed) { this.editing = true; this.showEditing(); } return true; }
    if (a === 'ok') { var it = this.rows.current(); if (it) it.ok(); return true; }
    if (a === 'fav') { var cur = this.rows.current(); if (cur) { cur.fav(); this.onShow(); } return true; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') return this.rows.move(a) || a !== 'left';
    return false;
  };

  App.Screens = App.Screens || {};
  App.Screens.Home = Home;
})(window.App = window.App || {});
