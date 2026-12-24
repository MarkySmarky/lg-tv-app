// Where radio stations come from: the TV asks Radio Browser itself, for one country at a time and only
// when Radio needs it. Kept apart from the TV list on purpose: a radio problem never delays or changes TV.
(function (App) {
  'use strict';
  var KEY = 'livetv.radio.', KEEP = 5, WEEK = 7 * 24 * 3600e3;
  var ISO = { UK: 'GB' };   // the TV list says UK, Radio Browser says GB

  function parse(text) {
    try { return JSON.parse(text) || null; } catch (e) { return null; }
  }
  function shuffled(list) {
    return list.map(function (x) { return [Math.random(), x]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (p) { return p[1]; });
  }

  // o = { load(url, ms) → Promise<JSON>, cache(key) → { get, put }, store, tvCountry(code), now? }
  function Radio(o) {
    this.o = o;
    this.now = o.now || function () { return Date.now(); };
    this.country = '';     // the one loaded last, and its App.Catalog
    this.current = null;
    this.servers = null;
    this.busy = {};        // downloads under way
    this.asked = 0;
    this.noting = Promise.resolve();   // one change of the recent countries at a time
  }

  // Their servers come and go: ask for today's, and share the load between them. Else the ones we know.
  Radio.prototype.serverList = function () {
    var self = this, cfg = App.config;
    if (this.servers) return Promise.resolve(this.servers);
    return this.o.load(cfg.radioApi, 8000).then(function (list) {
      return list.map(function (s) { return s.name; }).filter(function (n, i, all) { return /^[\w-]+\.api\.radio-browser\.info$/.test(n) && all.indexOf(n) === i; });
    }).catch(function () { return []; }).then(function (names) {
      return (self.servers = shuffled(names.length ? names : cfg.radioServers));
    });
  };

  // A list from the first server that gives one; a failing server goes to the end of the line.
  Radio.prototype.ask = function (path) {
    var self = this, load = this.o.load;
    return this.serverList().then(function (servers) {
      var left = servers.length;
      return (function next() {
        return load('https://' + servers[0] + '/json/' + path, 15000).then(function (list) {
          if (!Array.isArray(list)) throw new Error('not a list');
          return list;
        }).catch(function (err) {
          servers.push(servers.shift());
          if (--left) return next();
          self.servers = null;
          throw err;
        });
      })();
    });
  };

  // One download at a time for each thing.
  Radio.prototype.once = function (key, fn) {
    var busy = this.busy, done = function () { delete busy[key]; };
    if (!busy[key]) {
      busy[key] = fn();
      busy[key].then(done, done);
    }
    return busy[key];
  };

  Radio.prototype.fetchCountry = function (code) {
    var self = this;
    return this.once(code, function () {
      return self.ask('stations/search?countrycode=' + (ISO[code] || code) + '&hidebroken=true&order=clickcount&reverse=true&limit=' + App.config.radioMax).then(function (raw) {
        var tv = self.o.tvCountry(code) || { name: code };
        var c = App.buildRadio(raw, { now: new Date(self.now()).toISOString(), code: code, name: tv.name, flag: tv.flag }).catalog;
        self.keepIds(c.channels);
        if (!c.channels.length) return c;   // nothing worth remembering
        return self.o.cache(KEY + code).put(JSON.stringify(c)).then(function () { return c; });
      });
    });
  };

  // A station listed twice can come back with the other copy first: one the person saved keeps its id.
  // The saved copies get today's addresses.
  Radio.prototype.keepIds = function (channels) {
    var store = this.o.store;
    channels.forEach(function (ch) {
      var saved = (ch.a || []).filter(function (id) { return store.station(id); })[0];
      if (saved && !store.station(ch.id)) { ch.a[ch.a.indexOf(saved)] = ch.id; ch.id = saved; }
    });
    store.updateStations(channels);
  };

  // The countries opened lately, newest first. Their lists are kept; the one opened longest ago is forgotten.
  Radio.prototype.recentCountries = function () {
    var self = this;
    return this.noting.then(function () { return self.o.cache(KEY + 'recent').get(); }).then(function (text) { return parse(text) || []; });
  };
  Radio.prototype.note = function (code) {
    var cache = this.o.cache;
    this.noting = this.recentCountries().then(function (list) {
      list = [code].concat(list.filter(function (c) { return c !== code; }));
      list.slice(KEEP).forEach(function (c) { cache(KEY + c).put(''); });
      return cache(KEY + 'recent').put(JSON.stringify(list.slice(0, KEEP)));
    });
  };

  // → Promise<App.Catalog> of one country's stations. A stored list answers at once, and an old one is
  // refreshed for the next time. Fails only when there is nothing to show.
  Radio.prototype.load = function (code) {
    var self = this, mine = ++this.asked;
    if (code === 'GB') code = 'UK';
    return this.o.cache(KEY + code).get().then(function (text) {
      var c = parse(text);
      if (!c || c.v !== App.RADIO_FORMAT || !App.isValidCatalog(c)) return self.fetchCountry(code);
      if (App.CatalogSource.isStale(c, self.now(), App.config.radioMaxAgeHours * 3600e3)) self.refresh(self.fetchCountry(code));
      return c;
    }).then(function (data) {
      var cat = new App.Catalog(data, self.o.store);
      cat.local = code;
      if (data.channels.length) self.note(code);
      if (mine === self.asked) { self.country = code; self.current = cat; }
      return cat;
    });
  };

  Radio.prototype.refresh = function (work) {
    work.catch(function (err) { console.warn('Radio list not refreshed:', err.message); });
  };

  // → Promise<[{ code, name, flag, count }]>: every country with stations, A to Z.
  Radio.prototype.countries = function () {
    var self = this, cache = this.o.cache(KEY + 'countries');
    function fresh() {
      return self.once('countries', function () {
        return self.ask('countries?hidebroken=true').then(function (raw) {
          var list = raw.filter(function (c) { return c.stationcount && /^[A-Z]{2}$/.test(c.iso_3166_1); }).map(function (c) {
            return { code: c.iso_3166_1 === 'GB' ? 'UK' : c.iso_3166_1, name: c.name.replace(/^The /, ''), count: c.stationcount };
          });
          return cache.put(JSON.stringify({ at: self.now(), list: list })).then(function () { return list; });
        });
      });
    }
    return cache.get().then(function (text) {
      var c = parse(text);
      if (!c || !Array.isArray(c.list)) return fresh();
      if (self.now() - c.at > WEEK) self.refresh(fresh());
      return c.list;
    }).then(function (list) {
      return list.map(function (c) {
        var tv = self.o.tvCountry(c.code) || c;
        return { code: c.code, name: tv.name, flag: tv.flag || '', count: c.count };
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    });
  };

  App.Radio = Radio;
})(window.App = window.App || {});
