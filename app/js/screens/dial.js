// The radio's screen: stations on a dial. Left and Right tune, OK plays the station under the needle here and
// it plays on (ctx.bar). Opened on a country (ctx from stationsCtx in radio.js), Up goes to the genres, which
// narrow the dial; opened on any list of stations, it holds that list. When nobody touches the remote it rests:
// a logo that stays for hours can burn into an OLED screen.
(function (App) {
  'use strict';
  var UI = App.UI;
  var SIDE = 3;        // logos on each side of the middle one
  var STEP = 240;      // px between two stations on the scale (.scale in styles.css)
  var BANDS = 1730;    // px the genres have
  var JUMP = 10;       // stations per CH+/CH- on a longer dial; a shorter one steps one, and round
  var LAYERS = 11;     // the bars on the scale dance in this many groups: a layer for each bar is too much for a TV
  var PLACES = [[240, 300], [1080, 620], [620, 160], [260, 700], [1100, 240], [700, 460]];   // the resting screen: left, top in px, one a minute

  // opts: { country, genre } for a country's stations, or { list, index, title, place, onReturn(index) }.
  // place: the country that the title names, when it names one.
  function Dial(ctx, opts) {
    var self = this, cat = ctx.catalog, country = opts.country;
    this.ctx = ctx;
    this.opts = opts;
    this.country = country;
    this.section = 'radio';
    this.el = UI.el('div', 'screen list dial');
    this.place = country ? cat.countryByCode[country] : opts.place;   // the title's flag; not shown again beside the station
    var header = UI.el('div', 'header');
    header.appendChild(UI.title(country ? cat.titleFor('country', country) : opts.title || 'Radio', this.place));
    this.count = header.appendChild(UI.el('div', 'count'));
    this.el.appendChild(header);

    this.genres = country ? [{ id: '', name: 'All' }].concat(cat.categoriesIn(country)) : [];
    this.genre = Math.max(0, this.genres.map(function (g) { return g.id; }).indexOf(opts.genre));
    this.bands = this.el.appendChild(UI.el('div', 'bandbox')).appendChild(UI.el('div', 'bands'));
    this.bandEls = this.genres.map(function (g, i) {
      var b = UI.el('div', 'band', g.name);
      b.addEventListener('click', function () { self.setGenre(i); self.focusBands(false); });
      return self.bands.appendChild(b);
    });
    this.inBands = false;

    this.deck = this.el.appendChild(UI.el('div', 'deck'));
    this.logos = {};     // place in the list -> element
    this.title = this.el.appendChild(UI.el('div', 'dname'));
    this.sub = this.el.appendChild(UI.el('div', 'dsub'));
    var scale = this.el.appendChild(UI.el('div', 'scale'));
    var eq = scale.appendChild(UI.el('div', 'eq')), i, b;
    for (i = 0; i < LAYERS; i++) eq.appendChild(UI.el('b'));
    for (i = 0; i < 96; i++) {                                 // tallest at the needle
      b = eq.children[i * 7 % LAYERS].appendChild(UI.el('i'));
      b.style.left = i * 18 + 3 + 'px';
      b.style.height = 12 + 36 * Math.exp(-Math.pow((i - 47.5) / 22, 2)) + 'px';
    }
    this.tape = scale.appendChild(UI.el('div', 'tape'));
    scale.appendChild(UI.el('i', 'needle'));

    this.chosen = null;         // the station the person tuned to: passing through a genre without it doesn't lose it
    this.timer = this.warmTimer = null;
    this.previewing = null;     // id of the station whose sound is on
    this.resting = null;        // the dark cover, while it rests
  }

  Dial.prototype.current = function () { return this.list && this.list[this.at]; };   // no list until first shown

  // What fills the dial the first time: the list it was opened on, or the country's chosen genre.
  Dial.prototype.open = function () {
    this.opening = true;
    if (this.country) this.setGenre(this.genre);
    else {
      this.chosen = this.opts.list[this.opts.index];
      this.fill(this.opts.list);
    }
    this.opening = false;
  };

  Dial.prototype.setGenre = function (i) {
    var g = this.genres[i], cat = this.ctx.catalog;
    this.genre = i;
    this.bandEls.forEach(function (b, n) { b.classList.toggle('on', n === i); });
    // More genres than fit: the row slides, so the chosen one and a bit of the next can be seen.
    var b = this.bandEls[i];
    this.bands.style.transform = 'translateX(' + Math.min(0, BANDS - 160 - b.offsetLeft - b.offsetWidth) + 'px)';
    this.fill(g.id ? cat.listFor('category', g.id, this.country) : cat.listFor('country', this.country));
  };

  Dial.prototype.fill = function (list) {
    this.list = list;
    this.count.textContent = App.Format.channels(this.list.length, true);
    clearTimeout(this.sideTimer);
    for (var n in this.logos) this.deck.removeChild(this.logos[n]);
    this.logos = {};
    this.el.classList.toggle('bare', !this.list.length);
    this.at = Math.max(0, this.list.indexOf(this.chosen));    // the station you tuned to stays, if it has this genre
    if (this.list.length) this.tuned(0);
    else {
      this.stopPreview();
      this.title.textContent = "Every station here failed recently. Settings > Channels that didn't play shows them.";
      this.sub.textContent = '';
    }
  };

  Dial.prototype.tune = function (to) {
    to = Math.max(0, Math.min(this.list.length - 1, to));
    if (!this.list.length || to === this.at) return;
    var by = to - this.at;
    this.at = to;
    this.chosen = this.current();
    this.tuned(by);
  };

  // by: how far the dial turned, for its slide.
  Dial.prototype.tuned = function (by) {
    var self = this, ch = this.current(), delay = this.opening ? App.config.openDelay : App.config.turnDelay;
    clearTimeout(this.sideTimer);
    // Just opened, the middle logo comes first and the others a moment later: a slow TV can't draw them all at once.
    if (this.opening) { this.drawLogos(0); this.sideTimer = setTimeout(function () { self.drawLogos(SIDE); }, 80); }
    else this.drawLogos(SIDE);
    if (by && this.tape.animate && this.ctx.store.choice('motion') === 'on') {
      this.tape.animate([{ transform: 'translateX(' + (by > 0 ? STEP : -STEP) + 'px)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    this.renderTitle();
    if (this.previewing && this.previewing !== ch.id) { this.ctx.tuner.hush(); this.previewing = null; }
    if (this.previewing || this.held()) return;
    this.show({ type: 'idle' });
    clearTimeout(this.warmTimer);
    clearTimeout(this.timer);
    this.warmTimer = setTimeout(function () { self.ctx.warm([ch, self.list[self.at + 1], self.list[self.at - 1]]); }, delay - 100);
    this.timer = setTimeout(function () { self.startPreview(); }, delay);
  };

  // The logos up to `side` places from the middle one; those further off are taken away.
  Dial.prototype.drawLogos = function (side) {
    var i, el;
    for (i in this.logos) if (Math.abs(i - this.at) > side) { this.deck.removeChild(this.logos[i]); delete this.logos[i]; }
    for (i = this.at - side; i <= this.at + side; i++) {
      if (!this.list[i]) continue;
      if (!this.logos[i]) this.logos[i] = this.deck.appendChild(this.logo(i));
      el = this.logos[i];
      el.className = 'dlogo p' + (i - this.at) + (this.ctx.store.isFailed(this.list[i].id) ? ' failed' : '');
    }
  };

  Dial.prototype.logo = function (i) {
    var self = this, e = UI.el('div', 'dlogo');
    e.appendChild(UI.el('i', 'ring'));
    e.appendChild(UI.el('i', 'ring r2'));
    e.appendChild(UI.stationPlate(this.list[i], 'lit', 96));
    e.addEventListener('click', function () { if (i === self.at) self.play(); else self.tune(i); });
    return e;
  };

  Dial.prototype.renderTitle = function () {
    var ch = this.current(), name = UI.el('span', null, ch.n);
    name.dir = 'auto';
    this.title.textContent = '';
    this.title.appendChild(name);
    if (!this.place) this.title.appendChild(UI.flag(this.ctx.catalog.countryByCode[ch.c]));
    if (this.ctx.store.isFav(ch.id)) this.title.appendChild(UI.icon('favorites'));
  };

  // The line under the name: the genre, and how the station is doing.
  Dial.prototype.show = function (st) {
    var ch = this.current(), words = [(App.radioGenres || {})[ch.k[0]]], failed = this.ctx.store.isFailed(ch.id);
    var onAir = this.isPlaying() && st.type === 'playing';
    this.el.classList.toggle('tuning', st.type === 'tuning');
    this.el.classList.toggle('onair', onAir && !this.resting);
    // Its own sound before OK counts too, and that of a station that plays on while the needle is elsewhere.
    this.el.classList.toggle('heard', !this.resting && (st.type === 'playing' || this.ctx.bar.on && this.ctx.bar.st.type === 'playing'));
    this.logos[this.at].classList.toggle('failed', failed);
    words.push(onAir ? 'On air' : st.type === 'tuning' ? 'Connecting…' : st.type === 'buffering' ? st.note : st.type === 'offair' ? App.Format.offAirShort(st.reason)
      : st.type !== 'idle' ? '' : failed ? (st.note ? 'Not on air right now. Press OK to try again.' : 'May be off-air') : st.note);
    this.sub.textContent = words.filter(Boolean).join(' · ');
  };

  // The station under the needle is the one the radio plays now.
  Dial.prototype.isPlaying = function () {
    var bar = this.ctx.bar, ch = this.current();
    return !!(bar.on && ch && bar.channel().id === ch.id);
  };

  // ctx.bar may hold the preview back (the radio plays on, or was stopped): then the line under the name says so.
  Dial.prototype.held = function () {
    var ch = this.current(), st = ch && this.ctx.bar.holds(ch, true);
    if (!st) return false;
    clearTimeout(this.timer);
    clearTimeout(this.warmTimer);
    if (this.ctx.bar.on) this.previewing = null;    // the tuner is the radio's now: nothing here to stop or hush
    this.show(st);
    return true;
  };

  Dial.prototype.onRadio = function () {
    if (this.resting && !this.ctx.bar.on) this.rouse();    // it stopped by itself: something to see
    else if (this.held() && !this.resting) this.hints();
  };

  Dial.prototype.startPreview = function () {
    var self = this, ch = this.current(), tuner = this.ctx.tuner, store = this.ctx.store;
    clearTimeout(this.timer);
    if (!ch || this.held()) return;
    if (store.choice('preview') !== 'sound') { this.previewing = null; tuner.stop(); return; }   // silent radio is no preview
    this.previewing = ch.id;
    tuner.setMuted(false);
    tuner.tune(ch, function (st) {
      if (ch !== self.current()) return;
      if (st.type === 'playing') store.clearFailed(ch.id);
      if (st.type === 'offair') { self.previewing = null; store.markFailed(ch.id, st.reason); }
      self.show(st);
    });
  };

  Dial.prototype.stopPreview = function () {
    clearTimeout(this.timer);
    clearTimeout(this.warmTimer);
    if (this.previewing) this.ctx.tuner.stop();
    this.previewing = null;
  };

  // OK: the station under the needle plays, here and on; OK on the one that plays stops it.
  Dial.prototype.play = function () {
    var bar = this.ctx.bar;
    if (!this.current()) return;
    clearTimeout(this.timer);
    if (this.isPlaying()) bar.stop();
    else bar.take(this.list, this.at, true);
    this.held();
    this.hints();
  };

  // CH+ and CH- change station, as on TV: while the radio plays, the one they land on plays.
  Dial.prototype.zap = function (a) {
    var n = this.list.length, long = n > JUMP, bar = this.ctx.bar, from = this.at;
    if (n < 2) return;
    var d = (a === 'chup') === (this.ctx.store.choice('chUp') === 'next') ? 1 : -1;
    var to = long ? Math.max(0, Math.min(n - 1, from + d * JUMP)) : (from + d + n) % n;
    var on = bar.on;
    this.tune(to);
    if (!on || to === from) return;
    bar.list = this.list;
    bar.index = from;
    bar.step(to - from);
  };

  Dial.prototype.nap = function (back) {
    if (this.resting) return;   // the countdown ran again under it
    this.back = back;          // it opened only to rest: a button goes back to where the person was
    this.rest();
  };

  Dial.prototype.rest = function () {
    var self = this, cover = this.resting = UI.el('div', 'rest-cover resting'), el = cover.appendChild(UI.el('div', 'rest'));
    var time = el.appendChild(UI.el('div', 'time')), place = 0;
    el.appendChild(UI.el('div', 'rname', this.ctx.bar.channel().n)).dir = 'auto';
    function tick() {
      var now = App.Format.clock(new Date(), self.ctx.store.setting('h12'));
      if (now === time.textContent) return;
      time.textContent = now;                                  // a new minute, a new place
      el.style.left = PLACES[place % PLACES.length][0] + 'px';
      el.style.top = PLACES[place++ % PLACES.length][1] + 'px';
    }
    tick();
    this.restTick = setInterval(tick, 5000);
    cover.addEventListener('click', function () { self.rouse(); });
    this.held();                                               // the bars stop
    document.body.appendChild(cover);                          // over the menu too
    document.getElementById('clock').style.display = 'none';
  };

  Dial.prototype.wake = function () {
    if (!this.resting) return;
    clearInterval(this.restTick);
    document.body.removeChild(this.resting);
    this.resting = null;
    document.getElementById('clock').style.display = '';
    this.hints();
  };

  Dial.prototype.rouse = function () {
    var back = this.back;
    this.back = false;
    this.wake();
    if (back) this.ctx.back(); else this.held();
  };

  Dial.prototype.focusBands = function (on) {
    this.inBands = on;
    this.bands.classList.toggle('active', on);
    this.hints();
  };

  Dial.prototype.hints = function () {
    var ch = this.current();
    var keys = this.inBands ? [['left', 'Previous'], ['right', 'Next'], ['down', 'Stations']]
      : [['OK', this.isPlaying() ? 'Stop' : 'Play'], ['left', 'Previous'], ['right', 'Next']].concat(this.genres.length > 1 ? [['up', 'Genres']] : [],
        [['CH+/CH−', this.list && this.list.length > JUMP ? 'Jump ' + JUMP : 'Change station'], ['', ch && this.ctx.store.isFav(ch.id) ? 'Remove favorite' : 'Favorite', 'yellow']]);
    UI.hints(keys.concat([['Back', this.ctx.bar.on ? 'Browse while it plays' : 'Back']]));
  };

  Dial.prototype.onShow = function () {
    if (!this.list) this.open();                               // only now: the genres have a width once on screen
    else if (this.current()) { this.renderTitle(); if (!this.previewing) this.tuned(0); }
    this.hints();
  };
  Dial.prototype.onHide = function () { clearTimeout(this.timer); };
  Dial.prototype.onVisibility = function (hidden) {
    if (hidden) { this.back = false; this.wake(); this.stopPreview(); } else if (this.current()) this.tuned(0);
  };
  Dial.prototype.destroy = function () {
    this.wake();
    clearTimeout(this.sideTimer);
    this.stopPreview();
    if (this.opts.onReturn) this.opts.onReturn(this.at);       // the list follows
  };

  Dial.prototype.onAction = function (a) {
    if (this.resting) { this.rouse(); return true; }
    if (this.inBands) {
      if (a === 'left' || a === 'right') {
        var to = this.genre + (a === 'left' ? -1 : 1);
        if (to < 0) return false;                          // opens the side menu
        if (this.genres[to]) this.setGenre(to);
        return true;
      }
      if (a === 'down' || a === 'ok') { this.focusBands(false); return true; }
      if (a === 'up') return true;
    }
    if (a === 'left') { if (!this.at) return false; this.tune(this.at - 1); return true; }
    if (a === 'right') { this.tune(this.at + 1); return true; }
    if (a === 'chup' || a === 'chdown') { this.zap(a); return true; }
    if (a === 'up') { if (this.genres.length > 1) this.focusBands(true); return true; }
    if (a === 'ok') { this.play(); return true; }
    if (a === 'fav') { if (this.current()) { this.ctx.toggleFav(this.current()); this.renderTitle(); this.hints(); } return true; }
    return a === 'down';
  };

  App.Screens = App.Screens || {};
  App.Screens.Dial = Dial;
})(window.App = window.App || {});
