// The design gate: every screen, in every state, works in all seven themes. It fails when
//  - a screen (App.Screens) or a coloured rule (styles.css, themes.css) is shown by no state below,
//  - a text can't be read on what is really behind it, or the focus can't be seen.
// Added a screen or a style? Add a state to STATES that shows it. The measuring is in design-probe.mjs.
import sharp from 'sharp';
import { test, expect, press, catalog, station } from './fixtures.mjs';
import { probe } from './design-probe.mjs';

const NOW = new Date('2026-12-23T18:21:00Z');
const svg = (w, h, fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`;
const LOGO = 'data:image/svg+xml,' + encodeURIComponent(svg(200, 80, '#0a6cff'));
const SQUARE = 'data:image/svg+xml,' + encodeURIComponent(svg(300, 300, '#0a6cff'));
const WITH_LOGO = ['kan.il', 'f24.fr', 'erste.de', 'tv.br'], WITH_FLAG = ['il', 'fr'];   // the others show what stands in for them
const LIST = { ...catalog, channels: catalog.channels.map((c) => ({ ...c, l: WITH_LOGO.includes(c.id) ? LOGO : '' })) };

// What the TV remembers when the app starts.
const USED = {
  favorites: ['kan.il', 'f24.fr', 'geo.de'], recent: ['i24.il', 'tv.br'], pins: [{ type: 'country', id: 'IL' }, { type: 'category', id: 'news' }],
  failed: { 'tv.br': { at: NOW.getTime(), why: 'gone' }, 'gone.il': { at: NOW.getTime(), why: 'gone' } },
  settings: { autoPinned: 'IL', barSeconds: 10 },
};
// A radio country: enough stations for "See all", with and without a logo.
const STATIONS = Array.from({ length: 11 }, (_, i) => station('Station ' + (i + 1), { tags: i % 2 ? 'news' : 'jazz', favicon: i === 1 ? '' : SQUARE }));
const RADIO = STATIONS.slice(0, 3).map((s, i) => ({ id: 'rb:' + s.name, r: 1, n: s.name, c: 'IL', k: ['jazz'], l: s.favicon, s: [{ u: s.url_resolved, q: '' }], fav: i < 2 }));
const hiding = (...rows) => ({ ...USED, home: { order: [], hidden: rows } });

// ----- how to reach things -----
const keys = (...k) => (page) => press(page, ...k);
const section = (name) => (page) => page.evaluate((n) => App.ctx.goSection(n), name);
const list = (type, id) => (page) => page.evaluate(([t, i]) => App.ctx.openList(t, i), [type, id]);
const watch = (id) => (page) => page.evaluate((i) => {
  const all = App.ctx.catalog.data.channels;
  App.ctx.play(all, all.findIndex((c) => c.id === i), null, 'All');
}, id);
const toast = (text) => (page) => page.evaluate((t) => App.UI.toast(t), text);
const type = (text, shows) => async (page) => {
  await page.locator('.search-input').fill(text);
  await expect(page.locator('.screen:visible .side.on')).toHaveText(shows);
};

// Once the country's stations are here; the first three are favorites and lately played.
const radio = async (page) => {
  await page.evaluate((mine) => App.ctx.radio.load('IL').then((cat) => {
    const all = cat.data.channels;
    mine.forEach((m, i) => {
      const ch = all.find((c) => c.n === m.n);
      if (m.fav && !App.ctx.store.isFav(ch.id)) App.ctx.store.toggleFav(ch);
      if (i === 2) App.ctx.store.addRecent(ch);
    });
  }), RADIO);
  await section('radio')(page);
  await expect(page.locator('.home .tile.more').filter({ visible: true })).toHaveCount(1);
};
const stations = async (page) => { await radio(page); await press(page, 'ArrowDown', ...Array(8).fill('ArrowRight'), 'Enter'); };
const listen = (i, thenDo) => async (page) => {
  await radio(page);
  await page.evaluate((n) => { const l = App.ctx.radio.current.data.channels; App.ctx.play(l, n); }, i);
  if (thenDo) await thenDo(page);
};
// The radio plays on, and Home is back.
const behind = (i) => async (page) => {
  await radio(page);
  await page.evaluate((n) => App.ctx.bar.take(App.ctx.radio.current.data.channels, n, true), i);
  await section('home')(page);
};

// THE LIST: every screen in every state, in the order they are visited.
//   start: open the app anew with this remembered (without it, a state carries on from the one above)
//   stream: what the channels do from here on, list: what the channel list does, and radio: what Radio Browser does
//   go: how to get there; ready: something that is on the page once it is there
const STATES = [
  { name: 'Splash, loading', start: null, list: 'hangs', ready: '#splash' },
  { name: 'Splash, no connection', start: null, list: 'fails', ready: '#splash.waiting' },

  { name: 'Home, first run', start: null },
  { name: 'Home, first run, See all', go: keys('ArrowRight', 'ArrowRight', 'ArrowRight'), ready: '.tile.action.focused' },
  { name: 'Home, every row hidden', start: hiding('favorites', 'recent', 'browse') },
  { name: 'Home, a favorite in Recent', start: { ...hiding('favorites'), recent: ['kan.il', 'i24.il'] } },
  { name: 'Home, no logo and no flag', start: { ...USED, recent: ['gone.il', 'tv.br'], pins: [{ type: 'country', id: 'DE' }] }, ready: '.failed .art:not(.has-logo)' },
  { name: 'Home', start: USED },
  { name: 'Home, in Recent', go: keys('ArrowDown') },
  { name: 'Home, in Browse', go: keys('ArrowDown') },
  { name: 'Home, editing rows', go: keys('b'), ready: '.row.editing' },
  { name: 'The Screen, playing', start: { ...USED, settings: { ...USED.settings, theme: 'signal' } }, stream: { type: 'playing' }, ready: '.stage .focused' },
  { name: 'The Screen, on a link', go: keys('ArrowDown'), ready: '.stage-links .focused' },
  { name: 'Menu, on the open section', start: USED, go: keys('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'), ready: '.menu.open' },
  { name: 'Menu, on another section', go: keys('ArrowDown') },

  { name: 'List, before the preview', start: USED, stream: { type: 'idle' }, go: list('category', 'news'), ready: '.pstate.idle' },
  { name: 'List, on a button', go: keys('ArrowUp'), ready: '.button.focused' },
  { name: 'List, tuning', start: USED, stream: { type: 'tuning' }, go: list('category', 'news'), ready: '.pstate.tuning' },
  { name: 'List, playing', start: USED, stream: { type: 'playing' }, go: list('country', 'IL'), ready: '.pstate.playing' },
  { name: 'List, buffering', start: USED, stream: { type: 'buffering', note: 'Buffering…' }, go: list('country', 'FR'), ready: '.pstate.buffering' },
  { name: 'List, off-air', start: USED, stream: { type: 'offair', reason: 'gone' }, go: list('country', 'IL'), ready: '.pstate.offair' },
  { name: 'Favorites', stream: { type: 'playing' }, go: section('favorites'), ready: '.pstate.playing' },

  { name: 'Favorites, empty', start: null, go: section('favorites'), ready: '.guide.bare .empty' },
  { name: 'Countries', start: USED, go: section('countries'), ready: '.mine .focused' },
  { name: 'Countries, in A–Z', go: keys('ArrowDown'), ready: '.az .on' },
  { name: 'Countries, on a pinned one', go: keys('ArrowRight', 'ArrowRight', 'ArrowRight') },
  { name: 'Countries, choosing yours', go: (page) => page.evaluate(() => App.ctx.openCountries(() => {})) },
  { name: 'Categories', go: section('categories'), ready: '.tile.category.focused' },
  { name: 'Categories, on a pinned one', go: keys('ArrowRight') },
  { name: 'Categories, picking a country', go: keys('ArrowUp'), ready: '.picker.focused' },

  { name: 'Search, empty', stream: { type: 'playing' }, go: section('search'), ready: '.search-input.focused' },
  { name: 'Search, no results', go: type('zzz', 'TV · 0') },
  { name: 'Search, results', go: type('n', /TV · [1-9]/), ready: '.search .found .tile.category' },
  { name: 'Search, on a country', go: keys('ArrowDown'), ready: '.found .tile.country.focused' },
  { name: 'Search, on a category', go: keys(...Array(2).fill('ArrowRight')), ready: '.found .tile.category.focused' },
  { name: 'Search, on a channel', go: keys('ArrowDown'), ready: '.search.in-list .pstate.playing' },

  { name: 'Settings', go: section('settings'), ready: '.setting.focused' },
  { name: 'Settings, end', go: keys(...Array(30).fill('ArrowDown')) },
  { name: 'Settings, 12-hour clock', go: keys(...Array(5).fill('ArrowUp'), 'Enter'), ready: '#clock small' },
  { name: 'Legal', go: (page) => page.evaluate(() => App.ctx.openLegal()), ready: '.legal p' },
  { name: 'Theme', go: (page) => page.evaluate(() => App.ctx.openThemes()), ready: '.themes-screen .badge' },
  { name: 'Theme, on another one', go: keys('ArrowRight') },
  { name: 'Toast', go: toast('Added Kan 11 to Favorites'), ready: '#toast.show' },

  { name: 'Player, tuning', start: USED, stream: { type: 'tuning' }, go: watch('kan.il'), ready: '.state.tuning' },
  { name: 'Player, bar while tuning', go: keys('ArrowUp'), ready: '.strip .spinner' },
  { name: 'Player, tuning without a logo', start: USED, stream: { type: 'tuning', source: 2 }, go: watch('i24.il'), ready: '.state.tuning' },
  { name: 'Player, off-air', start: USED, stream: { type: 'offair', reason: 'geo' }, go: watch('geo.de'), ready: '.obtn.focused' },
  { name: 'Player, off-air, next button', go: keys('ArrowRight') },
  { name: 'Player, off-air with a logo', start: USED, stream: { type: 'offair', reason: 'down' }, go: watch('kan.il'), ready: '.obtn.focused' },
  { name: 'Player, buffering', start: USED, stream: { type: 'buffering', note: 'Buffering…' }, go: watch('kan.il'), ready: '.buffer-badge' },
  { name: 'Player, bar with a 12-hour time', start: USED, stream: { type: 'playing' }, go: async (page) => { await watch('i24.il')(page); await page.evaluate(() => App.ctx.store.setSetting('h12', true)); await press(page, 'ArrowUp'); }, ready: '.sclock small' },
  { name: 'Player, bar with programmes', start: USED, stream: { type: 'playing' }, go: async (page) => { await watch('kan.il')(page); await press(page, 'ArrowUp'); }, ready: '.scard.now' },
  { name: 'Player, bar on another channel', go: keys('ArrowRight') },
  { name: 'Player, toast', go: async (page) => { await press(page, 'Escape'); await toast('No channel 7 in this list')(page); }, ready: '#toast.show' },

  { name: 'Radio, loading', start: USED, radio: 'hangs', go: section('radio'), ready: '.tile.wide .loadbar' },
  { name: 'Radio, a country loading', go: (page) => page.evaluate(() => App.ctx.show(new App.Screens.Stations(App.ctx, App.ctx.catalog.countryByCode.FR))), ready: '.waiting .loadbar' },
  { name: 'Radio, no connection', start: USED, radio: 'fails', go: section('radio'), ready: '.tile.wide.focused' },
  { name: 'Radio', start: USED, stream: { type: 'playing' }, go: radio, ready: '.tile.card.focused .badge' },
  { name: 'Radio, in the country', go: keys('ArrowDown') },
  { name: 'Radio, in Countries', go: keys('ArrowDown'), ready: '.tile.round.focused' },
  { name: 'Home with a station', go: section('home') },
  { name: 'Home, radio playing', start: USED, stream: { type: 'playing' }, go: behind(0), ready: '#radiobar.playing' },
  { name: 'Home, on the station', go: keys('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowLeft'), ready: '.rb-open.focused' },
  { name: 'Home, on the player\'s button', go: keys('ArrowRight'), ready: '.rb-prev.focused' },
  { name: 'Home, radio connecting', stream: { type: 'tuning' }, go: behind(1), ready: '#radiobar.tuning' },
  { name: 'Home, radio stopped', go: (page) => page.evaluate(() => App.ctx.bar.stop()), ready: '#radiobar.stopped' },
  { name: 'Home, on the stopped station', go: keys('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowLeft'), ready: '.stopped .rb-open.focused' },
  { name: 'Home, the station went off-air', stream: { type: 'offair', reason: 'gone' }, go: behind(0), ready: '#radiobar.gone' },
  { name: 'Menu with a station', stream: { type: 'playing' }, go: async (page) => { await behind(0)(page); await press(page, 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', ...Array(8).fill('ArrowUp')); }, ready: '.menu.open .onair.focused' },
  { name: 'List while the radio plays', start: USED, stream: { type: 'playing' }, go: async (page) => { await behind(0)(page); await list('country', 'IL')(page); }, ready: '.pstate.idle .note' },
  { name: 'The Screen, radio playing', start: { ...USED, settings: { ...USED.settings, theme: 'signal' } }, stream: { type: 'playing' }, go: behind(0), ready: '#radiobar.on-stage.playing' },
  { name: 'The Screen, on the player', go: keys('ArrowUp'), ready: '.rb-play.focused' },
  { name: 'The Screen, radio stopped', go: keys('Enter'), ready: '#radiobar.on-stage.stopped' },
  { name: 'Radio, every country', start: USED, stream: { type: 'playing' }, go: async (page) => { await radio(page); await press(page, 'ArrowDown', 'ArrowDown', ...Array(6).fill('ArrowRight'), 'Enter'); }, ready: '.countries-screen .focused' },
  { name: 'Stations, playing', start: USED, stream: { type: 'playing' }, go: stations, ready: '.dial .dlogo.p0' },
  { name: 'Stations, a favorite further on', go: keys('ArrowRight', 'ArrowRight', 'ArrowRight', 'y'), ready: '.dname .icon' },
  { name: 'Stations, on the genres', go: keys('ArrowUp'), ready: '.bands.active' },
  { name: 'Stations, connecting', start: USED, stream: { type: 'tuning' }, go: stations, ready: '.dial.tuning' },
  { name: 'Stations, off-air', start: USED, stream: { type: 'offair', reason: 'gone' }, go: stations, ready: '.dlogo.failed' },
  { name: 'Stations, while another plays', start: USED, stream: { type: 'playing' }, go: async (page) => { await behind(0)(page); await page.evaluate(() => App.ctx.show(new App.Screens.Dial(App.stationsCtx(App.ctx, App.ctx.radio.current), { country: 'IL' }))); await press(page, 'ArrowRight'); }, ready: '.dial .dsub' },
  { name: 'Stations, a flag that does not come', go: async (page) => { await listen(0)(page); await page.evaluate(() => document.querySelector('.dname .flag').onerror()); }, ready: '.flag-name' },
  { name: 'Favorites with stations', stream: { type: 'playing' }, go: async (page) => { await section('favorites')(page); await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown'); }, ready: '.pstate.radio' },
  { name: 'Search, a show', stream: { type: 'playing' }, go: async (page) => { await section('search')(page); await type('evening', 'TV · 1')(page); await press(page, 'ArrowDown'); }, ready: '.grow.focused .found-show' },
  { name: 'Search, radio', stream: { type: 'playing' }, go: async (page) => { await radio(page); await section('search')(page); await type('a', /Radio in Israel · 11/)(page); await press(page, 'ArrowDown'); }, ready: '.side.on' },
  { name: 'Search, a side without results', go: async (page) => { await type('zzz', /Radio in Israel · 0/)(page); await press(page, 'ArrowUp', 'ArrowDown'); }, ready: '.side.focused' },
  { name: 'Stations, none to show', start: USED, go: async (page) => { await radio(page); await page.evaluate(() => { const s = App.ctx.store; s.setChoice('offAir', 'hide'); App.ctx.radio.current.data.channels.forEach((c) => s.markFailed(c.id, 'gone')); }); await page.evaluate(() => App.ctx.show(new App.Screens.Dial(App.stationsCtx(App.ctx, App.ctx.radio.current), { country: 'IL' }))); }, ready: '.dial.bare .dname' },
  { name: 'A station from the page, connecting', start: USED, stream: { type: 'tuning' }, go: listen(0), ready: '.dial.tuning' },
  { name: 'A station from the page, on air', start: USED, stream: { type: 'playing' }, go: listen(0), ready: '.dial.onair' },
  { name: 'A station from the page, stopped', go: keys('Enter'), ready: '.dial:not(.onair) .dsub' },
  { name: 'A station without a logo, buffering', start: USED, stream: { type: 'buffering', note: 'Buffering…' }, go: listen(1), ready: '.dial .dlogo.p0 .initials .icon' },
  { name: 'A station that is off-air', start: USED, stream: { type: 'offair', reason: 'gone' }, go: listen(0), ready: '.dlogo.failed' },
  { name: 'Stations, resting', start: USED, stream: { type: 'playing' }, go: listen(0, async (page) => { await page.evaluate(() => { App.config.restAfter = 1; }); await press(page, 'ArrowDown'); }), ready: '.rest-cover .rname' },
];

// Coloured selectors no state can show, and why. One that gets shown, or is gone, must leave this list.
const EXCEPTIONS = {
  '.ring-from': 'a gradient stop is not a box, so it cannot be hit; the frame shows in "The Screen, playing"',
  '.ring-to': 'the same',
};

// Opens states, measures them, and says what is wrong.
class Gate {
  constructor({ states = STATES, exceptions = EXCEPTIONS } = {}) {
    Object.assign(this, { states, exceptions, low: new Map(), blank: [], covered: new Set(), shown: new Set(), measured: 0, texts: 0, focused: 0 });
  }

  async walk(page) {
    let channels = 'comes', radioIs = 'comes';
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(probe);
    await page.route('**/data/catalog.json', (r) => channels === 'hangs' ? null : channels === 'fails' ? r.abort() : r.fulfill({ json: LIST }));
    await page.route(/radio-browser\.info/, (r) => {
      const url = r.request().url(), headers = { 'Access-Control-Allow-Origin': '*' };
      if (radioIs === 'hangs') return null;
      if (radioIs === 'fails') return r.abort();
      return r.fulfill({ headers, json: url.endsWith('/servers') ? [{ name: 'a1.api.radio-browser.info' }] : !url.includes('/countries?') ? STATIONS
        : [['IL', 'Israel'], ['FR', 'France'], ['DE', 'Germany']].map(([iso, name]) => ({ iso_3166_1: iso, name, stationcount: 11 })) });
    });
    await page.route('https://flagcdn.com/**', (r) => WITH_FLAG.includes(/(\w+)\.png/.exec(r.request().url())[1])
      ? r.fulfill({ contentType: 'image/svg+xml', body: svg(160, 107, '#ffffff') }) : r.abort());
    await page.route('https://pictures.test/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg(360, 202, '#ffffff') }));
    for (const s of this.states) {
      await test.step(s.name, async () => {
        if (s.start !== undefined) {
          channels = s.list || 'comes';
          radioIs = s.radio || 'comes';
          await page.addInitScript((saved) => { localStorage.setItem('livetv.v1', JSON.stringify(saved || {})); }, s.start);   // the last one added wins
          await page.goto('/');
          if (!s.list) { await expect(page.locator('.home .focused')).toHaveCount(1); await page.evaluate(prepare, NOW.getTime()); }
        }
        if (s.stream) await page.evaluate((st) => { window.__stream = st; }, s.stream);
        if (s.go) await s.go(page);
        if (s.ready) await expect(page.locator(s.ready).filter({ visible: true }).first(), `the state "${s.name}" shows ${s.ready}`).toBeVisible();
        await this.look(page, s.name);
      });
    }
  }

  async look(page, state) {
    const r = await page.evaluate(() => window.__design.settled().then(() => window.__design.measure()));   // in one go: nothing joins between them
    this.measured += r.measured; this.texts += r.texts; this.focused += r.focused;
    if (!r.measured) this.blank.push(state);
    r.covered.forEach((s) => this.covered.add(s));
    r.shown.forEach((s) => this.shown.add(s));
    for (const l of r.low) {   // the same thing in many states or lights is one problem: its worst
      const key = [l.theme, l.what, l.name].join(), was = this.low.get(key);
      if (!was || l.got < was.got) this.low.set(key, { ...l, state });
    }
  }

  // One line per problem.
  async problems(page) {
    const { screens, selectors } = await page.evaluate(() => ({ screens: window.__design.screens(), selectors: window.__design.selectors() }));
    const lines = Array.from(this.low.values(), (l) => [l.theme + (l.sky ? ' (' + l.sky + ')' : ''), l.state, l.what + ' ' + l.name,
      'contrast ' + l.got.toFixed(2), 'needs ' + l.need].join(' | '));
    for (const s of this.blank) lines.push(`state "${s}" | no text could be measured | check how STATES in e2e/design.spec.mjs reaches it`);
    for (const s of screens) if (!this.shown.has(s)) lines.push(`screen App.Screens.${s} | in no state | add one that opens it to STATES in e2e/design.spec.mjs`);
    for (const s of selectors) if (!this.covered.has(s) && !this.exceptions[s]) lines.push(`style "${s}" | in no state | add a state that shows it to STATES in e2e/design.spec.mjs, or delete the dead rule`);
    for (const s of Object.keys(this.exceptions)) {
      if (this.covered.has(s)) lines.push(`exception "${s}" | a state shows it now | delete it from EXCEPTIONS in e2e/design.spec.mjs`);
      else if (!selectors.includes(s)) lines.push(`exception "${s}" | no such coloured rule | delete it from EXCEPTIONS in e2e/design.spec.mjs`);
    }
    return lines;
  }
}

// In the page, once Home is there: no fading splash, a programme guide, and streams that do as the state says.
function prepare(now) {
  document.getElementById('splash').style.display = 'none';
  App.config.previewDelay = 1;
  const video = document.getElementById('video'), tuner = App.ctx.tuner;
  window.__stream = { type: 'idle' };
  tuner.tune = (channel, answer) => {
    const st = window.__stream;
    if (st.type === 'playing' || st.type === 'buffering') video.setAttribute('src', 'data:,'); else video.removeAttribute('src');
    if (st.type !== 'idle') answer({ channel, source: 1, total: 2, ...st });
  };
  tuner.stop = tuner.hush = () => video.removeAttribute('src');
  const at = (minutes) => new Date(now + minutes * 60000).toISOString();
  const picture = { '16x9': [{ templateUrl: '//pictures.test/{width:1}x{height:1}' }] };
  const shows = [[-120, -60, 'Morning World'], [-60, -20, 'The Kitchen', picture], [-20, 40, 'Evening News'], [40, 90, 'Deep Sea', picture], [90, 150, 'Late Film']]
    .map(([from, till, title, images]) => ({ since: at(from), till: at(till), title, images }));
  App.Epg.ids['kan.il'] = 1;
  App.Epg.lookup = (id, answer) => answer(id === 'kan.il' ? App.Epg.nowNext(shows, now) : null);
  App.Epg.find = (q) => shows.filter((p) => p.title.toLowerCase().includes(q)).slice(0, 1).map((p) => ({ id: 'kan.il', p }));
}

test('every screen and every coloured style works in all seven themes', async ({ page }) => {
  test.setTimeout(120000);   // for a slow CI machine; here it takes seconds
  const gate = new Gate();
  await gate.walk(page);
  const problems = await gate.problems(page);
  test.info().annotations.push({ type: 'measured', description: `${gate.states.length} states, ${gate.texts} texts, ${gate.measured} text measurements, ${gate.focused} focused things` });
  expect(problems.length, '\n' + problems.join('\n') + '\n').toBe(0);
});

// ----- the gate itself: each check must see what it is there for -----
const only = (name) => STATES.filter((s) => s.name === name);
const about = (lines, words) => lines.filter((l) => l.includes(words));

// Home, then something wrong with it: the lines the gate has about that.
async function spoil(page, wrong, arg, options) {
  const gate = new Gate({ states: only('Home'), ...options });
  await gate.walk(page);
  expect(Array.from(gate.low.values()), 'Home is fine before').toEqual([]);
  await page.evaluate(wrong, arg);
  await gate.look(page, 'self-test');
  return gate.problems(page);
}
const addHtml = (html) => document.body.insertAdjacentHTML('beforeend', '<div style="position: absolute; left: 300px; top: 300px; z-index: 50; font-size: 20px; background: #202020">' + html + '</div>');
const addStyle = (css) => { document.head.appendChild(document.createElement('style')).textContent = css; };

test('self-test: a text that can\'t be read is reported, whatever makes it so; a readable one is not', async ({ page }) => {
  const lines = await spoil(page, addHtml, `<style>#panel::before { content: ''; position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: #eeeeee; } #panel b { position: relative; }</style>
    <p id="fine" style="color: #ffffff">fine</p>
    <p id="colour" style="color: #444444">colour</p>
    <p id="faded" style="color: #ffffff; opacity: 0.2">faded</p>
    <p id="light-end" style="color: #ffffff; background: linear-gradient(90deg, #000000, #ffffff)">light end</p>
    <p id="brand" style="background: linear-gradient(90deg, #ffffff, #303030); -webkit-background-clip: text; -webkit-text-fill-color: transparent">brand</p>
    <p id="over-picture"><img src="largeIcon.png" style="position: absolute; width: 300px; height: 60px"><b style="position: relative; color: #ffffff">over a picture</b></p>
    <div id="panel" style="position: relative; color: #ffffff"><b>panel</b></div>`);
  for (const id of ['#colour', '#faded', '#light-end', '#brand', '#over-picture', '#panel']) expect(about(lines, id).length, id + ' in all seven themes').toBe(7);
  expect(about(lines, '#fine')).toEqual([]);
  expect(about(lines, '#colour')[0]).toMatch(/^sunset \(sky-\w+\) \| self-test \| text #colour "colour" \| contrast 1\.\d\d \| needs 4\.5$/);
});

for (const [what, css] of [['no', 'none'], ['a faint', '0 0 0 8px rgba(128, 128, 128, 0.2)']]) {
  test(`self-test: ${what} focus ring is reported`, async ({ page }) => {
    const lines = about(await spoil(page, addStyle, `.row.channels .tile.card.focused .art { box-shadow: ${css} !important; }`), ' | focus ');
    expect(lines.length).toBe(7);
    expect(lines[6]).toMatch(/^daylight \(sky-\w+\) \| self-test \| focus \.track > \.tile.*focused "[^|]+" \| contrast [01]\.\d\d \| needs 3$/);
  });
}

test('self-test: a layer that a theme hides is not counted, and a faded ::before counts only as much as it shows', async ({ page }) => {
  const lines = await spoil(page, addHtml, `<style>.theme-black #cover { display: none; } #tint::before { content: ''; position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: #ffffff; opacity: 0.1; } #tint b { position: relative; }</style>
    <div style="position: relative; color: #ffffff"><i id="cover" style="position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: #eeeeee"></i><b id="covered" style="position: relative">covered</b></div>
    <div id="tint" style="position: relative; color: #ffffff"><b>tinted</b></div>`);
  expect(about(lines, '#covered').map((l) => l.split(' ')[0])).toEqual(['sunset', 'signal', 'ocean', 'aurora', 'velvet', 'daylight']);
  expect(about(lines, 'tinted')).toEqual([]);
});

test('self-test: a coloured rule and a screen that no state shows are reported, with what to do', async ({ page }) => {
  const lines = await spoil(page, () => {
    const styles = Array.from(document.styleSheets).find((s) => /styles\.css$/.test(s.href));
    styles.insertRule('.home h1, .nowhere .extra::before { color: var(--t1); }');
    styles.insertRule('.no-colour { width: 10px; }');
    App.Screens.Extra = function () {};
    App.Screens.Extra.prototype.onAction = function () {};
    App.Screens.extraHelper = function () {};
  });
  expect(lines).toContain('style ".nowhere .extra::before" | in no state | add a state that shows it to STATES in e2e/design.spec.mjs, or delete the dead rule');
  expect(lines).toContain('screen App.Screens.Extra | in no state | add one that opens it to STATES in e2e/design.spec.mjs');
  for (const fine of ['".home h1"', '.no-colour', 'extraHelper', 'GuidePanel', 'App.Screens.Home']) expect(about(lines, fine)).toEqual([]);
});

test('self-test: an exception that is no longer needed is reported', async ({ page }) => {
  const lines = await spoil(page, () => {}, null, { exceptions: { '.home .row': 'shown', '.gone': 'deleted', '.obtn': 'really not shown here' } });
  expect(about(lines, 'exception')).toEqual([
    'exception ".home .row" | a state shows it now | delete it from EXCEPTIONS in e2e/design.spec.mjs',
    'exception ".gone" | no such coloured rule | delete it from EXCEPTIONS in e2e/design.spec.mjs',
  ]);
  expect(about(lines, '".obtn"')).toEqual([]);
});

// The dial draws the logos beside the middle one a moment later: they can join the page while it waits for the first.
test('self-test: a picture that joins the page while it settles is waited for too', async ({ page }) => {
  await page.addInitScript(probe);
  await page.route('**/data/catalog.json', (r) => r.fulfill({ json: LIST }));
  await page.route('https://pictures.test/**', async (r) => {
    await new Promise((done) => setTimeout(done, 200));
    await r.fulfill({ contentType: 'image/svg+xml', body: svg(360, 202, '#ffffff') });
  });
  await page.goto('/');
  await expect(page.locator('.home .focused')).toHaveCount(1);
  const loaded = await page.evaluate(async () => {
    const add = (name) => { const i = document.body.appendChild(new Image()); i.src = 'https://pictures.test/' + name; return i; };
    const first = add('first');
    let late;
    setTimeout(() => { late = add('late'); }, 50);
    await window.__design.settled();
    return [first.complete, late.complete];
  });
  expect(loaded).toEqual([true, true]);
});

// The probe works out what is behind a text; a screenshot without the text shows what really is.
test('self-test: what the probe says is behind each text is what the browser draws', async ({ page }) => {
  const gate = new Gate({ states: STATES.filter((s) => ['Home', 'List, on a button', 'Player, off-air', 'Player, bar with programmes'].includes(s.name) || s.name === 'List, before the preview') });
  const off = [];
  let points = 0;
  gate.look = async (page, state) => {
    await page.evaluate(() => window.__design.settled());
    for (const theme of ['sunset', 'daylight']) {
      await page.evaluate((t) => { App.Theme.apply(t); document.body.className = 'sky-dawn'; }, theme);
      const backs = await page.evaluate(() => window.__design.backs());
      const hide = await page.addStyleTag({ content: '* { -webkit-text-fill-color: transparent !important; } .icon { visibility: hidden !important; } .menu-name { background: none !important; }' });
      const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      await hide.evaluate((e) => e.remove());
      for (const b of backs) {
        const at = (Math.floor(b.y) * info.width + Math.floor(b.x)) * 3, real = Array.from(data.subarray(at, at + 3));
        const near = (v, i) => v >= Math.min(...b.backs.map((c) => c[i])) - 6 && v <= Math.max(...b.backs.map((c) => c[i])) + 6;
        points++;
        if (!real.every(near)) off.push([theme, state, b.name, 'drawn ' + real, 'worked out ' + b.backs.map((c) => c.slice(0, 3).map(Math.round)).join(' or ')].join(' | '));
      }
    }
  };
  await gate.walk(page);
  expect(points).toBeGreaterThan(500);
  expect(off).toEqual([]);
});
