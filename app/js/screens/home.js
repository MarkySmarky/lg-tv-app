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
    // The hero: greeting, date and clock; under it (Rows) a card for the last channel and favorites.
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

    var heroList = this.heroList();
    if (heroList.length) {
      this.heroAt = 0;
      rows.push({ key: 'hero', cls: 'hero', items: [{
        make: function () { self.card = UI.el('div', 'hero-card'); self.drawCard(); return self.card; },
        ok: function () { ctx.play(heroList, self.heroAt); },
        fav: function () { ctx.toggleFav(heroList[self.heroAt]); }
      }] });
    }
    this.heroItems = heroList;

    var recentRow = this.listRow('recent', 'Continue watching', 'recent');
    if (heroList.length) recentRow.items.shift();  // the hero already shows the last channel
    if (recentRow.items.length) rows.push(recentRow);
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
    this.tick();
    // Focus needs layout (offsets), so do it once attached.
    this.pendingFocus = prev || { key: rows[0].key, c: 0 };
  };

  var HERO_MAX = 6, HERO_MS = 8000;

  // The last channel watched, then favorites.
  Home.prototype.heroList = function () {
    var cat = this.ctx.catalog, seen = {}, out = [];
    cat.listFor('recent').slice(0, 1).concat(cat.listFor('favorites')).forEach(function (ch) {
      if (!seen[ch.id] && out.length < HERO_MAX) { seen[ch.id] = 1; out.push(ch); }
    });
    return out;
  };

  Home.prototype.drawCard = function () {
    var ch = this.heroItems[this.heroAt], card = this.card, ctx = this.ctx;
    var focused = card.classList.contains('focused');
    card.textContent = '';
    card.className = 'hero-card' + (focused ? ' focused' : '');
    card.appendChild(UI.plate(ch, 'hero-logo'));
    var text = UI.el('div', 'hero-text');
    text.appendChild(UI.el('div', 'hero-kicker', this.heroAt === 0 && ctx.store.recent()[0] === ch.id ? '▶ Continue watching' : '★ Favorite'));
    text.appendChild(UI.el('div', 'hero-name', ch.n));
    var country = ctx.catalog.countryByCode[ch.c];
    if (country) text.appendChild(UI.where(country));
    var guide = UI.el('div', 'hero-guide');
    var watch = UI.el('div', 'hero-watch', '▶  Press OK to watch');
    guide.appendChild(watch);
    text.appendChild(guide);
    card.appendChild(text);
    if (this.heroItems.length > 1) {
      var dots = UI.el('div', 'hero-dots');
      for (var i = 0; i < this.heroItems.length; i++) dots.appendChild(UI.el('i', i === this.heroAt ? 'on' : null));
      card.appendChild(dots);
    }
    App.Epg.lookup(ch.id, function (r) {
      if (!r || !guide.parentNode) return;
      guide.removeChild(watch);
      guide.appendChild(UI.el('div', 'hero-now', 'NOW  ' + r.now.title));
      var bar = UI.el('div', 'hero-prog');
      var fill = UI.el('i');
      fill.style.transform = 'scaleX(' + r.progress + ')';
      bar.appendChild(fill);
      guide.appendChild(bar);
      if (r.next) guide.appendChild(UI.el('div', 'hero-next', 'NEXT ' + App.Epg.clock(r.next.since) + '  ' + r.next.title));
    });
  };

  // Every few seconds: the clock, and the next channel in the hero.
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
      if (self.card && self.heroItems.length > 1) { self.heroAt = (self.heroAt + 1) % self.heroItems.length; self.drawCard(); }
    }, HERO_MS);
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
