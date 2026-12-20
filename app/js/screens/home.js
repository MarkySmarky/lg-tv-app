// Home: a greeting, then Continue watching, Favorites, one row per pin, Countries (ending in
// an "All" tile) and Categories. The side menu (Left) reaches Search and the full screens.
(function (App) {
  'use strict';
  var UI = App.UI;
  var ROW_PREVIEW = 30; // channels shown per pinned row before "See all"
  var COUNTRIES_SHOWN = 40;

  function Home(ctx) {
    this.ctx = ctx;
    this.section = 'home';
    this.el = UI.el('div', 'screen home');
    this.header = UI.el('div', 'header');
    this.title = UI.el('h1');
    this.header.appendChild(this.title);
    this.updated = UI.el('div', 'updated');
    this.header.appendChild(this.updated);
    this.el.appendChild(this.header);
    this.rows = null;
    this.build();
  }

  // showCountry: lists that mix countries (Continue watching, Favorites, a category pin).
  Home.prototype.channelItem = function (list, i, showCountry) {
    var ctx = this.ctx, ch = list[i];
    return {
      make: function () {
        return UI.channelTile(ch, ctx.store, { showCountry: showCountry, country: ctx.catalog.countryByCode[ch.c] });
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

    if (store.recent().length) rows.push(this.listRow('recent', 'Continue watching', 'recent'));
    if (store.favorites().length) rows.push(this.listRow('favorites', 'Favorites', 'favorites'));

    store.pins().forEach(function (p) {
      if (cat.listFor(p.type, p.id).length) {
        rows.push(self.listRow('pin:' + p.type + ':' + p.id, cat.titleFor(p.type, p.id), p.type, p.id));
      }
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

    var prev = this.rows && this.rows.pos ? { key: this.rows.rows[this.rows.pos.r].key, c: this.rows.pos.c } : null;
    if (this.rows) this.el.removeChild(this.rows.el);
    this.rows = new UI.Rows(rows);
    this.el.appendChild(this.rows.el);
    this.title.textContent = App.Format.greeting(new Date().getHours());
    this.updated.textContent = 'Channel list updated ' + String(cat.data.updated).slice(0, 10);
    // Focus needs layout (offsets), so do it once attached.
    this.pendingFocus = prev || { key: rows[0].key, c: 0 };
  };

  Home.prototype.onShow = function () {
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
