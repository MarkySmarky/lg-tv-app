// Full-screen player. Shows what the shared tuner is doing: tuning in (with source fallback),
// playing (info bar), buffering (corner badge) or off-air (buttons; it never switches by itself).
(function (App) {
  'use strict';
  var UI = App.UI;
  var INFO_MS = 4000;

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
    this.guide = null; // the channel list opened with Left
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
    this.render();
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
    if (st.type === 'tuning') {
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
    if (t === 'tuning') UI.hints([['CH+/CH−', 'Skip to next channel'], ['Back', 'Cancel']]);
    else if (t === 'offair') UI.hints([['OK', 'Choose'], ['CH+/CH−', 'Change channel'], ['Back', 'Back']]);
    else UI.hints([]);
  };

  Player.prototype.showInfo = function () {
    var ch = this.channel(), ctx = this.ctx, cat = ctx.catalog, bar = this.infobar, self = this;
    bar.innerHTML = '';
    bar.appendChild(UI.plate(ch, 'mini'));
    var mid = UI.el('div', 'mid');
    var title = UI.el('div', 'titleline');
    if (ch.o) title.appendChild(UI.el('span', 'num', String(ch.o)));
    title.appendChild(UI.el('span', 'title', ch.n));
    title.appendChild(UI.el('span', 'live', 'LIVE'));
    var q = App.Format.quality(this.st.type === 'playing' ? this.st.height : 0);
    if (q) title.appendChild(UI.el('span', 'chip', q));
    if (ctx.store.isFav(ch.id)) title.appendChild(UI.el('span', 'chip fav', '★ Favorite'));
    mid.appendChild(title);
    var sub = UI.el('div', 'sub'), country = cat.countryByCode[ch.c];
    if (country) sub.appendChild(UI.where(country));
    var category = ch.k.length && cat.categoryById[ch.k[0]] ? cat.categoryById[ch.k[0]].name : '';
    sub.appendChild(UI.el('span', null, (country ? '· ' : '') +
      [category, (this.index + 1) + ' of ' + this.list.length].filter(Boolean).join(' · ')));
    mid.appendChild(sub);
    bar.appendChild(mid);
    if (App.Epg.ids[ch.id]) {
      App.Epg.lookup(ch.id, function (r) {
        if (!r || self.channel() !== ch || !mid.parentNode) return;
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
      nav.appendChild(UI.el('div', null, 'CH+  ' + next.n));
      nav.appendChild(UI.el('div', null, 'CH−  ' + prev.n));
      var last = this.lastIndex !== null ? this.list[this.lastIndex] : null;
      if (last) {
        var l = UI.el('div', 'last');
        l.appendChild(UI.el('i', 'blue-dot'));
        l.appendChild(document.createTextNode('Last: ' + last.n));
        nav.appendChild(l);
      }
      bar.appendChild(nav);
    }
    bar.classList.add('show');
    clearTimeout(this.infoTimer);
    this.infoTimer = setTimeout(function () { self.hideInfo(); }, INFO_MS);
  };

  Player.prototype.hideInfo = function () {
    clearTimeout(this.infoTimer);
    this.infobar.classList.remove('show');
  };

  Player.prototype.zap = function (delta) {
    var n = this.list.length;
    if (n < 2) return;
    this.goTo((this.index + delta + n) % n);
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

  // Left: the current list slides in over the picture; the video keeps playing behind it.
  Player.prototype.openGuide = function () {
    var self = this, ctx = this.ctx, S = App.Screens;
    this.hideInfo();
    var g = UI.el('div', 'player-guide');
    g.appendChild(UI.el('div', 'head', [this.listTitle, App.Format.channels(this.list.length)].filter(Boolean).join(' · ')));
    var playing = this.index;
    var grid = new UI.VirtualGrid({
      items: this.list, cols: 1, tileH: S.LIST.tileH, rowGap: S.LIST.rowGap, colGap: S.LIST.colGap, height: 840,
      make: function (ch, i) {
        var row = S.guideRow(ctx, ch, i, false);
        if (i === playing) row.appendChild(UI.el('div', 'watching', '▶ watching'));
        return row;
      },
      ok: function (ch, i) { self.pick(i); }
    });
    g.appendChild(grid.el);
    this.el.appendChild(g);
    grid.setIndex(this.index);
    this.guide = { el: g, grid: grid };
    UI.hints([['OK', 'Switch channel'], ['Back', 'Hide list']]);
  };

  Player.prototype.closeGuide = function () {
    if (!this.guide) return;
    this.el.removeChild(this.guide.el);
    this.guide = null;
    this.renderHints();
  };

  Player.prototype.pick = function (i) {
    this.closeGuide();
    if (i === this.index) { this.showInfo(); return; }
    this.goTo(i);
  };

  Player.prototype.guideAction = function (a) {
    var grid = this.guide.grid;
    if (a === 'up' || a === 'down') grid.move(a);
    else if (a === 'ok') this.pick(grid.index);
    else if (a === 'back' || a === 'right') this.closeGuide();
    else if (a === 'chup' || a === 'chdown') { this.closeGuide(); this.zap(a === 'chup' ? 1 : -1); }
    return true;
  };

  Player.prototype.onAction = function (a) {
    if (this.guide) return this.guideAction(a);
    var off = this.st.type === 'offair';
    if (/^digit/.test(a)) { this.typeDigit(a.slice(5)); return true; }
    if (a === 'blue') { if (this.lastIndex !== null) this.goTo(this.lastIndex); return true; }
    if (a === 'chup' || a === 'up') { this.zap(1); return true; }
    if (a === 'chdown' || a === 'down') { this.zap(-1); return true; }
    if (off && (a === 'left' || a === 'right')) { this.focusButton(this.btn + (a === 'left' ? -1 : 1)); return true; }
    if (off && a === 'ok') { this.buttons[this.btn][1](); return true; }
    if (a === 'left' && this.list.length > 1) { this.openGuide(); return true; }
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
    clearTimeout(this.typeTimer);
    clearTimeout(this.infoTimer);
    if (this.onReturn) this.onReturn(this.index); // the guide list takes the stream back
    else this.ctx.tuner.stop();
  };

  App.Screens = App.Screens || {};
  App.Screens.Player = Player;
})(window.App = window.App || {});
