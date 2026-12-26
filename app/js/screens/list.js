// Guide lists: numbered channels with a live preview of the focused one.
(function (App) {
  'use strict';
  var UI = App.UI;
  var GRID = { cols: 5, tileH: 250, rowGap: 30, colGap: 30, height: 800 };

  function gridOpts(extra) {
    var o = {};
    for (var k in GRID) o[k] = GRID[k];
    for (var j in extra) o[j] = extra[j];
    return o;
  }

  // ----- Guide panel: numbered channel rows + a live preview of the focused one -----
  var PREVIEW = { left: 770, top: 170, width: 1120, height: 630 }; // screen px, the video's spot (.preview in styles.css)
  var LIST = { cols: 1, tileH: 92, rowGap: 8, colGap: 0, height: 844 };
  var PAGE = 8; // rows per CH+/CH- page

  // p: the show that search found on this channel, told instead of the country.
  function guideRow(ctx, ch, i, showCountry, p) {
    var t = UI.el('div', 'tile grow');
    t.appendChild(UI.el('div', 'num', String(i + 1)));
    t.appendChild(UI.plate(ch, 'lg'));
    var info = UI.el('div', 'info');
    info.appendChild(UI.el('div', 'name', ch.n));
    var country = ctx.catalog.countryByCode[ch.c];
    if (p) {
      var when = info.appendChild(UI.el('div', 'where'));
      when.appendChild(UI.el('span', 'found-show', p.title)).dir = 'auto';
      when.appendChild(UI.el('span', null, '\u00a0· ' + (Date.parse(p.since) <= Date.now() ? 'Now' : App.Epg.clock(p.since))));
    } else if (showCountry && country) info.appendChild(UI.where(country, ch.r && !ctx.stations));
    t.appendChild(info);
    if (ctx.store.isFav(ch.id)) t.appendChild(UI.favBadge('favorites'));
    if (ctx.store.isFailed(ch.id)) {
      t.classList.add('failed');
      t.appendChild(UI.el('div', 'badge off', 'May be off-air'));
    }
    return t;
  }

  // opts: {items, showCountry, place, onOk(i), emptyText, shows}
  // shows: optional, channel id -> the show to tell on its row.
  // place: the country in the page's title; its flag isn't shown again here.
  function GuidePanel(ctx, opts) {
    var self = this;
    this.ctx = ctx;
    this.o = opts;
    this.items = opts.items;
    this.place = opts.place;
    this.timer = null;
    this.el = UI.el('div', 'guide');
    this.grid = new UI.VirtualGrid(gridOpts({
      items: this.items, cols: LIST.cols, tileH: LIST.tileH, rowGap: LIST.rowGap, colGap: LIST.colGap,
      height: opts.height || LIST.height, emptyText: opts.emptyText,
      make: function (ch, i) { return guideRow(ctx, ch, i, opts.showCountry, opts.shows && opts.shows[ch.id]); },
      ok: function (ch, i) { opts.onOk(i); },
      onFocus: function () { self.focusChanged(); }
    }));
    this.grid.el.classList.add('guide-list');
    this.el.appendChild(this.grid.el);
    this.box = UI.el('div', 'preview');
    this.pstate = UI.el('div', 'pstate');
    this.box.appendChild(this.pstate);
    this.el.appendChild(this.box);
    this.info = UI.el('div', 'preview-info');
    this.el.appendChild(this.info);
    if (!this.items.length) this.el.classList.add('bare');  // no cards around nothing
  }

  GuidePanel.prototype.current = function () { return this.items[this.grid.index]; };
  Object.defineProperty(GuidePanel.prototype, 'index', { get: function () { return this.grid.index; } });

  GuidePanel.prototype.move = function (dir) { return this.grid.move(dir); };
  GuidePanel.prototype.page = function (delta) {
    if (!this.items.length) return;
    this.grid.setIndex(Math.max(0, Math.min(this.items.length - 1, this.grid.index + delta * PAGE)));
  };
  GuidePanel.prototype.focusFirst = function (i) { if (this.items.length) this.grid.setIndex(i || 0); };
  GuidePanel.prototype.blur = function () { this.grid.blur(); };
  GuidePanel.prototype.refocus = function () { if (this.items.length) this.grid.refocus(); };
  GuidePanel.prototype.refreshRow = function (i) { this.grid.refreshTile(i); };

  // Focus moved: drop the old preview at once, show the new channel's plate, tune after a rest.
  GuidePanel.prototype.focusChanged = function () {
    var ch = this.current();
    clearTimeout(this.timer);
    if (!ch) return;
    if (this.previewing && this.previewing !== ch.id) this.hushPreview();
    this.showInfo(ch);
    if (this.held()) return;
    if (this.previewing === ch.id) return;
    this.showState({ type: 'idle', channel: ch });
    var self = this, i = this.grid.index, items = this.items;
    clearTimeout(this.warmTimer);
    this.warmTimer = setTimeout(function () {          // the focused channel and its neighbours
      if (self.ctx.warm) self.ctx.warm([items[i], items[i + 1], items[i - 1]]);
    }, 150);
    this.timer = setTimeout(function () { self.startPreview(); }, App.config.previewDelay || 750);
  };

  GuidePanel.prototype.showInfo = function (ch) {
    var cat = this.ctx.catalog, info = this.info, country = cat.countryByCode[ch.c];
    var category = ch.k.length && cat.categoryById[ch.k[0]] ? cat.categoryById[ch.k[0]].name : '';
    var guided = !!App.Epg.ids[ch.id], who = UI.el('div', 'who');
    info.innerHTML = '';
    info.classList.toggle('has-guide', guided);             // known before the guide loads, so nothing jumps
    var title = who.appendChild(UI.el('div', 'title'));
    title.appendChild(UI.el('span', null, ch.n));
    if (country && !(this.place && this.place.code === country.code)) title.appendChild(UI.flag(country));
    who.appendChild(UI.el('div', 'sub', category));
    info.appendChild(who);
    var turn = this.infoTurn = (this.infoTurn || 0) + 1, self = this;
    if (!guided) return;
    function show(p) {
      var s = UI.el('div', 'show', p.title);
      s.setAttribute('dir', 'auto');                         // Hebrew and Arabic titles read right to left
      return s;
    }
    App.Epg.lookup(ch.id, function (r) {
      if (self.infoTurn !== turn) return;                    // the panel was redrawn while the guide loaded
      if (!r) { info.classList.remove('has-guide'); return; }
      var box = UI.el('div', 'onnow'), now = UI.el('div', 'now'), bar = UI.el('i', 'prog'), fill = UI.el('i'), later = UI.el('div', 'later');
      now.appendChild(show(r.now));
      now.appendChild(UI.el('div', 'times', App.Epg.clock(r.now.since) + ' – ' + App.Epg.clock(r.now.till)));
      box.appendChild(now);
      fill.style.width = Math.round(100 * r.progress) + '%';
      bar.appendChild(fill);
      box.appendChild(bar);
      r.list.slice(r.at + 1, r.at + 3).forEach(function (p) {
        var next = UI.el('div', 'next');
        next.appendChild(UI.el('div', 'at', App.Epg.clock(p.since)));
        next.appendChild(show(p));
        later.appendChild(next);
      });
      box.appendChild(later);
      info.appendChild(box);
    });
  };

  // ctx.bar may hold the preview back (the radio plays on, or was stopped): then the box says so.
  GuidePanel.prototype.held = function () {
    var ch = this.current(), st = ch && this.ctx.bar.holds(ch, this.ctx.stations);
    if (st) {
      clearTimeout(this.timer);
      clearTimeout(this.warmTimer);
      if (this.ctx.bar.on) this.previewing = null;    // the tuner is the radio's now: nothing here to stop or hush
      this.showState(st);
    }
    return !!st;
  };

  GuidePanel.prototype.startPreview = function () {
    var ch = this.current(), self = this, tuner = this.ctx.tuner, preview = this.ctx.store.choice('preview');
    if (!ch || this.held()) return;
    if (ch.r && (preview === 'silent' || this.silent)) preview = 'off';   // silent radio is no preview
    clearTimeout(this.timer);
    if (preview === 'off') { this.previewing = null; tuner.stop(); return; }  // back from the player: its sound ends here
    this.previewing = ch.id;
    tuner.place(this.spot || PREVIEW);
    tuner.setMuted(this.silent || preview === 'silent');
    tuner.tune(ch, function (st) { self.onState(ch, st); });
  };

  GuidePanel.prototype.stopPreview = function () {
    clearTimeout(this.timer);
    clearTimeout(this.warmTimer);
    if (this.previewing) this.ctx.tuner.stop();
    this.previewing = null;
  };

  GuidePanel.prototype.hushPreview = function () {
    clearTimeout(this.timer);
    clearTimeout(this.warmTimer);
    this.ctx.tuner.hush();
    this.previewing = null;
  };

  // Back from the player on channel i: focus it and keep its stream (no second tune-in).
  GuidePanel.prototype.resumeAt = function (i) {
    if (!this.items.length) return;
    this.previewing = null;
    this.grid.setIndex(Math.max(0, Math.min(i, this.items.length - 1)));
    this.startPreview();
  };

  GuidePanel.prototype.onState = function (ch, st) {
    var store = this.ctx.store;
    if (ch !== this.current()) return;
    this.showState(st);
    if (st.type === 'playing') store.clearFailed(ch.id);  // previews never count as watching
    if (st.type === 'offair') {
      this.previewing = null;
      store.markFailed(ch.id, st.reason);
      this.refreshRow(this.grid.index);                    // badge only: the order stays put
    }
  };

  GuidePanel.prototype.showState = function (st) {
    var p = this.pstate, ch = st.channel;
    p.className = 'pstate ' + st.type + (ch.r ? ' radio' : '');
    var key = st.station ? ch.id + ' ' + st.station.id : '';
    if (key && key === this.radioBox) return;              // the same words: a radio hiccup draws nothing again
    this.radioBox = key;
    if (ch.r && st.type !== 'offair') { this.showStation(st); return; }
    this.disc = '';
    p.innerHTML = '';
    var mid = UI.el('div', 'mid');
    // Idle shows the tuning card already, so the logo doesn't jump from full-box to card.
    if (st.type === 'idle') {
      mid.appendChild(UI.plate(ch, 'mini lit', true));
      if (st.station) mid.appendChild(radioLine(st.station));
      if (st.note) mid.appendChild(UI.el('div', 'note', st.note));
      if (st.station) mid.appendChild(this.stopButton());
    }
    if (st.type === 'tuning') {
      mid.appendChild(UI.plate(ch, 'mini lit', true));
      mid.appendChild(UI.el('div', 'note', st.source > 1 ? 'Trying source ' + st.source + ' of ' + st.total : 'Connecting…'));
      mid.appendChild(UI.loadbar());
    } else if (st.type === 'offair') {
      mid.appendChild(UI.el('div', 'msg', App.Format.offAirShort(st.reason)));
      mid.appendChild(UI.el('div', 'note', 'Streams come and go. Try another ' + (ch.r ? 'station.' : 'channel.')));
    } else if (st.type === 'buffering') {
      var b = UI.el('div', 'buffer-badge');
      b.appendChild(UI.spinner());
      b.appendChild(UI.el('span', null, st.note));
      p.appendChild(b);
    }
    p.appendChild(mid);
  };

  // "Radio is playing: <station>", with the player's sound bars.
  function radioLine(station) {
    var line = UI.el('div', 'radio-is playing');
    line.appendChild(UI.waves(4));
    line.appendChild(UI.el('span', null, 'Radio is playing: '));
    line.appendChild(UI.el('span', 'station', station.n)).dir = 'auto';
    return line;
  }

  GuidePanel.prototype.stopButton = function () {
    var self = this, b = UI.el('div', 'button stop-radio');
    b.appendChild(UI.el('i', 'red-key'));
    b.appendChild(UI.el('span', null, 'Stop radio'));
    b.addEventListener('click', function () { self.stopRadio(); });
    return b;
  };

  // The red button, or a click on the line that says so: the radio stops and the preview starts at once.
  GuidePanel.prototype.stopRadio = function () {
    if (!this.radioBox) return false;
    this.ctx.bar.stop();                                   // onRadio() follows, and takes the words away
    this.startPreview();
    return true;
  };

  // The radio played, stopped or changed. A preview it held back comes once it is off.
  GuidePanel.prototype.radioChanged = function () {
    var held = !!this.radioBox;
    if (!this.held() && held && !this.ctx.bar.on) {
      this.radioBox = '';
      this.focusChanged();
    }
  };

  // Radio: the logo stays through every state, so that it isn't loaded again.
  GuidePanel.prototype.showStation = function (st) {
    var p = this.pstate, ch = st.channel;
    if (this.disc !== ch.id) {
      this.disc = ch.id;
      p.innerHTML = '';
      var mid = p.appendChild(UI.el('div', 'mid'));
      mid.appendChild(UI.disc(ch, 'mini'));
      this.note = mid.appendChild(UI.el('div', 'note'));
      mid.appendChild(UI.loadbar());
    }
    this.note.textContent = st.type === 'tuning' ? 'Connecting…' : st.note || '';
  };

  GuidePanel.prototype.destroy = function () { this.stopPreview(); };

  // ----- Channel list screen (country / category / favorites / recent) -----
  // country: optional, a category list narrowed to one country (the pin still pins the whole category).
  // from: a narrowed list's picker underneath, 'Categories' (the default) or 'Countries'.
  function ChannelList(ctx, type, id, country, from) {
    var self = this;
    this.ctx = ctx; this.type = type; this.id = id; this.country = country || null;
    this.section = type === 'favorites' ? 'favorites' : null;
    this.el = UI.el('div', 'screen list');
    var header = UI.el('div', 'header');
    var place = this.place = ctx.catalog.countryByCode[type === 'country' ? id : this.country];
    header.appendChild(UI.title(ctx.catalog.titleFor(type, id, this.country), place, type === 'country' ? '' : ctx.catalog.titleFor(type, id)));
    this.count = UI.el('div', 'count');
    header.appendChild(this.count);
    this.buttons = [];  // [{ el, ok }], left to right
    this.bi = 0;
    function button(text, ok) {
      var el = UI.el('div', 'button', text), i = self.buttons.length;
      el.addEventListener('mouseenter', function () { self.focusHeader(i); });
      el.addEventListener('click', ok);
      self.buttons.push({ el: el, ok: ok });
      return header.appendChild(el);
    }
    // Narrow a country to a category, or a category to a country: a button, or ▶ from any row.
    // A narrowed list has no button: ▶ goes back to the picker it came from.
    this.narrow = null;      // what ▶ does
    this.narrowName = '';
    if (this.country) {
      this.narrowName = from || 'Categories';
      this.narrow = function () { ctx.back(); };
    } else if (type === 'country' && ctx.catalog.categoriesIn(id).length) {
      this.narrowName = 'Categories';
      this.narrow = function () { self.panel.stopPreview(); ctx.openCategories(id); };
      UI.label(button('', this.narrow), 'categories', 'Categories');
    } else if (type === 'category' && ctx.catalog.countriesIn(id).length) {
      this.narrowName = 'Countries';
      this.narrow = function () {
        self.panel.stopPreview();
        ctx.openCountries(function (c) { ctx.openList('category', id, c.code, 'Countries'); }, id);
      };
      UI.label(button('', this.narrow), 'countries', 'Countries');
    }
    this.pinBtn = null;
    if (type === 'country' || type === 'category') this.pinBtn = button('', function () { self.togglePin(); });
    this.el.appendChild(header);
    this.inHeader = false;
    this.resumed = false;
    this.build(0);
  }

  ChannelList.prototype.build = function (index) {
    var ctx = this.ctx, self = this;
    if (this.panel) { this.panel.stopPreview(); this.el.removeChild(this.panel.el); }
    this.list = ctx.catalog.listFor(this.type, this.id, this.country);
    this.count.textContent = App.Format.channels(this.list.length);
    var cat = ctx.catalog, hidden = !this.list.length && (cat.byCountry[this.id] || cat.byCategory[this.id]);
    this.panel = new GuidePanel(ctx, {
      items: this.list,
      showCountry: !this.place, place: this.place,
      emptyText: this.type === 'favorites' ? 'No favorites yet. Press Yellow on any channel to add it.'
        : hidden ? "Every channel here failed recently. Settings > Channels that didn't play shows them." : 'No channels.',
      onOk: function (i) { self.play(i); }
    });
    this.el.appendChild(this.panel.el);
    this.renderPin();
    if (this.list.length) this.panel.focusFirst(Math.min(index, this.list.length - 1));
    else if (this.pinBtn) this.focusHeader(0);
  };

  ChannelList.prototype.play = function (i) {
    var self = this;
    clearTimeout(this.panel.timer);
    this.ctx.play(this.list, i, function (endIndex) { self.resumed = true; self.panel.resumeAt(endIndex); },
      this.ctx.catalog.titleFor(this.type, this.id, this.country));
  };

  ChannelList.prototype.renderPin = function () {
    if (!this.pinBtn) return;
    UI.label(this.pinBtn, 'pin', this.ctx.store.isPinned(this.type, this.id) ? 'Unpin from Home' : 'Pin to Home');
  };

  ChannelList.prototype.focusHeader = function (i) {
    if (!this.buttons.length) return;
    this.inHeader = true;
    this.panel.blur();
    this.buttons[this.bi].el.classList.remove('focused');
    this.bi = i;
    this.buttons[i].el.classList.add('focused');
  };

  ChannelList.prototype.focusList = function () {
    if (!this.list.length) return;
    this.inHeader = false;
    if (this.buttons.length) this.buttons[this.bi].el.classList.remove('focused');
    this.panel.refocus();
  };

  ChannelList.prototype.togglePin = function () {
    this.ctx.togglePin(this.type, this.id);
    this.renderPin();
  };

  ChannelList.prototype.onShow = function () {
    // Favorites can change while watching; other lists keep their order until reopened.
    if (this.type === 'favorites' && this.panel.items.length !== this.ctx.catalog.listFor('favorites').length) {
      this.build(this.panel.index);
    } else if (this.list.length) {
      this.panel.grid.refreshAll();
      if (!this.resumed && !this.panel.previewing) this.panel.focusChanged();
    }
    this.resumed = false;
    if (this.inHeader) this.focusHeader(this.bi);
    UI.hints([['OK', 'Full screen'], ['left', 'Menu']].concat(this.narrow ? [['right', this.narrowName]] : [],
      [['CH+/CH−', 'Page'], ['', 'Favorite', 'yellow'], ['Back', 'Back']]));
  };

  ChannelList.prototype.onRadio = function () { this.panel.radioChanged(); };

  ChannelList.prototype.onHide = function () { clearTimeout(this.panel.timer); };

  ChannelList.prototype.onVisibility = function (hidden) {
    if (hidden) this.panel.stopPreview(); else this.panel.focusChanged();
  };

  ChannelList.prototype.onAction = function (a) {
    if (a === 'red') return this.panel.stopRadio();
    if (this.inHeader) {
      if (a === 'ok') { this.buttons[this.bi].ok(); return true; }
      if (a === 'down') { this.focusList(); return true; }
      if (a === 'left' && this.bi > 0) { this.focusHeader(this.bi - 1); return true; }
      if (a === 'right' && this.bi < this.buttons.length - 1) this.focusHeader(this.bi + 1);
      return a === 'right' || a === 'up' || a === 'fav';
    }
    if (a === 'up' || a === 'down') {
      if (!this.panel.move(a) && a === 'up') this.focusHeader(0);
      return true;
    }
    if (a === 'right') { if (this.narrow) this.narrow(); return true; }
    if (a === 'left') return false; // opens the side menu
    if (a === 'chup') { this.panel.page(1); return true; }
    if (a === 'chdown') { this.panel.page(-1); return true; }
    if (a === 'ok') { if (this.panel.current()) this.play(this.panel.index); return true; }
    if (a === 'fav') {
      var cur = this.panel.current();
      if (cur) {
        this.ctx.toggleFav(cur);
        if (this.type === 'favorites') this.build(this.panel.index); else this.panel.refreshRow(this.panel.index);
      }
      return true;
    }
    return false;
  };

  ChannelList.prototype.destroy = function () { this.panel.destroy(); };

  App.Screens = App.Screens || {};
  App.Screens.ChannelList = ChannelList;
  App.Screens.GuidePanel = GuidePanel;
  App.Screens.guideRow = guideRow;
  App.Screens.LIST = LIST;
  App.Screens.gridOpts = gridOpts;
})(window.App = window.App || {});
