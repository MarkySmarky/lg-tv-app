// Full-screen player. Shows what the shared tuner is doing: tuning in (with source fallback),
// playing (nothing over the picture), buffering (corner badge) or off-air (buttons; it never switches by itself).
(function (App) {
  'use strict';
  var UI = App.UI;
  var CARDS_MS = 250; // the focus rests this long before its programme cards are drawn (slow on a TV)
  var ZAP_MS = 300; // CH+/CH- pressed again within this: skip along, tune where it stops

  function Player(ctx, list, index, onReturn) {
    var self = this;
    this.ctx = ctx;
    this.list = list;
    this.index = index;
    this.onReturn = onReturn || null;   // set when opened from a guide list
    this.fullscreen = true;             // no side menu here
    this.unit = 'channel';
    this.st = { type: 'idle' };
    this.btn = 0;
    this.lastIndex = null;              // the channel before this one (Blue flips back)
    this.el = UI.el('div', 'screen player');
    this.state = UI.el('div', 'state');
    this.el.appendChild(this.state);
    this.strip = null; // the channel bar, opened with OK or an arrow
    this.el.addEventListener('click', function (e) { if (e.target === self.state && !self.strip) self.openStrip(); });
  }

  Player.prototype.channel = function () { return this.list[this.index]; };
  Player.prototype.neighbour = function (d) {
    var n = this.list.length;
    return n > 1 ? this.list[(this.index + d + n) % n] : null;
  };

  Player.prototype.onShow = function () { this.start(); };

  Player.prototype.start = function () {
    var self = this, tuner = this.ctx.tuner;
    this.endZap();
    tuner.place(null);
    tuner.setMuted(false);
    tuner.tune(this.channel(), function (st) { self.onState(st); });
  };

  Player.prototype.onState = function (st) {
    var ch = this.channel(), store = this.ctx.store;
    this.st = st;
    if (st.type === 'offair' && this.strip) this.closeStrip(); // its buttons need the screen
    this.render();
    if (this.strip) this.drawStrip();
    if (st.type === 'playing') {
      store.clearFailed(ch.id);
      store.addRecent(ch);
      if (this.ctx.warm) this.ctx.warm([this.neighbour(1), this.neighbour(-1)]);  // CH+/CH- next
    } else if (st.type === 'offair') {
      store.markFailed(ch.id, st.reason);
    }
    this.renderHints();
  };

  Player.prototype.render = function () {
    var st = this.st, ch = this.channel(), s = this.state, self = this;
    s.innerHTML = '';
    s.className = 'state ' + st.type;
    if (st.type === 'tuning' && this.strip) {
      // the strip's tile shows the loader
    } else if (st.type === 'tuning') {
      var box = UI.el('div', 'center');
      box.appendChild(UI.plate(ch, 'big lit', true));
      box.appendChild(UI.el('div', 'msg', ch.n));
      box.appendChild(UI.el('div', 'note', st.source > 1
        ? 'Source ' + (st.source - 1) + " didn't answer · trying " + st.source + ' of ' + st.total
        : 'Connecting…'));
      box.appendChild(UI.loadbar());
      s.appendChild(box);
    } else if (st.type === 'buffering') {
      var b = UI.el('div', 'buffer-badge');
      b.appendChild(UI.spinner());
      b.appendChild(UI.el('span', null, st.note));
      s.appendChild(b);
    } else if (st.type === 'offair') {
      var c = UI.el('div', 'center');
      c.appendChild(ch.r ? UI.stationPlate(ch, 'big lit grey', 96) : UI.plate(ch, 'big lit grey', true));
      var country = this.ctx.catalog.countryByCode[ch.c], words = App.Format.offAir(st.reason, ch, country ? country.name : '');
      c.appendChild(UI.el('div', 'msg', words.msg));
      c.appendChild(UI.el('div', 'note', words.note));
      var btns = UI.el('div', 'buttons'), next = this.neighbour(1);
      this.buttons = [];
      if (next) this.buttons.push(['Next ' + this.unit + ': ' + next.n, function () { self.zap(1); }]);
      this.buttons.push(['Try again', function () { self.ctx.tuner.stop(); self.start(); }]);
      this.buttons.push([this.onReturn ? 'Back to list' : 'Back to Home', function () { self.ctx.back(); }]);
      this.buttons.forEach(function (bt, i) {
        var e = UI.el('div', 'obtn', bt[0]);
        e.addEventListener('mouseenter', function () { self.focusButton(i); });
        e.addEventListener('click', function () { bt[1](); });
        btns.appendChild(e);
      });
      c.appendChild(btns);
      s.appendChild(c);
      this.focusButton(0);
    }
  };

  Player.prototype.focusButton = function (i) {
    var els = this.state.querySelectorAll('.obtn');
    if (!els.length) return;
    this.btn = Math.max(0, Math.min(i, els.length - 1));
    for (var k = 0; k < els.length; k++) els[k].classList.toggle('focused', k === this.btn);
  };

  Player.prototype.renderHints = function () {
    var t = this.st.type;
    if (this.strip) { UI.hints([]); return; }   // the bar sits where the hints go
    if (t === 'tuning') UI.hints([['CH+/CH−', 'Skip to next ' + this.unit], ['Back', 'Cancel']]);
    else if (t === 'offair') UI.hints([['OK', 'Choose'], ['CH+/CH−', 'Change ' + this.unit], ['Back', 'Back']]);
    else UI.hints([]);
  };

  Player.prototype.zap = function (delta) {
    var n = this.list.length;
    if (n < 2) return;
    // The strip stays up while the next channel tunes in, instead of a full-screen loader.
    if (!this.strip) this.openStrip();
    var self = this, to = (this.index + delta + n) % n, skipping = !!this.zapTimer;
    if (skipping) {                            // loading a stream stalls the TV: not for one skipped past
      if (to === this.lastIndex) this.lastIndex = this.index;
      this.index = to;
      this.ctx.tuner.hush();
      this.st = { type: 'tuning', channel: this.channel(), source: 1, total: 1 };
      this.render();
    } else this.goTo(to);
    this.endZap();
    this.zapTimer = setTimeout(function () {
      self.zapTimer = null;
      if (skipping) self.start();
    }, ZAP_MS);
    this.strip.at = this.index;
    this.moveStrip(0);
  };

  // CH+ goes on through the list, or back when Settings says so; CH- does the opposite.
  Player.prototype.zapKey = function (a) {
    this.zap((a === 'chup') === (this.ctx.store.choice('chUp') === 'next') ? 1 : -1);
  };

  Player.prototype.endZap = function () { clearTimeout(this.zapTimer); this.zapTimer = null; };

  Player.prototype.goTo = function (i) {
    if (i === this.index) return;
    this.lastIndex = this.index;
    this.index = i;
    this.start();
  };

  // App went to the background (Home button / input switch): stop streaming; resume on return.
  Player.prototype.onVisibility = function (hidden) {
    if (hidden) { this.endZap(); this.ctx.tuner.stop(); } else this.start();
  };

  // A bar along the bottom: neighbouring channels' logos in list order, and above them the focused
  // channel's programmes (nothing when it has no guide). Left/Right look along it while the channel
  // keeps playing, OK switches, CH+/CH- switch at once. Back or a quiet moment hides it.
  // The time stands on its top right corner.
  Player.prototype.openStrip = function () {
    this.strip = { el: UI.el('div', 'strip'), at: this.index, tiles: {} };   // tiles: list position -> element
    this.strip.el.appendChild(this.strip.cards = UI.el('div', 'scards'));
    this.strip.el.appendChild(this.strip.list = UI.el('div', 'slist'));
    this.strip.el.appendChild(this.strip.clock = UI.el('div', 'sclock'));
    this.el.appendChild(this.strip.el);
    this.moveStrip(0);
    this.renderHints();
  };

  Player.prototype.moveStrip = function (d) {
    var st = this.strip, n = this.list.length, self = this;
    st.at = Math.max(0, Math.min(n - 1, st.at + d)); // stops at the ends, like every other list
    this.drawStrip();
    this.drawCards();
    if (d && st.list.animate && this.ctx.store.choice('motion') === 'on') {                // slide the row the way the focus went
      st.list.animate([{ transform: 'translateX(' + (d > 0 ? 60 : -60) + 'px)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    clearTimeout(this.stripTimer);
    this.stripTimer = setTimeout(function () { self.closeStrip(); }, this.ctx.store.choice('barSeconds') * 1000);
  };

  Player.prototype.drawStrip = function () {
    var st = this.strip;
    UI.time(st.clock, new Date(), this.ctx.store.setting('h12'));
    // Nine slots, the focus always in the middle; slots past the list's ends stay empty. Tiles still
    // in view are kept: making them again reloads their logos, which froze the TV on every press.
    var from = st.at - 4, to = st.at + 4, i;
    for (i in st.tiles) if (i < from || i > to) { st.list.removeChild(st.tiles[i]); delete st.tiles[i]; }
    for (i = to; i >= from; i--) {
      if (!st.tiles[i]) st.tiles[i] = st.list.insertBefore(this.stripTile(i), st.tiles[i + 1] || null);
      if (this.list[i]) this.updateTile(st.tiles[i], i);
    }
  };

  Player.prototype.plate = function (ch) { return UI.plate(ch, 'splate', true); };

  Player.prototype.stripTile = function (i) {
    if (!this.list[i]) return UI.el('div', 'stile empty');
    var t = UI.el('div', 'stile'), self = this;
    t.addEventListener('click', function () { self.strip.at = i; self.stripAction('ok'); });
    t.appendChild(this.plate(this.list[i]));
    t.appendChild(UI.el('div', 'scap'));
    return t;
  };

  // Everything about a tile that changes while its logo stays: focus, playing, loading, caption.
  Player.prototype.updateTile = function (t, i) {
    var ch = this.list[i], cur = i === this.index, focused = i === this.strip.at;
    var plate = t.firstChild, cap = t.lastChild, spin = plate.querySelector('.spinner'), tuning = cur && this.st.type === 'tuning';
    t.className = 'stile' + (focused ? ' focused' : '') + (cur ? ' current' : '');
    if (tuning && !spin) plate.appendChild(UI.spinner());
    if (!tuning && spin) plate.removeChild(spin);
    cap.innerHTML = '';
    if (cur) cap.appendChild(UI.el('i', 'dot'));  // the channel playing now
    if (ch.o) cap.appendChild(UI.el('span', 'snum', String(ch.o)));
    if (focused) cap.appendChild(UI.el('span', 'sname', ch.n));
    if (focused && this.ctx.store.isFav(ch.id)) cap.appendChild(UI.el('span', 'star')).appendChild(UI.icon('favorites'));
  };

  // The show on now in the middle, two before and two after it.
  Player.prototype.drawCards = function () {
    var st = this.strip, ch = this.list[st.at], opening = !st.cardsFor;
    if (st.cardsFor === ch.id) return;
    st.cardsFor = ch.id;
    clearTimeout(this.cardsTimer);
    st.cards.innerHTML = '';                   // empty hides the row
    function fill() {
      App.Epg.lookup(ch.id, function (r) {
        if (!r || st.cardsFor !== ch.id) return; // the focus has moved on
        for (var i = r.at - 2; i <= r.at + 2; i++) {
          st.cards.appendChild(r.list[i] ? programmeCard(r.list[i], i === r.at ? r.progress : null) : UI.el('div', 'scard empty'));
        }
      });
    }
    if (opening) fill(); else this.cardsTimer = setTimeout(fill, CARDS_MS);
  };

  // progress: 0..1 for the show on now, null for the others.
  function programmeCard(p, progress) {
    var on = progress !== null, c = UI.el('div', 'scard' + (on ? ' now' : '')), src = App.Epg.picture(p, 360, 202);
    if (src) {
      var img = new Image();
      img.onload = function () { c.classList.add('has-pic'); };
      img.onerror = function () { c.removeChild(img); };
      img.src = src;
      c.appendChild(img);
    }
    var show = UI.el('div', 'show', p.title);
    show.dir = 'auto';
    c.appendChild(show);
    var times = UI.el('div', 'stimes');
    if (on) times.appendChild(UI.el('b', null, 'NOW'));
    times.appendChild(document.createTextNode(App.Epg.clock(p.since) + (on ? ' – ' + App.Epg.clock(p.till) : '')));
    c.appendChild(times);
    if (on) {
      var bar = UI.el('i', 'prog'), fill = UI.el('i');
      fill.style.width = Math.round(100 * progress) + '%';
      bar.appendChild(fill);
      c.appendChild(bar);
    }
    return c;
  }

  Player.prototype.closeStrip = function () {
    if (!this.strip) return;
    clearTimeout(this.stripTimer);
    clearTimeout(this.cardsTimer);
    this.el.removeChild(this.strip.el);
    this.strip = null;
    this.render();       // still tuning: the full-screen loader takes over
    this.renderHints();
  };

  Player.prototype.stripAction = function (a) {
    if (a === 'left' || a === 'right') { this.moveStrip(a === 'left' ? -1 : 1); return true; }
    if (a === 'chup' || a === 'chdown') { this.zapKey(a); return true; }
    if (a === 'up' || a === 'down') return true;
    var at = this.strip.at;
    this.closeStrip();
    if (a === 'ok') { this.goTo(at); return true; }
    if (a === 'back') return true;
    return this.onAction(a); // CH+/CH-, numbers, colours act as usual
  };

  Player.prototype.onAction = function (a) {
    if (this.strip) return this.stripAction(a);
    var off = this.st.type === 'offair';
    if (/^digit/.test(a)) { this.typeDigit(a.slice(5)); return true; }
    if (a === 'blue') { if (this.lastIndex !== null) this.goTo(this.lastIndex); return true; }
    if (a === 'chup' || a === 'chdown') { this.zapKey(a); return true; }
    if (a === 'up' || a === 'down') { this.openStrip(); return true; }
    if (off && (a === 'left' || a === 'right')) { this.focusButton(this.btn + (a === 'left' ? -1 : 1)); return true; }
    if (off && a === 'ok') { this.buttons[this.btn][1](); return true; }
    if (a === 'ok' || a === 'left' || a === 'right') { this.openStrip(); return true; }
    if (a === 'fav') {
      this.ctx.toggleFav(this.channel());
      return true;
    }
    return false;
  };

  // Number buttons: 1 then 1 = channel 11, after a short pause (like a cable box).
  Player.prototype.typeDigit = function (d) {
    var self = this;
    this.typed = (this.typed || '') + d;
    clearTimeout(this.typeTimer);
    this.typeTimer = setTimeout(function () {
      var n = Number(self.typed);
      self.typed = '';
      for (var i = 0; i < self.list.length; i++) if (self.list[i].o === n) { self.goTo(i); return; }
      var catalog = self.ctx.catalog;
      var same = (catalog.byCountry[self.channel().c] || []).filter(function (ch) { return ch.o === n; });
      UI.toast(same.length && !catalog.shown(same).length
        ? 'Channel ' + n + " failed recently. Settings > Channels that didn't play shows it."
        : 'No channel ' + n + ' in this list');
    }, this.typed.length >= 2 ? 0 : 1500);
  };

  Player.prototype.destroy = function () {
    clearTimeout(this.stripTimer);
    clearTimeout(this.cardsTimer);
    clearTimeout(this.typeTimer);
    this.endZap();
    if (this.onReturn) this.onReturn(this.index); // the guide list takes the stream back
    else this.ctx.tuner.stop();
  };

  App.Screens = App.Screens || {};
  App.Screens.Player = Player;
})(window.App = window.App || {});
