// What's on now: the free Israeli TV guide at freetv.tv (the source iptv-org/epg uses), fetched by
// the TV itself. Nothing is stored or hosted by us. A channel without a guide, or a failed fetch,
// simply shows no programme line.
(function (App) {
  'use strict';
  // iptv-org channel id -> freetv.tv live id (from iptv-org/epg sites/freetv.tv).
  var FREETV = {
    'Kan11.il': 3370462, 'Keshet12.il': 3340020, 'Channel13.il': 3328044, 'Now14.il': 3457869,
    'KanEducational.il': 3370497, 'Makan33.il': 3371021, 'KnessetChannel.il': 3362990
  };
  var HOUR = 3600000, FRESH_MS = 30 * 60000, WAIT_MS = 10000;
  var cache = {}; // id -> { at, list }

  function stamp(ms) { // 2026-12-21T02:00+0000: the only time form the API accepts
    return encodeURIComponent(new Date(ms).toISOString().slice(0, 16) + '+0000');
  }

  function guideUrl(id, now) {
    var live = FREETV[id];
    if (!live) return null;
    var from = Math.floor(now / HOUR) * HOUR - 6 * HOUR;
    return 'https://web.freetv.tv/api/products/lives/programmes?liveId[]=' + live +
      '&since=' + stamp(from) + '&till=' + stamp(from + 18 * HOUR) + '&lang=HEB&platform=BROWSER';
  }

  // { now, next, progress 0..1, list, at: now's place in list } or null when nothing is on air in the list.
  function nowNext(list, now) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      var p = list[i], a = Date.parse(p.since), b = Date.parse(p.till);
      if (a <= now && now < b && p.title) {
        return { now: p, next: list[i + 1] || null, progress: (now - a) / (b - a), list: list, at: i };
      }
    }
    return null;
  }

  // cb(nowNext result or null), at most once; cached for half an hour per channel.
  function lookup(id, cb) {
    var now = Date.now(), c = cache[id], url = guideUrl(id, now);
    if (!url) return cb(null);
    if (c && now - c.at < FRESH_MS) return cb(nowNext(c.list, now));
    fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (list) {
        list.sort(function (x, y) { return Date.parse(x.since) - Date.parse(y.since); });
        cache[id] = { at: now, list: list };
        cb(nowNext(list, Date.now()));
      })
      .catch(function () { cb(null); });
  }

  // Gets the guides of these channels, for find(). cb() once: when all answered or failed, or after a while.
  function load(ids, cb) {
    var left = ids.length;
    function done() { if (cb) cb(); cb = null; }
    setTimeout(done, left ? WAIT_MS : 0);
    ids.forEach(function (id) { App.Epg.lookup(id, function () { if (--left === 0) setTimeout(done, 0); }); });
  }

  // Shows on now or later with this in the title, in the guides loaded so far: [{ id, p }], the first on
  // each channel, the soonest first.
  function find(query, now) {
    var q = query.trim().toLowerCase(), out = [];
    for (var id in cache) {
      var p = q && cache[id].list.filter(function (x) { return x.title && Date.parse(x.till) > now && x.title.toLowerCase().indexOf(q) >= 0; })[0];
      if (p) out.push({ id: id, p: p });
    }
    return out.sort(function (a, b) { return Date.parse(a.p.since) - Date.parse(b.p.since); });
  }

  // The programme's artwork, scaled by the guide's image server; null when it has none.
  function picture(p, w, h) {
    var wide = p.images && p.images['16x9'], url = wide && wide[0] && wide[0].templateUrl;
    if (!/^\/\//.test(url || '')) return null;
    return 'https:' + url.replace(/\{width:\d+\}/, w).replace(/\{height:\d+\}/, h);
  }

  function clock(iso) { return App.Format.clock(new Date(iso), App.Epg.h12); } // h12: the Settings choice

  App.Epg = { clock: clock, ids: FREETV, guideUrl: guideUrl, nowNext: nowNext, picture: picture, lookup: lookup, load: load, find: find };
})(window.App = window.App || {});
