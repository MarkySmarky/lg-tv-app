// Invented channels, stations and pictures for the README's screenshots. Nothing here is a real
// broadcaster, and nothing is downloaded: every logo and picture is drawn here.

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Helvetica, Arial, sans-serif" font-weight="bold" text-anchor="middle">${body}</svg>`;

// A TV logo: a coloured badge with one or two lines of type.
const badge = (color, small, big) => svg(320, 180, `<rect x="30" y="35" width="260" height="110" rx="16" fill="${color}"/>`
  + (small ? `<text x="160" y="72" font-size="22" letter-spacing="3" fill="#fff">${small}</text><text x="160" y="122" font-size="48" fill="#fff">${big}</text>`
    : `<text x="160" y="107" font-size="46" fill="#fff">${big}</text>`));

// A radio station's logo: square, as stations' icons are.
const cover = (from, to, top, bottom) => svg(400, 400, `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`
  + `<rect width="400" height="400" fill="url(#g)"/><text x="200" y="196" font-size="84" fill="#fff">${top}</text><text x="200" y="272" font-size="52" letter-spacing="6" fill="#fff">${bottom}</text>`);

const CHANNELS = [
  ['news24', 'World News 24', ['news'], badge('#b91c1c', 'WORLD', 'NEWS 24')],
  ['fun', 'Cartoon Fun', ['kids'], badge('#4f7fe0', 'CARTOON', 'FUN')],
  ['docs', 'Nature Docs', ['documentary'], badge('#3f8a2e', 'NATURE', 'DOCS')],
  ['kids', 'Kids TV', ['kids'], badge('#f59e0b', '', 'KIDS TV')],
  ['music', 'Music Hits', ['music'], badge('#be185d', 'MUSIC', 'HITS')],
  ['sport', 'Sport 1', ['sports'], badge('#166534', '', 'SPORT 1')],
  ['travel', 'Travel TV', ['travel'], badge('#0e7490', 'TRAVEL', 'TV')],
];

const STATIONS = [
  ['Harbor FM', 'pop', cover('#0f766e', '#22d3ee', '98', 'HARBOR')],
  ['Blue Room Jazz', 'jazz', cover('#1e3a8a', '#7c3aed', 'BLUE', 'ROOM')],
  ['City News Radio', 'news', cover('#7f1d1d', '#ef4444', 'CITY', 'NEWS')],
  ['Rock Tower', 'rock', cover('#111827', '#6b7280', 'ROCK', 'TOWER')],
  ['Sunny Oldies', 'oldies', cover('#c2410c', '#facc15', '70s', 'SUNNY')],
  ['Night Signal', 'dance', cover('#4c1d95', '#db2777', 'NIGHT', 'SIGNAL')],
  ['Classic Hall', 'classical', cover('#713f12', '#d6b36a', 'CLASSIC', 'HALL')],
  ['Matchday Live', 'sports', cover('#14532d', '#84cc16', 'MATCH', 'DAY')],
];

const slug = (name) => name.toLowerCase().replace(/\W/g, '-');

// Served to the app instead of real logos, flags and streams.
export const images = Object.assign(
  Object.fromEntries(CHANNELS.map(([id, , , art]) => [`${id}.svg`, art])),
  Object.fromEntries(STATIONS.map(([name, , art]) => [`${slug(name)}.svg`, art])),
);
export const flag = svg(160, 96, '<rect width="160" height="32" fill="#000"/><rect y="32" width="160" height="32" fill="#d00"/><rect y="64" width="160" height="32" fill="#fc0"/>');

export const catalog = {
  updated: '2026-01-01T00:00:00Z',
  countries: [{ code: 'DE', name: 'Germany', flag: '', count: CHANNELS.length }],
  categories: [...new Set(CHANNELS.map((c) => c[2][0]))].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), count: CHANNELS.filter((c) => c[2][0] === id).length })),
  channels: CHANNELS.map(([id, n, k], i) => ({ id, n, o: i + 1, c: 'DE', k, l: `https://img.demo/${id}.svg`, s: [{ u: `https://s/${id}-ok.m3u8`, q: 'HD' }] })),
};

export const stations = STATIONS.map(([name, tags]) => ({ stationuuid: slug(name), name, tags, url_resolved: `https://s/${slug(name)}-ok.mp3`,
  homepage: '', favicon: `https://img.demo/${slug(name)}.svg`, countrycode: 'DE', codec: 'MP3', bitrate: 128, hls: 0, lastcheckok: 1 }));

// What "plays": a newsroom, drawn.
export const picture = svg(1920, 1080, `<rect width="1920" height="1080" fill="#123a78"/>
  <g fill="none" stroke="#3b6fc0" stroke-width="4" opacity=".7"><circle cx="1500" cy="380" r="270"/><ellipse cx="1500" cy="380" rx="120" ry="270"/><path d="M1230 380h540M1270 250h460M1270 510h460"/></g>
  <circle cx="860" cy="400" r="120" fill="#e8b08c"/><path d="M740 390q0-140 120-140t120 140q-40-70-120-70t-120 70" fill="#4a2c1a"/>
  <circle cx="815" cy="400" r="10" fill="#222"/><circle cx="905" cy="400" r="10" fill="#222"/><path d="M815 455q45 35 90 0" fill="none" stroke="#7a3b2a" stroke-width="10" stroke-linecap="round"/>
  <path d="M620 760q30-220 240-220t240 220" fill="#1f2937"/><path d="M820 545l40 130 40-130z" fill="#fff"/>
  <path d="M300 760h1320l90 320H210z" fill="#dbe4f0"/>
  <path fill="#b91c1c" d="M0 640h1920v100H0z"/><path fill="#7f1d1d" d="M0 640h300v100H0z"/>
  <g fill="#fff" font-size="46"><text x="150" y="707">LIVE</text><text x="340" y="707" text-anchor="start">Morning headlines from around the world</text></g>`);
