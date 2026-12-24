// Turns Radio Browser's stations for one country into a list shaped like the TV one (catalog-build.js),
// so lists, search and the player work with both. Every dropped station is counted in the report.
(function (App) {
  'use strict';
  App.RADIO_FORMAT = 2;   // raise when the list's shape or its rules change: TVs holding an older one fetch it again

  // Tags are free text, so a genre is a set of whole words. Many stations match none.
  var GENRES = [
    ['news', 'News and talk', /\b(news|talk|information|noticias|nachrichten)\b/],
    ['pop', 'Pop and hits', /\b(pop|hits?|top 40|charts|adult contemporary)\b/],
    ['oldies', 'Oldies', /\b(oldies|disco|classic hits|(19)?[5-9]0s)\b/],
    ['rock', 'Rock', /\b(rock|metal|indie|alternative|punk)\b/],
    ['dance', 'Dance', /\b(dance|house|techno|trance|electronic|edm|club)\b/],
    ['classical', 'Classical', /\b(classical|klassik|opera)\b/],
    ['jazz', 'Jazz and soul', /\b(jazz|blues|soul|funk|lounge|chillout|ambient)\b/],
    ['religious', 'Religious', /\b(christian|catholic|gospel|religious|islam|quran|jewish|bible)\b/],
    ['sports', 'Sports', /\b(sports?|football)\b/]
  ];

  App.radioGenres = {};   // id → name
  GENRES.forEach(function (g) { App.radioGenres[g[0]] = g[1]; });

  function dropReason(st) {
    if (st.lastcheckok !== 1) return 'broken';
    if (!/^https?:\/\//.test(st.url_resolved || '')) return 'not_http';
    if (/H\.264/.test(st.codec)) return 'video';
    if (!st.hls && !/^(MP3|AAC\+?)$/.test(st.codec)) return 'format';
    if (/\b(porn|xxx|erotic|sex|nsfw)\b/i.test(st.tags + ' ' + st.name)) return 'adult';
    return '';
  }

  // Two addresses with the same key are the same stream: with or without https, or with a visitor's own
  // query. Where the path names no station ("/listen?id=2"), the query is what tells them apart.
  function streamKey(url) {
    var u = url.replace(/^https?:\/\//, '').replace(/#.*$/, '').toLowerCase(), path = u.replace(/[?;].*$/, ''), last = path.split('/').slice(1).pop() || '';
    if (/\.streamtheworld\.com\//.test(path)) return 'stw/' + last.replace(/\.\w+$/, '');   // a numbered server for each visitor
    var bynet = /\.bynetcdn\.com\/(?:redirector\/[^\/]+\/)?([^\/]+?)(?:_mp3|\/ice-live)$/.exec(path);
    if (bynet) return 'bynet/' + bynet[1];   // one station on several servers, by its name
    return /^(listen|stream|live|play|)$|\.php$/.test(last) ? u : path;
  }
  // The same name on the same website, apart from words about the sound's quality.
  function siteKey(st) {
    var site = (st.homepage || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    var name = st.name.toLowerCase().replace(/\b(\d+ ?k(bps)?|mp3|aac|hls|hd|hq|live|stream)\b/g, '').replace(/[\s!-\/:-@\[-`{-~]+/g, '');
    return site && name ? site + ' ' + name : '';
  }
  function cleanName(name) {
    var n = name.replace(/\s+/g, ' ').trim();
    return (n.replace(/^[\s!-\/:-@\[-`{-~]+/, '') || n).slice(0, 80);
  }

  // stations: most played first. o = { now, code, name, flag }: the country. → { catalog, report }
  App.buildRadio = function (stations, o) {
    var report = { total: stations.length, kept: 0, merged: 0, dropped: {} }, out = [], seen = {}, count = {};
    stations.forEach(function (st) {
      var reason = dropReason(st);
      if (reason) { report.dropped[reason] = (report.dropped[reason] || 0) + 1; return; }
      var id = 'rb:' + st.stationuuid, source = { u: st.url_resolved, q: st.bitrate ? st.bitrate + ' kbps' : '' };
      var keys = [streamKey(source.u), siteKey(st)].filter(Boolean);
      var ch = seen[keys[0]] || seen[keys[1]];
      if (ch) {
        if (!ch.s.some(function (s) { return s.u === source.u; })) ch.s.push(source);
        ch.l = ch.l || st.favicon || '';
        (ch.a = ch.a || []).push(id);
        report.merged++;
      } else {
        var tags = (st.tags || '').toLowerCase();
        ch = { id: id, r: 1, n: cleanName(st.name), c: o.code, k: GENRES.filter(function (g) { return g[2].test(tags); }).map(function (g) { return g[0]; }), l: st.favicon || '', s: [source] };
        ch.k.forEach(function (k) { count[k] = (count[k] || 0) + 1; });
        out.push(ch);
      }
      keys.forEach(function (k) { seen[k] = seen[k] || ch; });
    });
    report.kept = out.length;
    return { report: report, catalog: {
      v: App.RADIO_FORMAT, updated: o.now, channels: out,
      countries: [{ code: o.code, name: o.name, flag: o.flag || '', count: out.length }],
      categories: GENRES.filter(function (g) { return count[g[0]]; }).map(function (g) { return { id: g[0], name: g[1], count: count[g[0]] }; })
    } };
  };
})(window.App = window.App || {});
