// Preferences kept on the TV: favorites, pinned countries/categories,
// recently watched, and channels that recently failed to play.
(function (App) {
  'use strict';
  var KEY = 'livetv.v1';
  var FAILED_TTL = 3 * 24 * 3600 * 1000; // retry "failed" channels normally after 3 days
  var MIN = 60 * 1000, HOUR = 60 * MIN;
  // How long a failing stream URL is tried last, by what went wrong.
  var URL_TTL = { dead: 24 * HOUR, invalid: 24 * HOUR, forbidden: 7 * 24 * HOUR, transient: 30 * MIN, video: 30 * MIN };
  var MAX_URL_FAILS = 500;
  var RECENT_MAX = 12;
  // Settings with several values. The first is the default.
  var CHOICES = {
    preview: ['sound', 'silent', 'off'], barSeconds: [6, 3, 10], chUp: ['next', 'previous'],
    startOn: ['home', 'last', 'favorites'], light: ['sun', 'evening', 'plain'], offAir: ['show', 'hide'],
    history: ['on', 'off'], motion: ['on', 'off'], hints: ['on', 'off'],
    theme: ['sunset', 'signal', 'ocean', 'aurora', 'velvet', 'black', 'daylight']  // the same ids as theme.js (tested)
  };

  // defer(fn): runs fn a little later (default 2 s). Writing localStorage on the TV takes a frame
  // or more, so the frequent updates made while zapping are written together.
  function Store(storage, now, defer) {
    this.storage = storage;
    this.now = now || function () { return Date.now(); };
    this.defer = defer || function (fn) { setTimeout(fn, 2000); };
    this.waiting = false;
    // stations: copies of the favorite and recent radio stations, whose lists are loaded only in Radio.
    this.d = { favorites: [], pins: [], recent: [], recentRadio: [], stations: {}, failed: {}, good: {}, urlFail: {}, settings: {}, home: { order: [], hidden: [] } };
    var saved = null;
    try { saved = JSON.parse(storage.getItem(KEY)); } catch (e) { saved = null; }
    if (saved && typeof saved === 'object') {
      if (Array.isArray(saved.favorites)) this.d.favorites = saved.favorites;
      if (Array.isArray(saved.pins)) this.d.pins = saved.pins;
      if (Array.isArray(saved.recent)) this.d.recent = saved.recent;
      if (Array.isArray(saved.recentRadio)) this.d.recentRadio = saved.recentRadio;
      if (saved.stations && typeof saved.stations === 'object' && !Array.isArray(saved.stations)) this.d.stations = saved.stations;
      if (saved.failed && typeof saved.failed === 'object') this.d.failed = saved.failed;
      if (saved.good && typeof saved.good === 'object') this.d.good = saved.good;
      if (saved.urlFail && typeof saved.urlFail === 'object') this.d.urlFail = saved.urlFail;
      if (saved.settings && typeof saved.settings === 'object') this.d.settings = saved.settings;
      var h = saved.home;
      if (h && Array.isArray(h.order) && Array.isArray(h.hidden)) this.d.home = h;
      this.pruneUrlFails();
    }
  }

  // Favorites and pins: written at once (just chosen).
  Store.prototype.save = function () {
    this.waiting = false;
    try { this.storage.setItem(KEY, JSON.stringify(this.d)); } catch (e) { /* storage full: keep in memory */ }
  };

  // Watching history and stream memory: written a moment later, together.
  Store.prototype.saveSoon = function () {
    if (this.waiting) return;
    this.waiting = true;
    var self = this;
    this.defer(function () { self.flush(); });
  };

  // Write anything waiting now (the app is going away).
  Store.prototype.flush = function () { if (this.waiting) this.save(); };

  Store.prototype.isFav = function (id) { return this.d.favorites.indexOf(id) !== -1; };
  // ch: a channel, or a TV channel's id.
  Store.prototype.toggleFav = function (ch) {
    var id = ch.id || ch, i = this.d.favorites.indexOf(id);
    if (i === -1) { this.d.favorites.push(id); this.keep(ch); } else this.d.favorites.splice(i, 1);
    this.dropStations();
    this.save();
    return i === -1;
  };
  Store.prototype.favorites = function () { return this.d.favorites.slice(); };
  Store.prototype.setFavorites = function (ids) { this.d.favorites = ids.slice(); this.save(); };  // a new order

  function pinIndex(pins, type, id) {
    for (var i = 0; i < pins.length; i++) if (pins[i].type === type && pins[i].id === id) return i;
    return -1;
  }
  Store.prototype.isPinned = function (type, id) { return pinIndex(this.d.pins, type, id) !== -1; };
  Store.prototype.togglePin = function (type, id) {
    var i = pinIndex(this.d.pins, type, id);
    if (i !== -1) { this.d.pins.splice(i, 1); this.save(); return false; }
    this.d.pins.push({ type: type, id: id });
    this.showRow('browse');  // where pins show: asked for, so not hidden from an earlier time; saves too
    return true;
  };
  // The person's own country, pinned for them. Once per country, so that unpinning it lasts.
  Store.prototype.autoPin = function (code) {
    if (this.d.settings.autoPinned === code) return;
    this.d.settings.autoPinned = code;
    if (!this.isPinned('country', code)) this.d.pins.push({ type: 'country', id: code });
    this.save();
  };
  Store.prototype.pins = function () { return this.d.pins.slice(); };

  // Settings can turn history off: nothing is added or shown, and what was there waits.
  // ch: a channel, or a TV channel's id. Stations have their own list, so they never push out channels.
  Store.prototype.addRecent = function (ch) {
    if (this.choice('history') === 'off') return;
    var id = ch.id || ch, list = ch.r ? 'recentRadio' : 'recent';
    var r = this.d[list].filter(function (x) { return x !== id; });
    r.unshift(id);
    this.d[list] = r.slice(0, RECENT_MAX);
    this.keep(ch);
    this.dropStations();
    this.saveSoon();
  };
  Store.prototype.recent = function () { return this.choice('history') === 'off' ? [] : this.d.recent.slice(); };
  Store.prototype.recentRadio = function () {   // stations, not ids
    return this.choice('history') === 'off' ? [] : this.d.recentRadio.map(this.station, this).filter(Boolean);
  };
  Store.prototype.clearHistory = function () { this.d.recent = []; this.d.recentRadio = []; this.dropStations(); this.save(); };

  // ----- copies of saved radio stations: enough to show and play them -----
  Store.prototype.station = function (id) { return this.d.stations[id] || null; };
  Store.prototype.keep = function (ch) {
    if (ch.r) this.d.stations[ch.id] = { id: ch.id, r: 1, n: ch.n, c: ch.c, k: ch.k, l: ch.l, s: ch.s };
  };
  Store.prototype.dropStations = function () {
    var d = this.d;
    for (var id in d.stations) if (d.favorites.indexOf(id) === -1 && d.recentRadio.indexOf(id) === -1) delete d.stations[id];
  };
  // A fresh list came: its stations may have moved to new addresses.
  Store.prototype.updateStations = function (channels) {
    var found = channels.filter(function (ch) { return this.d.stations[ch.id]; }, this);
    if (!found.length) return;
    found.forEach(this.keep, this);
    this.saveSoon();
  };

  // why: geo | gone | down (from the tuner). Older versions saved only the time.
  Store.prototype.markFailed = function (id, why) { this.d.failed[id] = { at: this.now(), why: why }; this.saveSoon(); };
  Store.prototype.clearFailed = function (id) {
    if (this.d.failed[id]) { delete this.d.failed[id]; this.saveSoon(); }
  };
  Store.prototype.isFailed = function (id) {
    var f = this.d.failed[id];
    return !!f && this.now() - (f.at || f) < FAILED_TTL;
  };
  // Worth leaving out of a list: not answering may be the TV's own network, so that passes sooner.
  Store.prototype.isGone = function (id) {
    var f = this.d.failed[id];
    return this.isFailed(id) && !(f.why === 'down' && this.now() - f.at > URL_TTL.transient);
  };

  // ----- which stream URL works, per channel -----
  Store.prototype.goodUrl = function (chId) { return this.d.good[chId] || null; };
  Store.prototype.setGoodUrl = function (chId, url) {
    if (this.d.good[chId] === url && !this.d.urlFail[url]) return;
    this.d.good[chId] = url;
    delete this.d.urlFail[url];
    this.saveSoon();
  };
  Store.prototype.urlFailed = function (url, kind) {
    this.d.urlFail[url] = { k: kind, at: this.now() };
    for (var id in this.d.good) if (this.d.good[id] === url) delete this.d.good[id];
    this.pruneUrlFails();
    this.saveSoon();
  };
  Store.prototype.urlFailure = function (url) {
    var f = this.d.urlFail[url];
    return f && this.now() - f.at < (URL_TTL[f.k] || 30 * MIN) ? f.k : null;
  };
  Store.prototype.pruneUrlFails = function () {
    var fails = this.d.urlFail, keys = [];
    for (var u in fails) {
      if (this.urlFailure(u)) keys.push(u); else delete fails[u];
    }
    if (keys.length > MAX_URL_FAILS) {
      keys.sort(function (a, b) { return fails[a].at - fails[b].at; });
      keys.slice(0, keys.length - MAX_URL_FAILS).forEach(function (u) { delete fails[u]; });
    }
  };

  // On/off settings: h12 (12-hour clock), off by default.
  // Home rows: their order and which are hidden (written at once, like pins).
  Store.prototype.homeOrder = function () { return this.d.home.order.slice(); };
  Store.prototype.setHomeOrder = function (keys) { this.d.home.order = keys.slice(); this.save(); };
  Store.prototype.isHidden = function (key) { return this.d.home.hidden.indexOf(key) !== -1; };
  Store.prototype.hideRow = function (key) { if (!this.isHidden(key)) this.d.home.hidden.push(key); this.save(); };
  Store.prototype.showRow = function (key) { this.d.home.hidden = this.d.home.hidden.filter(function (k) { return k !== key; }); this.save(); };
  Store.prototype.resetHome = function () { this.d.home = { order: [], hidden: [] }; this.save(); };

  Store.prototype.setting = function (k) { return !!this.d.settings[k]; };
  Store.prototype.setSetting = function (k, v) { this.d.settings[k] = !!v; this.save(); };
  Store.prototype.choice = function (k) {
    var v = this.d.settings[k];
    if (k === 'startOn' && v === undefined && this.d.settings.resume) return 'last';  // the on/off switch it once was
    return CHOICES[k].indexOf(v) === -1 ? CHOICES[k][0] : v;
  };
  Store.prototype.nextChoice = function (k) {
    var all = CHOICES[k];
    this.d.settings[k] = all[(all.indexOf(this.choice(k)) + 1) % all.length];
    this.save();
    return this.d.settings[k];
  };
  Store.prototype.setChoice = function (k, v) {
    if (CHOICES[k].indexOf(v) === -1) return;
    this.d.settings[k] = v;
    this.save();
  };
  // The country picked in Settings ('' = guess from the TV).
  Store.prototype.country = function () {
    var c = this.d.settings.country;
    return typeof c === 'string' && /^[A-Z]{2}$/.test(c) ? c : '';
  };
  Store.prototype.setCountry = function (code) { this.d.settings.country = code; this.save(); };
  Store.prototype.clearOffAir = function () { this.d.failed = {}; this.d.urlFail = {}; this.d.good = {}; this.save(); };
  Store.prototype.clearFavorites = function () { this.d.favorites = []; this.dropStations(); this.save(); };

  App.Store = Store;
})(window.App = window.App || {});
