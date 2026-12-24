// The station that plays on while the person browses (ctx.bar), and its player at the top of Home and the Radio page.
// Only OK on a station, or this player, starts the radio. A TV channel in full screen stops it, and it stays stopped.
// Before a preview, a screen asks ctx.bar.holds(ch): an answer means leave ctx.tuner alone and show that instead.
// A screen's onRadio() hears of every change.
(function (App) {
  'use strict';
  var UI = App.UI;
  var STEP_MS = 300;        // Next pressed again within this: skip along, tune where it stops
  var BUTTONS = ['open', 'prev', 'play', 'next'], PLAY = 2;

  // el: the player's place. layer: what holds the <video>. changed(): something to show has changed.
  function RadioBar(ctx, el, layer, changed) {
    this.ctx = ctx;
    this.el = el;
    this.layer = layer;
    this.changed = changed;
    this.list = null;       // the stations Next goes through; kept when the radio stops
    this.index = 0;
    this.on = false;
    this.st = { type: 'idle' };
    this.at = -1;           // the button in focus
    this.screen = null;     // the one the player is on
  }
  var P = RadioBar.prototype;

  P.channel = function () { return this.list && this.list[this.index]; };

  // May ch be previewed? null: yes. Otherwise the state to show in its place. radio: the list is in the Radio section.
  // While the radio is on the sound is its own; once stopped, only the person starts it again.
  // station: the one playing, when a TV channel is held back: the preview names it and offers to stop it.
  P.holds = function (ch, radio) {
    var last = this.channel(), same = !!last && ch.id === last.id;
    if (this.on && !ch.r) return { type: 'idle', channel: ch, station: last, note: 'So there is no picture. Press OK to watch.' };
    if (this.on) return { type: same ? this.st.type : 'idle', channel: ch, note: same ? this.st.note : 'Press OK to play this station.' };
    if (ch.r && last && (same || !radio)) return { type: 'idle', channel: ch, note: 'Press OK to play this station.' };
    return null;
  };

  // A list and a place in it, playing or stopped.
  P.take = function (list, index, on) {
    this.list = list;
    this.index = index;
    if (on) this.play(); else this.draw();
  };

  P.play = function () {
    var self = this, tuner = this.ctx.tuner;
    clearTimeout(this.timer);
    this.on = true;
    this.layer.className = 'behind';          // the page covers the <video>, which is dark in some themes and TVs
    tuner.place(null);
    tuner.setMuted(false);
    tuner.tune(this.channel(), function (st) { self.onState(st); });
  };

  // Something else gets the <video> now. The station stays, stopped.
  P.leave = function () {
    clearTimeout(this.timer);
    this.on = false;
    this.layer.className = '';
    this.st = { type: 'idle' };
    this.draw();
  };
  P.stop = function () { this.leave(); this.ctx.tuner.stop(); };
  P.toggle = function () { if (this.on) this.stop(); else this.play(); };

  P.step = function (d) {
    var self = this, n = this.list.length;
    if (n < 2) return;
    clearTimeout(this.timer);
    this.ctx.tuner.hush();
    this.on = true;
    this.index = (this.index + d + n) % n;
    this.st = { type: 'tuning' };
    this.draw();
    this.timer = setTimeout(function () { self.play(); }, STEP_MS);
  };

  P.onState = function (st) {
    var ch = this.channel(), store = this.ctx.store;
    this.st = st;
    if (st.type === 'playing') { store.clearFailed(ch.id); store.addRecent(ch); }
    if (st.type === 'offair') {
      store.markFailed(ch.id, st.reason);
      this.on = false;
      this.layer.className = '';
      UI.toast(ch.n + ' stopped playing');
    }
    this.draw();
  };

  // The app went out of sight, or came back.
  P.onVisibility = function (hidden) {
    if (hidden) { this.again = this.on; if (this.on) this.stop(); } else if (this.again) { this.again = false; this.play(); }
  };

  // ----- the player -----
  // screen: Home or the Radio page, or null when another one is on top.
  P.show = function (screen) {
    this.drop(true);                           // the screen's own onShow draws its hints
    this.screen = screen;
    this.draw();
  };
  P.shown = function () { return !!(this.screen && this.list); };

  P.build = function () {
    var self = this, el = this.el;
    this.parts = BUTTONS.map(function (name, i) {
      var b = el.appendChild(UI.el('div', 'rb-' + name));
      b.addEventListener('mouseenter', function () { self.focus(i); });
      b.addEventListener('click', function () { self.focus(i); self.onAction('ok'); });
      if (i) b.appendChild(UI.icon(name));
      return b;
    });
  };

  P.draw = function () {
    var ch = this.channel(), st = this.st.type, open;
    this.el.className = !this.shown() ? 'off' : (this.on ? st : st === 'offair' ? 'gone' : 'stopped') + (this.screen.stage ? ' on-stage' : '');
    if (this.shown()) {
      if (!this.parts) this.build();
      open = this.parts[0];
      if (this.drawn !== ch.id) {             // the logo stays through every state: it isn't loaded again
        this.drawn = ch.id;
        open.innerHTML = '';
        open.appendChild(UI.disc(ch, 'small'));
        var text = open.appendChild(UI.el('div', 'rb-text')), country = this.ctx.catalog.countryByCode[ch.c];
        var line = text.appendChild(UI.el('div', 'rb-line')), waves = line.appendChild(UI.el('div', 'waves'));
        for (var i = 0; i < 4; i++) waves.appendChild(UI.el('i'));
        this.word = line.appendChild(UI.el('span'));
        var name = text.appendChild(UI.el('div', 'rb-name'));
        name.appendChild(UI.el('span', null, ch.n)).dir = 'auto';
        if (country) name.appendChild(UI.where(country));
      }
      this.word.textContent = !this.on ? (st === 'offair' ? 'Not on air right now' : 'Stopped') : st === 'playing' ? 'On air' : st === 'buffering' ? 'Buffering…' : 'Connecting…';
      if (this.playing !== this.on) {
        this.playing = this.on;
        this.parts[PLAY].innerHTML = '';
        this.parts[PLAY].appendChild(UI.icon(this.on ? 'stop' : 'play'));
        if (this.at >= 0) this.hints();
      }
    }
    this.changed();
  };

  P.hints = function () {
    UI.hints([['OK', ['Now playing', 'Previous station', this.on ? 'Stop' : 'Play', 'Next station'][this.at]], ['CH+/CH−', 'Change station'],
      ['', this.ctx.store.isFav(this.channel().id) ? 'Remove favorite' : 'Favorite', 'yellow'], ['Back', 'Leave the player']]);
  };

  P.focus = function (i) {
    if (this.at < 0) this.screen.rows.blur();
    this.drop();
    this.at = i;
    this.parts[i].classList.add('focused');
    this.hints();
  };
  // The focus goes elsewhere. back: to the tile it came from.
  P.drop = function (back) {
    if (this.at < 0) return;
    this.parts[this.at].classList.remove('focused');
    this.at = -1;
    if (!back) return;
    this.screen.hintsFor = this.screen.hinted = null;      // its hints are drawn again
    this.screen.rows.unblur();
  };

  P.zapKey = function (a) { this.step((a === 'chup') === (this.ctx.store.choice('chUp') === 'next') ? 1 : -1); };

  P.onAction = function (a) {
    var at = this.at;
    if (a === 'left' && at === 0) return false;             // opens the side menu
    if (a === 'left' || a === 'right') this.focus(Math.min(BUTTONS.length - 1, at + (a === 'left' ? -1 : 1)));
    else if (a === 'down' || a === 'back') { this.drop(true); this.screen.rows.focus(this.screen.rows.pos); }
    else if (a === 'chup' || a === 'chdown') this.zapKey(a);
    else if (a === 'fav') {
      this.ctx.toggleFav(this.channel());
      this.screen.onShow();                                 // the favorites on it
      this.focus(at);
    } else if (a === 'ok') {
      if (at === 0) this.ctx.openRadio();
      else if (at === PLAY) this.toggle();
      else this.step(at === 1 ? -1 : 1);
    }
    return true;
  };

  App.RadioBar = RadioBar;
})(window.App = window.App || {});
