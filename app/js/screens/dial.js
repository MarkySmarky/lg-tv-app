// A radio country as a dial: Left and Right tune, the station under the needle plays, and Up goes to the
// genres, which narrow what is on the dial. Its catalog is one country's stations (stationsCtx in radio.js).
(function (App) {
  'use strict';
  var UI = App.UI;
  var SIDE = 3;        // logos on each side of the middle one
  var NAMES = 4;       // names on each side of the needle (the last one is half out)
  var STEP = 240;      // px between two stations on the scale (.scale in styles.css)
  var BANDS = 1730;    // px the genres have
  var JUMP = 10;       // stations per CH+/CH-

  function Dial(ctx, country, genre) {
    var self = this, cat = ctx.catalog;
    this.ctx = ctx;
    this.country = country;
    this.section = 'radio';
    this.el = UI.el('div', 'screen list dial');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, cat.titleFor('country', country)));
    this.count = header.appendChild(UI.el('div', 'count'));
    this.el.appendChild(header);

    this.genres = [{ id: '', name: 'All' }].concat(cat.categoriesIn(country));
    this.genre = Math.max(0, this.genres.map(function (g) { return g.id; }).indexOf(genre));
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
    this.tape = scale.appendChild(UI.el('div', 'tape'));
    this.names = [];
    for (var k = -NAMES; k <= NAMES; k++) this.names.push(this.addName(k));
    scale.appendChild(UI.el('i', 'needle'));

    this.chosen = null;         // the station the person tuned to: passing through a genre without it doesn't lose it
    this.timer = this.warmTimer = null;
    this.previewing = null;     // id of the station whose sound is on
  }

  Dial.prototype.addName = function (k) {
    var self = this, e = UI.el('div', 'dst' + (k ? '' : ' on'));
    e.dir = 'auto';
    e.style.left = (NAMES + k) * STEP + 'px';
    e.addEventListener('click', function () { if (k) self.tune(self.at + k); else self.play(); });
    return this.tape.appendChild(e);
  };

  Dial.prototype.current = function () { return this.list && this.list[this.at]; };   // no list until first shown

  // Also what fills the dial the first time.
  Dial.prototype.setGenre = function (i) {
    var g = this.genres[i], cat = this.ctx.catalog;
    this.genre = i;
    this.bandEls.forEach(function (b, n) { b.classList.toggle('on', n === i); });
    // More genres than fit: the row slides, so the chosen one and a bit of the next can be seen.
    var b = this.bandEls[i];
    this.bands.style.transform = 'translateX(' + Math.min(0, BANDS - 160 - b.offsetLeft - b.offsetWidth) + 'px)';
    this.list = g.id ? cat.listFor('category', g.id, this.country) : cat.listFor('country', this.country);
    this.count.textContent = App.Format.channels(this.list.length, true);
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
    var self = this, ch = this.current(), i, el;
    for (i in this.logos) if (Math.abs(i - this.at) > SIDE) { this.deck.removeChild(this.logos[i]); delete this.logos[i]; }
    for (i = this.at - SIDE; i <= this.at + SIDE; i++) {
      if (!this.list[i]) continue;
      if (!this.logos[i]) this.logos[i] = this.deck.appendChild(this.logo(i));
      el = this.logos[i];
      el.className = 'dlogo p' + (i - this.at) + (this.ctx.store.isFailed(this.list[i].id) ? ' failed' : '');
    }
    this.names.forEach(function (e, n) {
      var st = self.list[self.at + n - NAMES];
      e.textContent = st ? st.n : '';
    });
    if (by && this.tape.animate && this.ctx.store.choice('motion') === 'on') {
      this.tape.animate([{ transform: 'translateX(' + (by > 0 ? STEP : -STEP) + 'px)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    this.renderTitle();
    if (this.previewing && this.previewing !== ch.id) { this.ctx.tuner.hush(); this.previewing = null; }
    if (this.previewing || this.held()) return;
    this.show({ type: 'idle' });
    clearTimeout(this.warmTimer);
    clearTimeout(this.timer);
    this.warmTimer = setTimeout(function () { self.ctx.warm([ch, self.list[self.at + 1], self.list[self.at - 1]]); }, 150);
    this.timer = setTimeout(function () { self.startPreview(); }, App.config.previewDelay);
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
    this.title.appendChild(UI.flag(this.ctx.catalog.countryByCode[ch.c]));
    if (this.ctx.store.isFav(ch.id)) this.title.appendChild(UI.icon('favorites'));
  };

  // The line under the name: the genre, and how the station is doing.
  Dial.prototype.show = function (st) {
    var ch = this.current(), words = [(App.radioGenres || {})[ch.k[0]]];
    this.el.classList.toggle('tuning', st.type === 'tuning');
    this.logos[this.at].classList.toggle('failed', this.ctx.store.isFailed(ch.id));
    words.push(st.type === 'tuning' ? 'Connecting…' : st.type === 'buffering' || (st.type === 'idle' && st.note) ? st.note : st.type === 'offair' ? App.Format.offAirShort(st.reason)
      : this.ctx.store.isFailed(ch.id) && st.type === 'idle' ? 'May be off-air' : '');
    this.sub.textContent = words.filter(Boolean).join(' · ');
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

  Dial.prototype.onRadio = function () { this.held(); };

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

  Dial.prototype.play = function () {
    var self = this, cat = this.ctx.catalog, g = this.genres[this.genre].id;
    if (!this.current()) return;
    clearTimeout(this.timer);
    this.ctx.play(this.list, this.at, function (end) {     // back: the station it ended on, still playing
      self.previewing = null;
      self.at = Math.max(0, end);
      self.chosen = self.current();
      self.tuned(0);
      self.startPreview();
    }, cat.titleFor(g ? 'category' : 'country', g || this.country));
  };

  Dial.prototype.focusBands = function (on) {
    this.inBands = on;
    this.bands.classList.toggle('active', on);
    this.hints();
  };

  Dial.prototype.hints = function () {
    UI.hints((this.inBands ? [['left', 'Previous'], ['right', 'Next'], ['down', 'Stations']]
      : [['OK', 'Now playing'], ['left', 'Previous'], ['right', 'Next']].concat(this.genres.length > 1 ? [['up', 'Genres']] : [],
        [['CH+/CH−', 'Jump ' + JUMP], ['', 'Favorite', 'yellow']])).concat([['Back', 'Back']]));
  };

  Dial.prototype.onShow = function () {
    this.hints();
    if (!this.list) this.setGenre(this.genre);             // only now: the genres have a width once on screen
    else if (this.current()) this.renderTitle();              // a favorite can change while listening
  };
  Dial.prototype.onHide = function () { clearTimeout(this.timer); };
  Dial.prototype.onVisibility = function (hidden) { if (hidden) this.stopPreview(); else if (this.current()) this.tuned(0); };
  Dial.prototype.destroy = function () { this.stopPreview(); };

  Dial.prototype.onAction = function (a) {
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
    if (a === 'chup') { this.tune(this.at + JUMP); return true; }
    if (a === 'chdown') { this.tune(this.at - JUMP); return true; }
    if (a === 'up') { if (this.genres.length > 1) this.focusBands(true); return true; }
    if (a === 'ok') { this.play(); return true; }
    if (a === 'fav') { if (this.current()) { this.ctx.toggleFav(this.current()); this.renderTitle(); } return true; }
    return a === 'down';
  };

  App.Screens = App.Screens || {};
  App.Screens.Dial = Dial;
})(window.App = window.App || {});
