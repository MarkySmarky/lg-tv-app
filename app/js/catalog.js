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

  Catalog.prototype.listFor = function (type, id) {
    if (type === 'country') return this.failedLast(this.byCountry[id] || []);
    if (type === 'category') return this.failedLast(this.byCategory[id] || []);
    if (type === 'favorites') return this.idsToChannels(this.store.favorites());
    if (type === 'recent') return this.idsToChannels(this.store.recent());
    return [];
  };

  // The Home hero's pool: the first n working channels of the home country (its list leads with
  // the main channels), or of the biggest country. shortcut: no real popularity data in iptv-org.
  Catalog.prototype.spotlight = function (code, n) {
    var c = this.byCountry[code] ? code : this.countriesByPopularity()[0].code, store = this.store;
    return this.listFor('country', c).filter(function (ch) { return !store.isFailed(ch.id); }).slice(0, n);
  };

  Catalog.prototype.titleFor = function (type, id) {
    if (type === 'country') return this.countryByCode[id] ? this.countryByCode[id].name : id;
    if (type === 'category') return this.categoryById[id] ? this.categoryById[id].name : id;
    if (type === 'favorites') return 'Favorites';
    if (type === 'recent') return 'Recently watched';
    return '';
  };

  // Countries by channel count, with the TV's own country first.
  Catalog.prototype.countriesByPopularity = function (localCode) {
    var list = this.data.countries.slice().sort(function (a, b) { return b.count - a.count; });
    if (localCode && this.countryByCode[localCode]) {
      list = list.filter(function (c) { return c.code !== localCode; });
      list.unshift(this.countryByCode[localCode]);
    }
    return list;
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
  Catalog.prototype.countrySections = function (localCode) {
    var self = this, mine = [], seen = {};
    function add(code) {
      var c = self.countryByCode[code];
      if (c && !seen[code]) { seen[code] = true; mine.push(c); }
    }
    if (localCode) add(localCode);
    this.store.pins().forEach(function (p) { if (p.type === 'country') add(p.id); });
    var az = this.data.countries.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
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
