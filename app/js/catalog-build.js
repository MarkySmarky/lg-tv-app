// Turns the raw iptv-org API files into the compact catalog the app uses. Runs on the TV (inside a
// background worker, see catalog-source.js) and in Node (scripts/build-catalog.mjs): one source.
// Every dropped stream/channel is counted in the report: nothing is skipped silently.
// Plain ES2017 and no DOM: it must also run in a Web Worker, where there is no `window`.
(function (App) {
  'use strict';

// Raise when the list's shape or order changes: TVs holding an older list rebuild it at launch.
const CATALOG_FORMAT = 3;
App.CATALOG_FORMAT = CATALOG_FORMAT;

const BAD_LOGO_FORMATS = new Set(['AVIF']); // not supported by the TV's Chromium 68 engine

function resolutionOf(quality) {
  const m = /^(\d+)/.exec(quality || '');
  return m ? Number(m[1]) : 0;
}

// The numbers Israeli cable/satellite viewers know (Yes / HOT); shown and typed on the remote.
const LINEUP_IL = {
  'Channel9.il': 9, 'Kan11.il': 11, 'Keshet12.il': 12, 'Channel13.il': 13, 'Now14.il': 14,
  'KanEducational.il': 23, 'Channel24.il': 24, 'Makan33.il': 33, 'KnessetChannel.il': 99,
};
const GROUPS_IL = ['news', 'sports', 'kids', 'movies'];
function groupIL(cats) {
  for (let i = 0; i < GROUPS_IL.length; i++) if (cats.indexOf(GROUPS_IL[i]) >= 0) return i;
  return GROUPS_IL.length;
}

// Higher is better. "Not 24/7" streams always rank last (often off-air).
// "Geo-blocked" is only a soft penalty: it often means "works inside the home country",
// which is exactly where people are often watching from. The app tries the next stream anyway.
function rankStream(stream) {
  const labels = stream.labels || [];
  let score = Math.min(resolutionOf(stream.quality), 2160);
  if (!labels.includes('Not 24/7')) score += 100000;
  if (labels.includes('Geo-blocked')) score -= 700;
  if (stream.url.startsWith('https:')) score += 500;
  return score;
}

function pickLogo(logos) {
  if (!logos || !logos.length) return '';
  const usable = logos.filter((l) => l.in_use && !BAD_LOGO_FORMATS.has(l.format));
  const channelLevel = usable.find((l) => !l.feed);
  const chosen = channelLevel || usable[0];
  return chosen ? chosen.url : '';
}

function bump(obj, key) {
  obj[key] = (obj[key] || 0) + 1;
}

function buildCatalog(raw, opts = {}) {
  const report = {
    streams: { total: raw.streams.length, kept: 0, dropped: {} },
    channels: { withStreams: 0, kept: 0, dropped: {} },
  };

  const channelsById = new Map(raw.channels.map((c) => [c.id, c]));
  const blocked = new Map(raw.blocklist.map((b) => [b.channel, b.reason]));

  // 1. Group usable streams by channel.
  const streamsByChannel = new Map();
  for (const s of raw.streams) {
    if (!s.channel) { bump(report.streams.dropped, 'no_channel'); continue; }
    if (!channelsById.has(s.channel)) { bump(report.streams.dropped, 'unknown_channel'); continue; }
    if (s.referrer || s.user_agent) { bump(report.streams.dropped, 'needs_headers'); continue; }
    if (!/^https?:\/\//.test(s.url)) { bump(report.streams.dropped, 'not_http'); continue; }
    if (!streamsByChannel.has(s.channel)) streamsByChannel.set(s.channel, []);
    streamsByChannel.get(s.channel).push(s);
  }
  report.channels.withStreams = streamsByChannel.size;

  // 2. Filter channels.
  const logosByChannel = new Map();
  for (const l of raw.logos) {
    if (!logosByChannel.has(l.channel)) logosByChannel.set(l.channel, []);
    logosByChannel.get(l.channel).push(l);
  }

  const out = [];
  for (const [id, streams] of streamsByChannel) {
    const ch = channelsById.get(id);
    let reason = null;
    if (ch.is_nsfw) reason = 'nsfw';
    else if (ch.closed) reason = 'closed';
    else if (blocked.has(id)) reason = 'blocklisted';
    if (reason) {
      bump(report.channels.dropped, reason);
      bump(report.streams.dropped, 'channel_' + reason);
      continue;
    }
    // Sort best-first; tie-break by original order (Array.prototype.sort is stable).
    const sorted = streams.slice().sort((a, b) => rankStream(b) - rankStream(a));
    const seen = new Set();
    const s = [];
    for (const st of sorted) {
      if (seen.has(st.url)) { bump(report.streams.dropped, 'duplicate_url'); continue; }
      seen.add(st.url);
      const entry = { u: st.url, q: st.quality || '' };
      const labels = st.labels || [];
      if (labels.includes('Geo-blocked')) entry.g = 1;   // the app explains a refusal as regional
      if (labels.includes('Not 24/7')) entry.n = 1;      // ...and a missing stream as off-air hours
      s.push(entry);
    }
    report.streams.kept += s.length;
    out.push({
      id,
      n: ch.name,
      c: ch.country,
      k: ch.categories || [],
      l: pickLogo(logosByChannel.get(id)),
      s,
    });
    if (ch.alt_names && ch.alt_names.length) out[out.length - 1].an = ch.alt_names;   // often the name in its own language
    if (LINEUP_IL[id]) out[out.length - 1].o = LINEUP_IL[id];
  }
  // Cable numbers first, then Israeli channels by type, then A-Z.
  const rank = (c) => c.o || 1000 + (c.c === 'IL' ? groupIL(c.k) : 99);
  out.sort((a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n));
  report.channels.kept = out.length;

  // 3. Countries/categories that actually have channels.
  const countryCount = {};
  const categoryCount = {};
  for (const c of out) {
    bump(countryCount, c.c);
    for (const k of c.k) bump(categoryCount, k);
  }
  const countries = raw.countries
    .filter((c) => countryCount[c.code])
    .map((c) => ({ code: c.code, name: c.name, flag: c.flag, count: countryCount[c.code] }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const categories = raw.categories
    .filter((c) => categoryCount[c.id])
    .map((c) => ({ id: c.id, name: c.name, count: categoryCount[c.id] }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    catalog: {
      v: CATALOG_FORMAT,
      updated: opts.now || new Date().toISOString(),
      countries,
      categories,
      channels: out,
    },
    report,
  };
}

  // The list as JSON text, refusing a suspiciously small one (iptv-org having a bad moment).
  function catalogResult(catalog, minChannels) {
    var n = catalog.channels.length;
    if (n < minChannels) throw new Error('got only ' + n + ' channels; keeping the current list');
    return { json: JSON.stringify(catalog), channels: n, updated: catalog.updated };
  }

  App.buildCatalog = buildCatalog;
  App.catalogResult = catalogResult;
  App.rankStream = rankStream;
})((typeof window !== 'undefined' ? window : self).App = (typeof window !== 'undefined' ? window : self).App || {});
