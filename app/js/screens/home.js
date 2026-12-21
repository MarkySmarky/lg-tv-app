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
    this.rows = null;
    this.build();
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

    var recentRow = this.listRow('recent', 'Continue watching', 'recent');
    if (recentRow.items.length) rows.push(recentRow);
    if (store.favorites().length) rows.push(this.listRow('favorites', 'Favorites', 'favorites'));

    rows.push({
      key: 'categories', title: 'Categories', cls: 'categories',
      items: cat.data.categories.map(function (k, i) {
        return {
          make: function () { return UI.categoryTile(k, store, i); },
          ok: function () { ctx.openList('category', k.id); },
          fav: function () { ctx.togglePin('category', k.id); }
        };
      })
    });

    var countries = cat.countriesByPopularity(ctx.localCountry).slice(0, COUNTRIES_SHOWN).map(function (c) {
      return {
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

    store.pins().forEach(function (p) {  // pins go under Countries
      if (cat.listFor(p.type, p.id).length) {
        rows.push(self.listRow('pin:' + p.type + ':' + p.id, cat.titleFor(p.type, p.id), p.type, p.id));
      }
    });

    var prev = this.rows && this.rows.pos ? { key: this.rows.rows[this.rows.pos.r].key, c: this.rows.pos.c } : null;
    if (this.rows) this.el.removeChild(this.rows.el);
    this.rows = new UI.Rows(rows);
    this.el.appendChild(this.rows.el);
    this.tick();
    // Focus needs layout (offsets), so do it once attached.
    this.pendingFocus = prev || { key: rows[0].key, c: 0 };
  };

  // Every few seconds: the greeting, sky and clock.
  Home.prototype.tick = function () {
    var now = new Date();
    this.title.textContent = App.Format.greeting(now.getHours());
    this.el.className = 'screen home sky-' + App.Format.dayPart(now.getHours());
    this.date.textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) +
      ' · Channel list from ' + String(this.ctx.catalog.data.updated).slice(0, 10);
    this.clock.textContent = App.Format.clock(now, this.ctx.store.setting('h12'));
  };

  Home.prototype.onHide = function () { clearInterval(this.timer); this.timer = null; };
  Home.prototype.destroy = Home.prototype.onHide;

  Home.prototype.onShow = function () {
    var self = this;
    this.onHide();
    this.timer = setInterval(function () {
      self.tick();
    }, 10000);
    this.build();
    var p = this.pendingFocus;
    this.rows.restore(p.key, p.c);
    UI.hints([['OK', 'Open'], ['◀', 'Menu'], ['', 'Favorite / Pin', 'yellow'], ['Back', 'Exit']]);
  };

  Home.prototype.onAction = function (a) {
    if (a === 'ok') { var it = this.rows.current(); if (it) it.ok(); return true; }
    if (a === 'fav') { var cur = this.rows.current(); if (cur) { cur.fav(); this.onShow(); } return true; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') return this.rows.move(a) || a !== 'left';
    return false;
  };

  App.Screens = App.Screens || {};
  App.Screens.Home = Home;
})(window.App = window.App || {});
