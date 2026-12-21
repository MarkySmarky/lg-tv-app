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
  var HOUR = 3600000, FRESH_MS = 30 * 60000;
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

  // { now, next, progress 0..1 } or null when nothing is on air in the list.
  function nowNext(list, now) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      var p = list[i], a = Date.parse(p.since), b = Date.parse(p.till);
      if (a <= now && now < b && p.title) {
        return { now: p, next: list[i + 1] || null, progress: (now - a) / (b - a) };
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

  function clock(iso) { // local time, 21:30
    var d = new Date(iso);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  App.Epg = { clock: clock, ids: FREETV, guideUrl: guideUrl, nowNext: nowNext, lookup: lookup };
})(window.App = window.App || {});
