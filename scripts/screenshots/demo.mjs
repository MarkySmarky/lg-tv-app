// Invented channels, stations and pictures for the README's screenshots. Nothing here is a real
// broadcaster, and nothing is downloaded: every logo and picture is drawn here.

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Helvetica, Arial, sans-serif" font-weight="bold" text-anchor="middle">${body}</svg>`;

// A TV channel's logo: a mark and its name, as real ones are, filling its space.
const logo = (body) => svg(320, 180, body);
const word = (x, y, size, color, text, more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${more}>${text}</text>`;

// A radio station's logo: square, as stations' icons are.
const cover = (from, to, top, bottom) => svg(400, 400, `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`
  + `<rect width="400" height="400" fill="url(#g)"/><text x="200" y="196" font-size="84" fill="#fff">${top}</text><text x="200" y="272" font-size="52" letter-spacing="6" fill="#fff">${bottom}</text>`);

const CHANNELS = [
  ['news24', 'World News 24', ['news'], logo('<path fill="#c8102e" d="M42 34h236v78H42z"/>' + word(160, 97, 66, '#fff', '24', 'letter-spacing="2"')
    + word(160, 146, 25, '#1b1f2a', 'WORLD NEWS', 'letter-spacing="5"'))],
  ['fun', 'Cartoon Fun', ['kids'], logo('<g stroke="#2b2350" stroke-width="7" stroke-linejoin="round" paint-order="stroke">' + word(160, 78, 44, '#ffc93c', 'cartoon', 'transform="rotate(-5 160 78)"')
    + word(92, 150, 78, '#ff5d73', 'F', 'transform="rotate(-8 92 130)"') + word(160, 152, 78, '#38c6d9', 'U') + word(230, 150, 78, '#8ac926', 'N', 'transform="rotate(8 230 130)"') + '</g>')],
  ['docs', 'Nature Docs', ['documentary'], logo('<circle cx="80" cy="90" r="46" fill="#2f7d3b"/><path d="M58 112C54 74 78 62 106 62c2 30-12 54-48 50z" fill="#d9f2c4"/><path d="M52 122 96 74" stroke="#2f7d3b" stroke-width="5"/>'
    + '<g text-anchor="start" font-family="Georgia, serif">' + word(142, 86, 40, '#1f4d2b', 'Nature') + word(142, 124, 34, '#6b8f5b', 'Docs') + '</g>')],
  ['kids', 'Kids TV', ['kids'], logo('<circle cx="80" cy="82" r="40" fill="#f94144"/><circle cx="134" cy="82" r="40" fill="#f9a620"/><circle cx="188" cy="82" r="40" fill="#43aa8b"/><circle cx="242" cy="82" r="40" fill="#3f7fe0"/>'
    + ['k', 'i', 'd', 's'].map((c, i) => word(80 + i * 54, 99, 50, '#fff', c)).join('') + word(161, 156, 26, '#33415c', 'TV', 'letter-spacing="8"'))],
  ['music', 'Music Hits', ['music'], logo('<linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff3d81"/><stop offset="1" stop-color="#6a2cf5"/></linearGradient><rect x="34" y="42" width="96" height="96" rx="28" fill="url(#m)"/>'
    + '<g fill="#fff"><rect x="52" y="82" width="10" height="28" rx="5"/><rect x="69" y="64" width="10" height="52" rx="5"/><rect x="86" y="74" width="10" height="42" rx="5"/><rect x="103" y="88" width="10" height="18" rx="5"/></g>'
    + '<g text-anchor="start">' + word(146, 86, 40, '#221a33', 'music') + word(146, 126, 40, '#e0246e', 'hits') + '</g>')],
  ['sport', 'Kestrel Sport', ['sports'], logo('<path d="M44 60 276 36 262 84 58 100z" fill="#0b5cff"/><path d="M58 108 262 92 250 136 70 146z" fill="#101828"/><g font-style="italic">' + word(160, 86, 38, '#fff', 'KESTREL', 'letter-spacing="1" transform="rotate(-5 160 74)"')
    + word(160, 135, 34, '#c6ff3d', 'SPORT', 'letter-spacing="4" transform="rotate(-4 160 124)"') + '</g>')],
  ['travel', 'Travel TV', ['travel'], logo('<circle cx="160" cy="70" r="42" fill="none" stroke="#0e7490" stroke-width="8"/><path d="m178 52-9 27-27 9 9-27z" fill="#f97316"/>' + word(160, 152, 34, '#0b4f63', 'travel tv', 'letter-spacing="2"'))],
];

export const favorites = ['travel', 'news24', 'docs', 'music', 'fun'], recent = ['sport', 'kids', 'travel', 'music'];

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

// What plays: pictures rendered with blender/programmes.py, and what a channel lays over its picture.
const caption = (x, y, anchor, size, text, color = '#fff') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${color}">${text}</text>`;
export const programmes = {
  balloons: { picture: 'balloons.jpg', over: svg(1920, 1080, `<g opacity=".85">${caption(1830, 92, 'end', 34, 'travel tv')}</g>`) },
  sailing: { picture: 'sailing.jpg', over: svg(1920, 1080, `<g opacity=".95"><path d="M70 56h520v66H70z" fill="#101828"/><path d="M70 56h150v66H70z" fill="#0b5cff"/>${caption(145, 101, 'middle', 32, 'RACE 3')}${caption(250, 101, 'start', 32, 'Harbor Cup')}${caption(566, 101, 'end', 32, '14:32', '#c6ff3d')}`
    + ['Blue Heron', 'Red Tern', 'Black Swift'].map((boat, i) => `<path d="M70 ${126 + i * 50}h520v46H70z" fill="#101828" opacity=".72"/>${caption(100, 160 + i * 50, 'start', 28, i + 1, '#c6ff3d')}${caption(146, 160 + i * 50, 'start', 28, boat)}${caption(566, 160 + i * 50, 'end', 28, ['LEADER', '+0:08', '+0:15'][i])}`).join('') + '</g>') },
  concert: { picture: 'concert.jpg', over: svg(1920, 1080, `<g opacity=".9">${caption(1830, 92, 'end', 34, 'music hits')}<path d="M70 56h112v44H70z" fill="#e0246e"/>${caption(126, 88, 'middle', 28, 'LIVE')}</g>`) },
};
