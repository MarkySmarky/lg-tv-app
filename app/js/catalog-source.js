// Where the channel list comes from: the TV downloads iptv-org's public API files itself and builds
// the list on the TV (catalog-build.js), in a background worker so the screen never freezes. The
// result is kept in the TV's storage. This project hosts no channel list.
(function (App) {
  'use strict';
  var FILES = ['channels', 'streams', 'logos', 'countries', 'categories', 'blocklist'];
  var KEY = 'livetv.catalog';

  function valid(c) {
    return !!c && Array.isArray(c.channels) && c.channels.length > 0 && Array.isArray(c.countries) && Array.isArray(c.categories);
  }

  // load(url) → Promise<parsed JSON>. Resolves to { channels: [...], streams: [...], ... }.
  function fetchRaw(load, api) {
    return Promise.all(FILES.map(function (f) { return load(api + f + '.json'); })).then(function (parts) {
      var raw = {};
      FILES.forEach(function (f, i) { raw[f] = parts[i]; });
      return raw;
    });
  }

  // A valid list from its JSON text, or null.
  function parse(text) {
    try {
      var c = JSON.parse(text);
      return valid(c) ? c : null;
    } catch (e) { return null; }
  }

  // The list is kept in IndexedDB as JSON text: it is too big for localStorage (≈5 M characters on
  // an LG TV, which favorites need too), and IndexedDB writes in the background. Never throws:
  // no IndexedDB, or a failing one, just means no remembered list.
  // key: what to keep; the channel list unless told otherwise.
  function idbCache(idb, key) {
    key = key || KEY;
    function open() {
      return new Promise(function (resolve, reject) {
        if (!idb) return reject(new Error('no IndexedDB'));
        var r = idb.open('livetv', 1);
        r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); };
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    }
    return {
      get: function () {
        return open().then(function (db) {
          return new Promise(function (resolve) {
            var g = db.transaction('kv', 'readonly').objectStore('kv').get(key);
            g.onsuccess = function () { db.close(); resolve(typeof g.result === 'string' ? g.result : null); };
            g.onerror = function () { db.close(); resolve(null); };
          });
        }).catch(function () { return null; });
      },
      put: function (text) {
        return open().then(function (db) {
          return new Promise(function (resolve) {
            var tx = db.transaction('kv', 'readwrite');
            tx.oncomplete = function () { db.close(); resolve(true); };
            tx.onerror = tx.onabort = function () { db.close(); resolve(false); };
            tx.objectStore('kv').put(text, key);
          });
        }).catch(function () { return false; });
      }
    };
  }

  function isStale(catalog, now, maxAgeMs) {
    var t = catalog && Date.parse(catalog.updated);
    return !t || now - t > maxAgeMs;
  }

  // Runs inside the worker: fetch, build, post the result back.
  function workerMain() {
    self.onmessage = function (e) {
      var d = e.data, raw = {}, left = d.files.length;
      d.files.forEach(function (f) {
        var x = new XMLHttpRequest();
        x.open('GET', d.api + f + '.json');
        x.timeout = 120000;
        x.onload = function () {
          try {
            if (x.status !== 200) throw new Error(f + '.json: HTTP ' + x.status);
            raw[f] = JSON.parse(x.responseText);
            if (--left === 0) postMessage({ result: self.App.catalogResult(self.App.buildCatalog(raw, { now: d.now }).catalog, d.minChannels) });
          } catch (err) { postMessage({ error: err.message }); }
        };
        x.onerror = x.ontimeout = function () { postMessage({ error: f + '.json: network error' }); };
        x.send();
      });
    };
  }

  function inWorker(o) {
    return new Promise(function (resolve, reject) {
      var src = o.worker.script + '\n;(' + workerMain.toString() + ')();';
      var url, w;
      var broken = function (why) { var err = new Error('worker: ' + why); err.workerFailed = true; return err; };
      try {
        url = o.worker.URL.createObjectURL(new o.worker.Blob([src], { type: 'text/javascript' }));
        w = new o.worker.Worker(url);
      } catch (e) { reject(broken(e.message || 'cannot start')); return; }
      var done = function (fn, v) { w.terminate(); o.worker.URL.revokeObjectURL(url); fn(v); };
      w.onmessage = function (m) { m.data.error ? done(reject, new Error(m.data.error)) : done(resolve, m.data.result); };
      w.onerror = function (e) { done(reject, broken(e.message || 'failed')); };
      w.postMessage({ api: o.api, files: FILES, now: o.now, minChannels: o.minChannels });
    });
  }

  // o = { api, load, minChannels, now?, worker?: { Worker, Blob, URL, script } }
  //   → Promise<{ json, channels, updated }>.
  // With `worker`, the heavy work happens off the screen's thread; without, right here.
  function build(o) {
    var now = o.now || new Date().toISOString();
    var here = function () { return build({ api: o.api, load: o.load, minChannels: o.minChannels, now: now }); };
    if (o.worker) {
      // A TV that cannot run the worker builds here instead; a bad list from iptv-org is final.
      return inWorker({ api: o.api, worker: o.worker, now: now, minChannels: o.minChannels })
        .catch(function (err) { if (err.workerFailed) return here(); throw err; });
    }
    return fetchRaw(o.load, o.api).then(function (raw) {
      return App.catalogResult(App.buildCatalog(raw, { now: now }).catalog, o.minChannels);
    });
  }

  App.CatalogSource = { FILES: FILES, fetchRaw: fetchRaw, parse: parse, idbCache: idbCache, isStale: isStale, build: build };
})(window.App = window.App || {});
