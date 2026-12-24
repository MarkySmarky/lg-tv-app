// Radio: its page (your stations, your country's, countries), a country's list, and what plays now.
// Countries and search are the TV ones, and stations are on a dial (dial.js): ctx.radio (radio-source.js) gives a country's
// stations as a catalog, and stationsCtx() is the app's ctx with that catalog in place of the TV one.
(function (App) {
  'use strict';
  var UI = App.UI, S = App.Screens;
  var SHOWN = 8;            // a country's stations on the page, before "See all"
  var WARM_DELAY = 400;     // ms the focus rests on a station before its stream is checked
  var COUNTRIES_SHOWN = 6;

  // Favorites, then what was played lately: what CH+ and CH- go through from Home and from "Your stations".
  function yourStations(ctx) {
    var out = ctx.catalog.listFor('favorites').filter(function (ch) { return ch.r; });
    ctx.store.recentRadio().forEach(function (ch) {
      if (!out.some(function (x) { return x.id === ch.id; })) out.push(ch);
    });
    return out;
  }

  function stationsCtx(ctx, catalog) {
    var r = Object.create(ctx);
    r.stations = true;       // says "stations", and pins nothing
    r.catalog = catalog;
    r.openList = function (type, id) {
      var genre = type === 'category';
      ctx.show(new S.Dial(r, { country: genre ? catalog.data.countries[0].code : id, genre: genre ? id : '' }));
    };
    r.togglePin = function () {};
    return r;
  }

  // ----- the page -----
  function Radio(ctx) {
    this.ctx = ctx;
    this.section = 'radio';
    this.bigClock = true;
    this.el = UI.el('div', 'screen home');
    var header = UI.el('div', 'header'), hi = UI.el('div', 'hero-hi');
    hi.appendChild(UI.el('h1', null, 'Radio'));
    this.note = hi.appendChild(UI.el('div', 'hero-date'));
    header.appendChild(hi);
    this.el.appendChild(header);
    this.rows = null;
    this.cat = null;        // the country's stations, once they are here
    this.code = ctx.localCountry;
    this.failed = false;
    this.lately = [];       // codes of the countries opened lately
    this.load();
  }

  Radio.prototype.load = function () {
    var self = this, code = this.ctx.localCountry;
    this.failed = false;
    if (!code) return;
    this.ctx.radio.load(code).then(function (cat) { self.code = cat.data.countries[0].code; self.cat = cat; }, function () { self.failed = true; })
      .then(function () { self.refresh(); });
  };

  Radio.prototype.countryName = function () { return this.ctx.catalog.titleFor('country', this.code); };

  Radio.prototype.stationItems = function (list, place) {   // place: the country they are all from
    var ctx = this.ctx, self = this;
    return list.map(function (ch, i) {
      return {
        id: ch.id, ch: ch, yellow: ctx.store.isFav(ch.id) ? 'Remove favorite' : 'Favorite',
        make: function () { return UI.channelTile(ch, ctx.store, { showCountry: !place, country: ctx.catalog.countryByCode[ch.c], card: true }); },
        ok: function () { ctx.play(list, i, null, place && place.name, place); },
        fav: function () { ctx.toggleFav(ch); self.refresh(); }
      };
    });
  };

  Radio.prototype.countryRow = function () {
    var self = this, code = this.code, name = this.countryName(), items, list;
    if (this.cat) {
      list = this.cat.listFor('country', code);
      items = this.stationItems(list, this.ctx.catalog.countryByCode[code]).slice(0, SHOWN);
      if (items.length) items.push({
        make: function () { return UI.actionTile('See all', App.Format.channels(list.length, true), 'more'); },
        ok: function () { stationsCtx(self.ctx, self.cat).openList('country', code); }
      });
    } else {
      items = [this.failed ? {
        make: function () { return UI.actionTile('Try again', 'Could not get the stations. Is the TV online?', 'wide'); },
        ok: function () { self.load(); self.refresh(); }
      } : {
        make: function () {
          var t = UI.actionTile('Getting the stations…', '', 'wide');
          t.appendChild(UI.loadbar());
          return t;
        },
        ok: function () {}
      }];
    }
    return { key: 'country', title: name, cls: 'channels', items: items };
  };

  Radio.prototype.countriesRow = function () {
    var self = this, ctx = this.ctx, cat = ctx.catalog, codes = [];
    function add(code) { if (codes.indexOf(code) === -1 && cat.countryByCode[code]) codes.push(code); }
    ctx.store.pins().forEach(function (p) { if (p.type === 'country') add(p.id); });
    this.lately.forEach(add);
    var items = codes.slice(0, COUNTRIES_SHOWN).map(function (code) {
      return {
        id: code,
        make: function () { return UI.roundTile(cat.titleFor('country', code), UI.flagArt(cat.countryByCode[code])); },
        ok: function () { ctx.show(new Stations(ctx, cat.countryByCode[code])); }
      };
    });
    items.push({
      id: 'countries',
      make: function () { return UI.roundTile('All countries', UI.iconArt('countries'), codes.length ? 'apart' : ''); },
      ok: function () { self.openCountries(); }
    });
    return { key: 'countries', title: 'Countries', cls: 'browse', items: items };
  };

  Radio.prototype.openCountries = function () {
    var ctx = this.ctx, self = this;
    if (this.opening) return;
    this.opening = true;
    ctx.radio.countries().then(function (list) {
      self.opening = false;
      if (self.gone || self.hidden) return;                    // the person went elsewhere meanwhile
      var r = stationsCtx(ctx, new App.Catalog({ countries: list, categories: [], channels: [] }, ctx.store));
      r.openList = function (type, code) { ctx.show(new Stations(ctx, r.catalog.countryByCode[code])); };
      ctx.show(new S.Countries(r));
    }, function () {
      self.opening = false;
      UI.toast('Could not get the countries. Is the TV online?');
    });
  };

  // Draws the page again when something it shows has changed, with the focus where it was.
  Radio.prototype.refresh = function () {
    if (this.gone || this.hidden) return;                      // onShow does it
    var self = this, ctx = this.ctx, mine = yourStations(ctx);
    var sig = JSON.stringify([mine, ctx.store.pins(), ctx.store.d.failed, ctx.localCountry, this.lately, !!this.cat, this.failed]), onBar = ctx.bar.at;
    if (sig !== this.sig) {
      var was = this.rows && this.rows.pos, key = was && this.rows.rows[was.r].key, id = was && this.rows.current().id;
      var rows = [{ key: 'mine', title: 'Your stations', cls: 'channels recent', items: this.stationItems(mine) }];
      if (ctx.localCountry) rows.push(this.countryRow());
      rows.push(this.countriesRow());
      rows = rows.filter(function (row) { return row.items.length; });
      if (this.rows) this.el.removeChild(this.rows.el);
      this.rows = new UI.Rows(rows, function (item) { self.onFocus(item); });
      this.el.appendChild(this.rows.el);
      this.sig = sig;
      var at = -1;
      rows.forEach(function (row) { if (row.key === key) row.items.forEach(function (it, c) { if (id && it.id === id) at = c; }); });
      this.rows.restore(key, at === -1 ? (was ? was.c : 0) : at);
      this.note.textContent = this.cat ? App.Format.channels(this.cat.listFor('country', this.code).length, true) + ' in ' + this.countryName() : '';
    }
    if (onBar < 0) this.hints(); else ctx.bar.focus(onBar);   // the stations came while it was in use
  };

  Radio.prototype.onFocus = function (item) {
    var ctx = this.ctx;
    clearTimeout(this.warmTimer);
    ctx.bar.drop();
    if (item.ch) this.warmTimer = setTimeout(function () { ctx.warm([item.ch]); }, WARM_DELAY);
    if (this.sig) this.hints();
  };

  Radio.prototype.hints = function () {
    var yellow = this.rows.current().yellow;
    if (yellow === this.hinted) return;
    this.hinted = yellow;
    UI.hints([['OK', yellow ? 'Play' : 'Open'], ['left', 'Menu']].concat(yellow ? [['', yellow, 'yellow']] : [], [['Back', 'Back']]));
  };

  Radio.prototype.onShow = function () {
    var self = this;
    this.hidden = false;
    this.hinted = null;
    this.refresh();
    this.ctx.radio.recentCountries().then(function (codes) { self.lately = codes; self.refresh(); }, function () {});
  };
  Radio.prototype.onHide = function () { this.hidden = true; clearTimeout(this.warmTimer); };
  Radio.prototype.destroy = function () { this.gone = true; clearTimeout(this.warmTimer); };

  Radio.prototype.onAction = function (a) {
    var item = this.rows.current();
    if (a === 'ok') { item.ok(); return true; }
    if (a === 'fav') { if (item.fav) item.fav(); return true; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') return this.rows.move(a) || (a !== 'left' && a !== 'up');
    return false;
  };

  // ----- a country on its way: its name and a word on how it goes; the dial takes its place -----
  function Stations(ctx, country) {
    this.ctx = ctx;
    this.country = country;
    this.section = 'radio';
    this.el = UI.el('div', 'screen list');
    var header = UI.el('div', 'header'), box = UI.el('div', 'waiting');
    header.appendChild(UI.title(country.name, country));
    this.el.appendChild(header);
    this.msg = box.appendChild(UI.el('div'));
    this.bar = box.appendChild(UI.loadbar());
    this.el.appendChild(box);
  }

  Stations.prototype.onShow = function () {
    var self = this, code = this.country.code;
    this.failed = false;
    this.say('Getting the stations…');
    this.ctx.radio.load(code).then(function (cat) {
      if (self.gone) return;
      code = cat.data.countries[0].code;
      if (!cat.data.channels.length) { self.say('No stations here.'); return; }
      self.ctx.swap(self, new S.Dial(stationsCtx(self.ctx, cat), { country: code }));
    }, function () {
      if (self.gone) return;
      self.failed = true;
      self.say('Could not get the stations. Is the TV online?');
    });
  };

  Stations.prototype.say = function (text) {
    this.msg.textContent = text;
    this.bar.style.display = /…$/.test(text) ? '' : 'none';
    UI.hints((this.failed ? [['OK', 'Try again']] : []).concat([['left', 'Menu'], ['Back', 'Back']]));
  };

  Stations.prototype.onAction = function (a) {
    if (a === 'ok' && this.failed) this.onShow();
    return a !== 'left' && a !== 'back';
  };
  Stations.prototype.destroy = function () { this.gone = true; };

  App.yourStations = yourStations;
  App.stationsCtx = stationsCtx;
  S.Radio = Radio;
  S.Stations = Stations;
})(window.App = window.App || {});
