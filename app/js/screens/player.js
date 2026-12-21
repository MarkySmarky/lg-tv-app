// Full-screen player. Shows what the shared tuner is doing: tuning in (with source fallback),
// playing (info bar), buffering (corner badge) or off-air (buttons; it never switches by itself).
(function (App) {
  'use strict';
  var UI = App.UI;
  var INFO_MS = 4000, STRIP_MS = 6000;

  function Player(ctx, list, index, onReturn, title) {
    var self = this;
    this.ctx = ctx;
    this.list = list;
    this.index = index;
    this.onReturn = onReturn || null;   // set when opened from a guide list
    this.listTitle = title || '';
    this.fullscreen = true;             // no side menu here
    this.st = { type: 'idle' };
    this.btn = 0;
    this.lastIndex = null;              // the channel before this one (Blue flips back)
    this.el = UI.el('div', 'screen player');
    this.state = UI.el('div', 'state');
    this.el.appendChild(this.state);
    this.infobar = UI.el('div', 'infobar');
    this.el.appendChild(this.infobar);
    this.strip = null; // the channel strip opened with OK / Left
    this.el.addEventListener('click', function (e) { if (e.target === self.el) self.showInfo(); });
  }

  Player.prototype.channel = function () { return this.list[this.index]; };
  Player.prototype.neighbour = function (d) {
    var n = this.list.length;
    return n > 1 ? this.list[(this.index + d + n) % n] : null;
  };

  Player.prototype.onShow = function () { this.start(); };

  Player.prototype.start = function () {
    var self = this, tuner = this.ctx.tuner;
    tuner.place(null);
    tuner.setMuted(false);
    tuner.tune(this.channel(), function (st) { self.onState(st); });
  };

  Player.prototype.onState = function (st) {
    var ch = this.channel(), store = this.ctx.store, before = this.st.type;
    this.st = st;
    if (st.type === 'offair' && this.strip) this.closeStrip(); // its buttons need the screen
    this.render();
    if (this.strip) this.drawStrip();
    if (st.type === 'playing') {
      store.clearFailed(ch.id);
      store.addRecent(ch.id);
      if (this.ctx.warm) this.ctx.warm([this.neighbour(1), this.neighbour(-1)]);  // CH+/CH- next
      if (before !== 'buffering') this.showInfo(); // a new channel, not the same one recovering
    } else if (st.type === 'offair') {
      store.markFailed(ch.id);
      this.hideInfo();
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
      box.appendChild(UI.plate(ch, 'big'));
      box.appendChild(UI.spinner('big'));
      box.appendChild(UI.el('div', 'msg', 'Tuning in to ' + ch.n + '…'));
      if (st.source > 1) {
        box.appendChild(UI.el('div', 'note', 'Source ' + (st.source - 1) + " didn't answer · trying source " + st.source + ' of ' + st.total));
        var bar = UI.el('div', 'bar'), fill = UI.el('i');
        fill.style.width = Math.round(100 * st.source / st.total) + '%';
        bar.appendChild(fill);
        box.appendChild(bar);
      }
      s.appendChild(box);
    } else if (st.type === 'buffering') {
      var b = UI.el('div', 'buffer-badge');
      b.appendChild(UI.spinner());
      b.appendChild(UI.el('span', null, st.note));
      s.appendChild(b);
    } else if (st.type === 'offair') {
      var c = UI.el('div', 'center');
      c.appendChild(UI.plate(ch, 'big grey'));
      var country = this.ctx.catalog.countryByCode[ch.c], words = App.Format.offAir(st.reason, ch, country ? country.name : '');
      c.appendChild(UI.el('div', 'msg', words.msg));
      c.appendChild(UI.el('div', 'note', words.note));
      var btns = UI.el('div', 'buttons'), next = this.neighbour(1);
      this.buttons = [];
      if (next) this.buttons.push(['Next channel: ' + next.n, function () { self.zap(1); }]);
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
    if (this.strip) { this.stripHints(); return; }
    if (t === 'tuning') UI.hints([['CH+/CH−', 'Skip to next channel'], ['Back', 'Cancel']]);
    else if (t === 'offair') UI.hints([['OK', 'Choose'], ['CH+/CH−', 'Change channel'], ['Back', 'Back']]);
    else UI.hints([]);
  };

  // i: show this channel of the list instead of the one playing (the strip's focus); keeps it up while the strip is open.
  Player.prototype.showInfo = function (i) {
    if (i === undefined) i = this.index;
    var ch = this.list[i], ctx = this.ctx, cat = ctx.catalog, bar = this.infobar, self = this;
    bar.innerHTML = '';
    bar.appendChild(UI.plate(ch, 'mini'));
    var mid = UI.el('div', 'mid');
    var title = UI.el('div', 'titleline');
    if (ch.o) title.appendChild(UI.el('span', 'num', String(ch.o)));
    title.appendChild(UI.el('span', 'title', ch.n));
    title.appendChild(UI.el('span', 'live', 'LIVE'));
    var q = App.Format.quality(this.st.type === 'playing' ? this.st.height : 0);
    if (q) title.appendChild(UI.el('span', 'chip', q));
    if (i !== this.index) title.appendChild(UI.el('span', 'chip peek', 'OK to watch'));
    if (ctx.store.isFav(ch.id)) title.appendChild(UI.el('span', 'chip fav', '★ Favorite'));
    mid.appendChild(title);
    var sub = UI.el('div', 'sub'), country = cat.countryByCode[ch.c];
    if (country) sub.appendChild(UI.where(country));
    var category = ch.k.length && cat.categoryById[ch.k[0]] ? cat.categoryById[ch.k[0]].name : '';
    sub.appendChild(UI.el('span', null, (country ? '· ' : '') +
      [category, (i + 1) + ' of ' + this.list.length].filter(Boolean).join(' · ')));
    mid.appendChild(sub);
    bar.appendChild(mid);
    if (App.Epg.ids[ch.id]) {
      App.Epg.lookup(ch.id, function (r) {
        if (!r || !mid.parentNode) return;
        var epg = UI.el('div', 'epg'), line = UI.el('div', 'now');
        line.appendChild(UI.el('b', null, 'NOW'));
        line.appendChild(UI.el('span', 'show', r.now.title));
        var bar2 = UI.el('i', 'prog'), fill = UI.el('i');
        fill.style.width = Math.round(100 * r.progress) + '%';
        bar2.appendChild(fill);
        line.appendChild(bar2);
        epg.appendChild(line);
        if (r.next) {
          var nx = UI.el('div', 'next');
          nx.appendChild(UI.el('b', null, 'NEXT ' + App.Epg.clock(r.next.since)));
          nx.appendChild(UI.el('span', 'show', r.next.title));
          epg.appendChild(nx);
        }
        mid.appendChild(epg);
      });
    }
    var next = this.neighbour(1), prev = this.neighbour(-1);
    if (next) {
      var nav = UI.el('div', 'nav');
      if (!this.strip) {   // the strip already shows the neighbours
        nav.appendChild(UI.el('div', null, 'CH+  ' + next.n));
        nav.appendChild(UI.el('div', null, 'CH−  ' + prev.n));
      }
      var last = this.lastIndex !== null ? this.list[this.lastIndex] : null;
      if (last) {
        var l = UI.el('div', 'last');
        l.appendChild(UI.el('i', 'blue-dot'));
        l.appendChild(document.createTextNode('Last: ' + last.n));
        nav.appendChild(l);
      }
      bar.appendChild(nav);
    }
    clearTimeout(this.infoTimer);
    if (this.strip) return; // the panel's big card shows all this
    bar.classList.add('show');
    if (!this.strip) this.infoTimer = setTimeout(function () { self.hideInfo(); }, INFO_MS);
  };

  Player.prototype.hideInfo = function () {
    clearTimeout(this.infoTimer);
    this.infobar.classList.remove('show');
  };

  Player.prototype.zap = function (delta) {
    var n = this.list.length;
    if (n < 2) return;
    // The strip stays up while the next channel tunes in, instead of a full-screen loader.
    if (!this.strip) this.openStrip(false);
    this.goTo((this.index + delta + n) % n);
    this.strip.at = this.index;
    this.moveStrip(0);
  };

  Player.prototype.goTo = function (i) {
    if (i === this.index) return;
    this.lastIndex = this.index;
    this.index = i;
    this.hideInfo();
    this.start();
  };

  // App went to the background (Home button / input switch): stop streaming; resume on return.
  Player.prototype.onVisibility = function (hidden) {
    if (hidden) this.ctx.tuner.stop(); else this.start();
  };

  // A column of neighbouring channels with what's on now, over the picture, the next channel above
  // (Up and CH+ both go up). Opened by zapping, Up/Down keep switching; opened with OK / Left (browse),
  // Up/Down look along it (the bar follows) and OK switches. Back or a quiet moment hides it.
  Player.prototype.openStrip = function (browse) {
    this.strip = { el: UI.el('div', 'strip'), at: this.index, browse: browse };
    var hdr = UI.el('div', 'shdr'), n = this.list.length;
    hdr.appendChild(UI.el('span', 'stitle', this.listTitle || 'Channels'));
    hdr.appendChild(UI.el('span', 'scount', n + (n === 1 ? ' channel' : ' channels')));
    hdr.appendChild(this.strip.clock = UI.el('span', 'sclock'));
    this.strip.el.appendChild(hdr);
    this.strip.el.appendChild(this.strip.list = UI.el('div', 'slist'));
    this.el.appendChild(this.strip.el);
    this.hideInfo();
    this.el.classList.add('with-strip');
    this.moveStrip(0);
    this.stripHints();
  };

  Player.prototype.stripHints = function () {
    UI.hints(this.strip.browse ? [['▲ ▼', 'Channels'], ['OK', 'Watch'], ['Back', 'Hide']]
      : [['▲ ▼', 'Switch'], ['OK', 'Browse'], ['Back', 'Hide']]);
  };

  Player.prototype.moveStrip = function (d) {
    var st = this.strip, n = this.list.length, self = this;
    st.at = (st.at + d + n) % n;
    this.drawStrip();
    if (d) {                                   // slide the column the way the focus went
      st.list.className = 'slist';
      void st.list.offsetWidth;
      st.list.className = 'slist ' + (d > 0 ? 'go-up' : 'go-down');
    }
    this.showInfo(st.at);
    clearTimeout(this.stripTimer);
    this.stripTimer = setTimeout(function () { self.closeStrip(); }, STRIP_MS);
  };

  Player.prototype.drawStrip = function () {
    var st = this.strip, n = this.list.length;
    var d = new Date();
    st.clock.textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    st.list.innerHTML = '';
    // Seven slots, highest on top, the focus always in the middle. A long list wraps around;
    // a short one leaves the slots past its ends empty, so no channel shows twice.
    for (var k = 0; k < 7; k++) {
      var off = 3 - k, i = st.at + off;
      if (n > 7) i = (i + n) % n;
      else if (i < 0 || i >= n) { st.list.appendChild(UI.el('div', 'stile empty')); continue; }
      var t = this.stripTile(i, i === st.at);
      t.classList.add('d' + Math.abs(off)); // fade with distance from the focus
      st.list.appendChild(t);
    }
  };

  // A row per channel; the focused one opens into a card: name, LIVE, what's on now and next.
  Player.prototype.stripTile = function (i, focused) {
    var ch = this.list[i], cur = i === this.index, ctx = this.ctx;
    var t = UI.el('div', 'stile' + (focused ? ' focused' : '') + (cur ? ' current' : ''));
    if (focused && ch.l) {      // the channel's own logo, blurred, tints the card
      var glow = UI.el('div', 'sglow');
      glow.style.backgroundImage = 'url("' + ch.l.replace(/"/g, '%22') + '")';
      t.appendChild(glow);
    }
    t.appendChild(UI.el('span', 'num', ch.o ? String(ch.o) : String(i + 1)));
    t.appendChild(UI.plate(ch, 'splate'));
    var body = UI.el('div', 'sbody'), head = UI.el('div', 'shead');
    head.appendChild(UI.el('span', 'sname', ch.n));
    if (focused) {
      head.appendChild(UI.el('span', 'live', 'LIVE'));
      if (ctx.store.isFav(ch.id)) head.appendChild(UI.el('span', 'star', '★'));
    }
    body.appendChild(head);
    if (cur && this.st.type === 'tuning') {
      var load = UI.el('div', 'snow loading');
      load.appendChild(UI.spinner());
      load.appendChild(document.createTextNode(' Tuning in…'));
      body.appendChild(load);
    } else if (cur) body.appendChild(UI.el('div', 'snow watching', '▶ Watching'));
    else if (focused) body.appendChild(UI.el('div', 'snow peek', 'OK to watch'));
    if (focused) {
      var cat = ctx.catalog, country = cat.countryByCode[ch.c], sub = UI.el('div', 'ssub');
      if (country) sub.appendChild(UI.where(country));
      var category = ch.k.length && cat.categoryById[ch.k[0]] ? cat.categoryById[ch.k[0]].name : '';
      if (category) sub.appendChild(UI.el('span', null, (country ? ' · ' : '') + category));
      body.appendChild(sub);
    }
    t.appendChild(body);
    if (App.Epg.ids[ch.id]) {
      App.Epg.lookup(ch.id, function (r) {
        if (!r) return;
        var epg = UI.el('div', 'sepg'), now = UI.el('div', 'snow show');
        if (focused) now.appendChild(UI.el('b', null, 'NOW'));
        now.appendChild(UI.el('span', null, r.now.title));
        epg.appendChild(now);
        var bar = UI.el('i', 'prog'), fill = UI.el('i');
        fill.style.width = Math.round(100 * r.progress) + '%';
        bar.appendChild(fill);
        if (focused) {
          var row = UI.el('div', 'sprog');
          row.appendChild(bar);
          row.appendChild(UI.el('span', 'stimes', App.Epg.clock(r.now.since) + ' – ' + App.Epg.clock(r.now.till)));
          epg.appendChild(row);
        } else epg.appendChild(bar);
        if (focused && r.next) {
          var nx = UI.el('div', 'snext');
          nx.appendChild(UI.el('b', null, 'NEXT ' + App.Epg.clock(r.next.since)));
          nx.appendChild(UI.el('span', null, r.next.title));
          epg.appendChild(nx);
        }
        body.appendChild(epg);
      });
    }
    return t;
  };

  Player.prototype.closeStrip = function () {
    if (!this.strip) return;
    clearTimeout(this.stripTimer);
    this.el.removeChild(this.strip.el);
    this.el.classList.remove('with-strip');
    this.strip = null;
    this.hideInfo();
    this.render();       // still tuning: the full-screen loader takes over
    this.renderHints();
  };

  Player.prototype.stripAction = function (a) {
    var st = this.strip;
    if (st.browse && (a === 'up' || a === 'down')) { this.moveStrip(a === 'up' ? 1 : -1); return true; }
    if (a === 'chup' || a === 'up' || a === 'chdown' || a === 'down') { this.zap(a === 'chup' || a === 'up' ? 1 : -1); return true; }
    if (a === 'left' || a === 'right') { return true; }
    if (a === 'ok' && !st.browse) { st.browse = true; this.moveStrip(0); this.stripHints(); return true; }
    var at = st.at;
    this.closeStrip();
    if (a === 'ok') { if (at === this.index) this.showInfo(); else this.goTo(at); return true; }
    if (a === 'back') return true;
    return this.onAction(a); // CH+/CH-, numbers, colours act as usual
  };

  Player.prototype.onAction = function (a) {
    if (this.strip) return this.stripAction(a);
    var off = this.st.type === 'offair';
    if (/^digit/.test(a)) { this.typeDigit(a.slice(5)); return true; }
    if (a === 'blue') { if (this.lastIndex !== null) this.goTo(this.lastIndex); return true; }
    if (a === 'chup' || a === 'up') { this.zap(1); return true; }
    if (a === 'chdown' || a === 'down') { this.zap(-1); return true; }
    if (off && (a === 'left' || a === 'right')) { this.focusButton(this.btn + (a === 'left' ? -1 : 1)); return true; }
    if (off && a === 'ok') { this.buttons[this.btn][1](); return true; }
    if ((a === 'ok' || a === 'left') && this.list.length > 1) { this.openStrip(true); return true; }
    if (a === 'ok' || a === 'left' || a === 'right') { this.showInfo(); return true; }
    if (a === 'fav') {
      this.ctx.toggleFav(this.channel());
      this.showInfo();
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
      UI.toast('No channel ' + n + ' in this list');
    }, this.typed.length >= 2 ? 0 : 1500);
  };

  Player.prototype.destroy = function () {
    clearTimeout(this.stripTimer);
    clearTimeout(this.typeTimer);
    clearTimeout(this.infoTimer);
    if (this.onReturn) this.onReturn(this.index); // the guide list takes the stream back
    else this.ctx.tuner.stop();
  };

  App.Screens = App.Screens || {};
  App.Screens.Player = Player;
})(window.App = window.App || {});
