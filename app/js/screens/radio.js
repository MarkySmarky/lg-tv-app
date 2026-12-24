// Radio: its page (your stations, your country's, countries), a country's list, and what plays now.
// Lists, countries, genres and the player are the TV ones: ctx.radio (radio-source.js) gives a country's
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
    r.stations = true;       // says "stations" and "genres", and pins nothing
    r.catalog = catalog;
    r.openList = function (type, id, country, from) { ctx.show(new S.ChannelList(r, type, id, country, from)); };
    r.openCategories = function (country) { ctx.show(new S.Categories(r, country)); };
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

  Radio.prototype.stationItems = function (list, title) {
    var ctx = this.ctx, self = this;
    return list.map(function (ch, i) {
      return {
        id: ch.id, ch: ch, yellow: ctx.store.isFav(ch.id) ? 'Remove favorite' : 'Favorite',
        make: function () { return UI.channelTile(ch, ctx.store, { showCountry: !title, country: ctx.catalog.countryByCode[ch.c], card: true }); },
        ok: function () { ctx.play(list, i, null, title); },
        fav: function () { ctx.toggleFav(ch); self.refresh(); }
      };
    });
  };

  Radio.prototype.countryRow = function () {
    var self = this, code = this.code, name = this.countryName(), items, list;
    if (this.cat) {
      list = this.cat.listFor('country', code);
      items = this.stationItems(list, name).slice(0, SHOWN);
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

  // ----- a country on its way: its name and a word on how it goes; the list takes its place -----
  function Stations(ctx, country) {
    this.ctx = ctx;
    this.country = country;
    this.section = 'radio';
    this.el = UI.el('div', 'screen list');
    var header = UI.el('div', 'header'), box = UI.el('div', 'waiting');
    header.appendChild(UI.el('h1', null, country.name));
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
      self.ctx.swap(self, new S.ChannelList(stationsCtx(self.ctx, cat), 'country', code));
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

  // ----- what plays now -----
  // The player, with a page of its own instead of a picture, and a dark resting screen when nobody touches
  // the remote for a while: a logo that stays for hours can burn into an OLED screen.
  var PLACES = [[240, 300], [1080, 620], [620, 160], [260, 700], [1100, 240], [700, 460]];   // left, top in px, one a minute

  function NowPlaying(ctx, list, index, onReturn) {
    S.Player.call(this, ctx, list, index, onReturn);
    this.el.classList.add('radio');
    this.clock = true;        // the clock stays: there is no picture under it
    this.unit = 'station';
    this.drawn = '';          // the station the page shows
  }
  NowPlaying.prototype = Object.create(S.Player.prototype);

  NowPlaying.prototype.render = function () {
    var st = this.st, ch = this.channel(), s = this.state;
    if (st.type !== 'playing') this.napping = false;             // something to see: stay here
    if (st.type === 'offair') {
      this.wake();
      this.drawn = '';
      S.Player.prototype.render.call(this);
      return;
    }
    if (this.drawn !== ch.id) this.draw(ch);
    s.className = 'state ' + st.type;
    this.note.textContent = st.type === 'buffering' ? st.note : st.type === 'paused' ? 'Stopped. Press OK to play.' : st.type !== 'tuning' ? ''
      : st.source > 1 ? 'Trying source ' + st.source + ' of ' + st.total : 'Connecting. This can take a few seconds.';
    this.star.style.display = this.ctx.store.isFav(ch.id) ? '' : 'none';
    if (st.type === 'playing') this.restSoon(); else this.wake();
  };

  NowPlaying.prototype.draw = function (ch) {
    var ctx = this.ctx, box = UI.el('div', 'center'), name = UI.el('div', 'msg'), sub = UI.el('div', 'sub');
    var country = ctx.catalog.countryByCode[ch.c], genre = (App.radioGenres || {})[ch.k[0]];
    this.drawn = ch.id;
    this.state.innerHTML = '';
    box.appendChild(UI.disc(ch, 'big'));
    name.appendChild(UI.el('span', null, ch.n)).dir = 'auto';
    this.star = name.appendChild(UI.icon('favorites'));
    box.appendChild(name);
    if (country) sub.appendChild(UI.where(country));
    if (genre) sub.appendChild(UI.el('span', null, (country ? '· ' : '') + genre));
    box.appendChild(sub);
    this.note = box.appendChild(UI.el('div', 'note'));
    box.appendChild(UI.loadbar());
    this.state.appendChild(box);
  };

  NowPlaying.prototype.plate = function (ch) { return UI.stationPlate(ch, 'splate'); };
  NowPlaying.prototype.typeDigit = function () {};             // stations have no numbers

  NowPlaying.prototype.renderHints = function () {
    if (this.resting) { UI.hints([]); return; }
    if (this.strip || this.st.type === 'tuning' || this.st.type === 'offair') { S.Player.prototype.renderHints.call(this); return; }
    UI.hints([['OK', this.st.type === 'paused' ? 'Play' : 'Stop'], ['updown', 'Stations'], ['CH+/CH−', 'Change station'],
      ['', this.ctx.store.isFav(this.channel().id) ? 'Remove favorite' : 'Favorite', 'yellow'], ['Back', this.st.type === 'paused' ? 'Back' : 'Browse while it plays']]);
  };

  NowPlaying.prototype.onAction = function (a) {
    if (this.resting) { this.rouse(); return true; }
    if (a === 'ok' && !this.strip && this.st.type !== 'offair') { this.toggle(); return true; }
    var used = S.Player.prototype.onAction.call(this, a);
    if (used) this.restSoon();
    if (a === 'fav' && this.st.type !== 'offair') { this.render(); this.renderHints(); }
    return used;
  };

  NowPlaying.prototype.toggle = function () {
    if (this.st.type === 'paused') { this.start(); return; }
    this.endZap();
    this.ctx.tuner.stop();
    this.onState({ type: 'paused' });
  };

  // Nobody touched the remote while browsing: this screen comes up resting, and a button goes back to where they were.
  NowPlaying.prototype.nap = function () { this.napping = true; clearTimeout(this.restTimer); this.rest(); };
  NowPlaying.prototype.rouse = function () {
    var napping = this.napping;
    this.wake();
    if (napping) this.ctx.back(); else this.restSoon();
  };

  NowPlaying.prototype.restSoon = function () {
    var self = this;
    clearTimeout(this.restTimer);
    if (!this.resting && this.st.type === 'playing') this.restTimer = setTimeout(function () { self.rest(); }, App.config.restAfter);
  };

  NowPlaying.prototype.rest = function () {
    var self = this, el = this.resting = UI.el('div', 'rest'), time = el.appendChild(UI.el('div', 'time')), place = 0;
    if (this.strip) this.closeStrip();
    el.appendChild(UI.el('div', 'rname', this.channel().n)).dir = 'auto';
    function tick() {
      var now = App.Format.clock(new Date(), self.ctx.store.setting('h12'));
      if (now === time.textContent) return;
      time.textContent = now;                                  // a new minute, a new place
      el.style.left = PLACES[place % PLACES.length][0] + 'px';
      el.style.top = PLACES[place++ % PLACES.length][1] + 'px';
    }
    tick();
    this.restTick = setInterval(tick, 5000);
    this.el.classList.add('resting');
    this.el.appendChild(el);
    this.el.addEventListener('click', this.onWake = function (e) { e.stopPropagation(); self.rouse(); }, true);
    document.getElementById('clock').style.display = 'none';
    this.renderHints();
  };

  NowPlaying.prototype.wake = function () {
    clearTimeout(this.restTimer);
    if (!this.resting) return;
    clearInterval(this.restTick);
    this.el.removeEventListener('click', this.onWake, true);
    this.el.classList.remove('resting');
    this.el.removeChild(this.resting);
    this.resting = null;
    document.getElementById('clock').style.display = '';
    this.renderHints();
  };

  NowPlaying.prototype.onVisibility = function (hidden) {
    this.napping = false;
    if (hidden) this.wake();
    if (this.st.type !== 'paused') S.Player.prototype.onVisibility.call(this, hidden);
  };
  NowPlaying.prototype.destroy = function () {
    var st = this.st.type;
    this.wake();
    if (st === 'offair') { S.Player.prototype.destroy.call(this); return; }
    this.endZap();
    clearTimeout(this.stripTimer);
    this.ctx.bar.take(this.list, this.index, st !== 'paused');       // it plays on
    if (this.onReturn) this.onReturn(this.index);
  };

  App.yourStations = yourStations;
  App.stationsCtx = stationsCtx;
  S.Radio = Radio;
  S.Stations = Stations;
  S.NowPlaying = NowPlaying;
})(window.App = window.App || {});
