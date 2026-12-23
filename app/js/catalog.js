// Channel catalog: indexes, lists for screens, search, and loading (local snapshot + remote refresh).
(function (App) {
  'use strict';

  function Catalog(data, store) {
    this.data = data;
    this.store = store;
    this.byId = {};
    this.byCountry = {};
    this.byCategory = {};
    this.countryByCode = {};
    this.categoryById = {};
    this.local = '';
    var i, j, ch;
    for (i = 0; i < data.countries.length; i++) this.countryByCode[data.countries[i].code] = data.countries[i];
    for (i = 0; i < data.categories.length; i++) this.categoryById[data.categories[i].id] = data.categories[i];
    for (i = 0; i < data.channels.length; i++) {
      ch = data.channels[i];
      this.byId[ch.id] = ch;
      (this.byCountry[ch.c] = this.byCountry[ch.c] || []).push(ch);
      for (j = 0; j < ch.k.length; j++) (this.byCategory[ch.k[j]] = this.byCategory[ch.k[j]] || []).push(ch);
    }
  }

  Catalog.prototype.channel = function (id) { return this.byId[id] || null; };

  Catalog.prototype.idsToChannels = function (ids) {
    var out = [];
    for (var i = 0; i < ids.length; i++) if (this.byId[ids[i]]) out.push(this.byId[ids[i]]);
    return out;
  };

  // Channels that recently failed go to the end (stable for the rest).
  Catalog.prototype.failedLast = function (list) {
    var store = this.store, ok = [], bad = [];
    for (var i = 0; i < list.length; i++) (store.isFailed(list[i].id) ? bad : ok).push(list[i]);
    return ok.concat(bad);
  };

  // A category: channels of the TV's country (this.local) first, in the list's order, then the rest A-Z,
  // so no country is favoured abroad. Kept per category until the country changes.
  Catalog.prototype.localFirst = function (id) {
    var key = this.local + ':' + id;
    this.sorted = this.sorted || {};
    if (this.sorted[key]) return this.sorted[key];
    var list = this.byCategory[id] || [], mine = [], rest = [];
    for (var i = 0; i < list.length; i++) (list[i].c === this.local ? mine : rest).push(list[i]);
    rest.sort(function (a, b) { return a.n.localeCompare(b.n); });
    return (this.sorted[key] = mine.concat(rest));
  };

  // Settings can hide channels that recently failed. keepId: one to keep all the same (it's being opened).
  Catalog.prototype.shown = function (list, keepId) {
    var store = this.store;
    if (store.choice('offAir') === 'show') return list.slice();
    return list.filter(function (ch) { return ch.id === keepId || !store.isFailed(ch.id); });
  };

  // country: optional, narrows a category list to one country.
  Catalog.prototype.listFor = function (type, id, country, keepId) {
    if (type === 'country') return this.shown(this.byCountry[id] || [], keepId); // fixed lineup order, like any TV
    if (type === 'category') {
      if (!country) return this.failedLast(this.shown(this.localFirst(id), keepId));
      return this.failedLast(this.shown((this.byCategory[id] || []).filter(function (ch) { return ch.c === country; }), keepId));
    }
    if (type === 'favorites') return this.idsToChannels(this.store.favorites());
    if (type === 'recent') return this.idsToChannels(this.store.recent());
    return [];
  };

  Catalog.prototype.titleFor = function (type, id, country) {
    if (type === 'country') return this.countryByCode[id] ? this.countryByCode[id].name : id;
    if (type === 'category') {
      var name = this.categoryById[id] ? this.categoryById[id].name : id;
      return country ? name + ' · ' + this.titleFor('country', country) : name;
    }
    if (type === 'favorites') return 'Favorites';
    if (type === 'recent') return 'Recently watched';
    return '';
  };

  // Categories that have channels in one country, counted for it (no country: all of them).
  Catalog.prototype.categoriesIn = function (country) {
    if (!country) return this.data.categories;
    var count = {}, chans = this.byCountry[country] || [];
    for (var i = 0; i < chans.length; i++) for (var j = 0; j < chans[i].k.length; j++) count[chans[i].k[j]] = (count[chans[i].k[j]] || 0) + 1;
    return this.data.categories
      .filter(function (c) { return count[c.id]; })
      .map(function (c) { return { id: c.id, name: c.name, count: count[c.id] }; });
  };

  // The other way round: countries that have channels in one category, counted for it (no category: all of them).
  Catalog.prototype.countriesIn = function (category) {
    if (!category) return this.data.countries;
    var count = {}, chans = this.byCategory[category] || [];
    for (var i = 0; i < chans.length; i++) count[chans[i].c] = (count[chans[i].c] || 0) + 1;
    return this.data.countries
      .filter(function (c) { return count[c.code]; })
      .map(function (c) { return { code: c.code, name: c.name, flag: c.flag, count: count[c.code] }; });
  };

  // Home: the TV's own country, pinned ones and those with the most channels, up to limit.
  // Settings changes only their order: countriesAZ (by name), countriesMixed (own and pinned not first).
  Catalog.prototype.homeCountries = function (localCode, limit) {
    var mine = this.countrySections(localCode).mine;
    function byCount(a, b) { return b.count - a.count; }
    var order = this.store.setting('countriesAZ') ? function (a, b) { return a.name.localeCompare(b.name); } : byCount;
    var rest = this.data.countries
      .filter(function (c) { return mine.indexOf(c) === -1; })
      .sort(byCount)
      .slice(0, Math.max(0, limit - mine.length));
    return this.store.setting('countriesMixed') ? mine.concat(rest).sort(order) : mine.concat(rest.sort(order));
  };

  Catalog.prototype.search = function (query, limit) {
    var q = (query || '').trim().toLowerCase();
    if (!q) return [];
    var starts = [], contains = [], chans = this.data.channels;
    for (var i = 0; i < chans.length; i++) {
      var n = chans[i].n.toLowerCase(), at = n.indexOf(q);
      if (at === 0) starts.push(chans[i]); else if (at > 0) contains.push(chans[i]);
    }
    return starts.concat(contains).slice(0, limit || 300);
  };

  // Countries screen: the TV's country and pinned countries first, then every country A–Z.
  // category: optional, only countries with channels in it.
  Catalog.prototype.countrySections = function (localCode, category) {
    var list = this.countriesIn(category), byCode = {}, mine = [], seen = {};
    list.forEach(function (c) { byCode[c.code] = c; });
    function add(code) {
      var c = byCode[code];
      if (c && !seen[code]) { seen[code] = true; mine.push(c); }
    }
    if (localCode) add(localCode);
    this.store.pins().forEach(function (p) { if (p.type === 'country') add(p.id); });
    var az = list.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    return { mine: mine, az: az };
  };
  function byName(list, q) {
    var starts = [], contains = [];
    for (var i = 0; i < list.length; i++) {
      var at = list[i].name.toLowerCase().indexOf(q);
      if (at === 0) starts.push(list[i]); else if (at > 0) contains.push(list[i]);
    }
    return starts.concat(contains);
  }
  // Search: matching countries and categories as well as channels.
  Catalog.prototype.searchAll = function (query, limit) {
    var q = (query || '').trim().toLowerCase();
    if (!q) return { countries: [], categories: [], channels: [] };
    return {
      countries: byName(this.data.countries, q),
      categories: byName(this.data.categories, q),
      channels: this.search(q, limit)
    };
  };
  // XHR works for both file:// (webOS packaged app) and http(s); fetch() does not support file://.
  function loadJson(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = timeoutMs || 15000;
      xhr.onload = function () {
        if (xhr.status !== 200 && xhr.status !== 0) return reject(new Error(url + ': HTTP ' + xhr.status));
        try { resolve(JSON.parse(xhr.responseText)); } catch (e) { reject(e); }
      };
      xhr.onerror = function () { reject(new Error(url + ': network error')); };
      xhr.ontimeout = function () { reject(new Error(url + ': timeout')); };
      xhr.send();
    });
  }

  function loadText(url) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.onload = function () { (xhr.status === 200 || xhr.status === 0) ? resolve(xhr.responseText) : reject(new Error(url + ': HTTP ' + xhr.status)); };
      xhr.onerror = function () { reject(new Error(url + ': network error')); };
      xhr.send();
    });
  }

  function isValidCatalog(d) {
    return !!d && Array.isArray(d.channels) && d.channels.length > 0 &&
      Array.isArray(d.countries) && Array.isArray(d.categories);
  }

  App.Catalog = Catalog;
  App.loadJson = loadJson;
  App.loadText = loadText;
  App.isValidCatalog = isValidCatalog;
})(window.App = window.App || {});
