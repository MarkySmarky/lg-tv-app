// Search: type part of a name. Matching countries and categories show as a row; matching
// channels, by name or by a show in their guide, as a guide list with a live preview. Focusing the text field opens the TV keyboard.
// Two sides, TV and radio; Right on the results changes sides. Radio is one country's stations: the one
// opened last, else the person's own, which is downloaded only when the radio side is first shown.
(function (App) {
  'use strict';
  var UI = App.UI;
  var LIMIT = 300;

  function Search(ctx, radio) {
    var self = this, timer = null;
    this.ctx = ctx;
    this.section = 'search';
    this.el = UI.el('div', 'screen list search');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, 'Search'));
    this.input = UI.el('input', 'search-input');
    this.input.type = 'text';
    this.input.placeholder = 'Channel, station or country…';
    header.appendChild(this.input);
    this.radio = this.wanted = !!radio;     // the side shown, and the one the person chose
    this.sides = [false, true].map(function (side) {
      var b = UI.el('div', 'button side');
      b.addEventListener('click', function () { self.turn(side); });
      return header.appendChild(b);
    });
    this.el.appendChild(header);
    this.found = UI.el('div', 'found');
    this.el.appendChild(this.found);
    this.zone = 'input';   // 'input' | 'side' | 'row' | 'list'
    this.ri = 0;
    this.resumed = false;
    this.input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { self.runSearch(false, true); }, 350);
    });
    this.input.addEventListener('click', function () { self.focusInput(); });
    this.runSearch();
  }

  // The other side, with the focus on its first result, or on its button until there is one.
  Search.prototype.turn = function (radio) {
    this.radio = this.wanted = radio;
    this.zone = 'side';
    this.runSearch();
    this.hints();
  };

  // Holding Right changes sides once, not back and forth.
  Search.prototype.flip = function () {
    var at = Date.now();
    if (at - (this.flipped || 0) > 400) this.turn(!this.radio);
    this.flipped = at;
    return true;
  };

  // While typing, the side the person was on shows, unless only the other one has something.
  Search.prototype.pickSide = function (tv, stations) {
    var n = [tv, stations].map(function (r) { return r ? r.channels.length + r.countries.length + r.categories.length : 0; });
    var radio = this.wanted ? !!n[1] || !n[0] || !stations : !n[0] && !!n[1];
    if (radio === this.radio) return;
    this.radio = radio;
    this.hints();
  };

  // The stations to search. Null: not here (yet); asks for them once.
  Search.prototype.stations = function () {
    var self = this, radio = this.ctx.radio;
    if (radio.current) return radio.current;
    if (!this.asked && this.ctx.localCountry) {
      this.asked = true;
      radio.load(this.ctx.localCountry).then(function () { if (!self.gone && self.radio) self.runSearch(); }, function () {
        self.asked = false;                                      // the next search asks again
        self.missing = true;
        if (!self.gone && self.radio) self.runSearch(true);
      });
    }
    return null;
  };

  // Adds the channels with a matching show to r, after the ones found by name. → channel id → its show.
  // The guides are asked for once, at the first search.
  Search.prototype.addShows = function (q, r) {
    var self = this, byId = this.ctx.catalog.byId, shows = {};
    if (!q) return shows;
    if (!this.guides) {
      this.guides = 'asked';
      App.Epg.load(Object.keys(App.Epg.ids).filter(function (id) { return byId[id]; }), function () {
        self.guides = 'here';
        if (self.gone) return;
        if (self.zone === 'input') self.runSearch(false, true);
        else if (self.zone === 'side') self.runSearch();
        else self.late = true;                                   // nothing moves under the focus: focusInput() shows them
      });
    }
    App.Epg.find(q, Date.now()).forEach(function (hit) {
      var ch = byId[hit.id];
      if (!ch || r.channels.indexOf(ch) >= 0) return;
      shows[hit.id] = hit.p;
      r.channels.push(ch);
    });
    return shows;
  };

  Search.prototype.label = function (i, name, r) {
    var n = r ? r.channels.length : 0;
    this.sides[i].textContent = name + (r && this.input.value.trim() ? ' · ' + n + (n >= LIMIT ? '+' : '') : '');
    this.sides[i].classList.toggle('on', this.radio === !!i);
  };

  // failed: the stations did not come, don't ask again now. typed: the text changed.
  Search.prototype.runSearch = function (failed, typed) {
    var self = this, q = this.input.value.trim(), radio = this.ctx.radio, none = { countries: [], categories: [], channels: [] };
    var tv = this.ctx.catalog.searchAll(q, LIMIT), stations = radio.current && radio.current.searchAll(q, LIMIT);
    var shows = this.addShows(q, tv);
    this.late = false;
    if (typed && q) this.pickSide(tv, stations);
    var cat = !this.radio ? null : failed ? radio.current : this.stations(), ctx = this.ctx, wait = this.radio && !cat;
    if (cat) ctx = App.stationsCtx(ctx, cat);
    this.side = ctx;
    var r = !this.radio ? tv : stations || none, code = radio.country || this.ctx.localCountry;
    this.label(0, 'TV', tv);
    this.label(1, 'Radio' + (code ? ' in ' + this.ctx.catalog.titleFor('country', code) : ''), stations);
    this.results = r.channels;
    this.buildRow(r.countries.map(function (c) { return { type: 'country', id: c.code, item: c }; })
      .concat(r.categories.map(function (k) { return { type: 'category', id: k.id, item: k }; })));
    if (this.panel) { this.panel.destroy(); this.el.removeChild(this.panel.el); }
    this.panel = new App.Screens.GuidePanel(ctx, {
      items: this.results, showCountry: !this.radio, shows: this.radio ? null : shows, height: this.row.length ? 544 : undefined,  // shorter under the matches row
      emptyText: wait ? (this.missing ? 'Could not get the stations. Is the TV online?' : 'Getting the stations…')
        : !this.radio && q && this.guides === 'asked' ? 'Looking in the TV guides…'
        : q && !this.row.length ? 'Nothing matches “' + q + '”. Press Down to search ' + (this.radio ? 'TV.' : 'radio.') : '',
      onOk: function (i) { self.play(i); }
    });
    this.el.appendChild(this.panel.el);
    this.missing = false;
    if (this.zone === 'side') { if (!this.focusRow(0) && !this.focusList()) this.focusSide(); }
    else if (this.zone !== 'input') this.focusInput();
  };

  Search.prototype.buildRow = function (row) {
    var self = this, ctx = this.side;
    this.row = row;
    this.found.innerHTML = '';
    this.found.style.display = row.length ? '' : 'none';
    if (!row.length) return;
    this.found.appendChild(UI.el('h2', null, this.radio ? 'Countries & genres' : 'Countries & categories'));
    var track = UI.el('div', 'track');
    this.rowEls = row.map(function (r, i) {
      var t = r.type === 'country' ? UI.countryTile(r.item, ctx.store, ctx.stations) : UI.categoryTile(r.item, ctx.store, ctx.stations);
      t.addEventListener('mouseenter', function () { self.focusRow(i); });
      t.addEventListener('click', function () { self.openRow(i); });
      return track.appendChild(t);
    });
    this.found.appendChild(track);
  };

  Search.prototype.play = function (i) {
    var self = this;
    clearTimeout(this.panel.timer);
    this.ctx.play(this.results, i, function (endIndex) { self.resumed = true; self.panel.resumeAt(endIndex); }, 'Search');
  };

  Search.prototype.openRow = function (i) {
    var r = this.row[i];
    if (r) this.side.openList(r.type, r.id);
  };

  Search.prototype.leave = function () {
    this.input.classList.remove('focused');
    this.input.blur(); // closes the on-screen keyboard
    if (this.rowEls && this.rowEls[this.ri]) this.rowEls[this.ri].classList.remove('focused');
    this.sides.forEach(function (b) { b.classList.remove('focused'); });
    this.panel.blur();
    this.el.classList.remove('in-list');
  };

  Search.prototype.focusInput = function () {
    this.leave();
    this.panel.stopPreview();
    this.zone = 'input';
    if (this.late) this.runSearch();
    this.input.classList.add('focused');
    this.input.focus();
  };

  // Not the text field: that would open the TV's keyboard.
  Search.prototype.focusSide = function () {
    this.leave();
    this.panel.stopPreview();
    this.zone = 'side';
    this.sides[+this.radio].classList.add('focused');
  };

  Search.prototype.focusRow = function (i) {
    if (!this.row.length) return false;
    this.leave();
    this.panel.stopPreview();
    this.zone = 'row';
    this.ri = Math.max(0, Math.min(i, this.row.length - 1));
    this.rowEls[this.ri].classList.add('focused');
    return true;
  };

  Search.prototype.focusList = function () {
    if (!this.results.length) return false;
    this.leave();
    this.zone = 'list';
    this.el.classList.add('in-list');
    this.panel.refocus();
    if (!this.panel.previewing) this.panel.focusChanged();
    return true;
  };

  Search.prototype.onShow = function () {
    if (this.zone === 'input') this.focusInput();
    else if (this.zone === 'side') this.focusSide();
    else if (this.zone === 'row') { this.buildRow(this.row); this.focusRow(this.ri); }
    else {
      this.panel.grid.refreshAll();
      if (!this.resumed && !this.panel.previewing) this.panel.focusChanged();
    }
    this.resumed = false;
    this.hints();
  };

  Search.prototype.hints = function () {
    UI.hints([['OK', 'Open'], ['down', 'Results'], ['right', this.radio ? 'TV results' : 'Radio results'],
      ['', this.radio ? 'Favorite' : 'Favorite / Pin', 'yellow'], ['Back', 'Back']]);
  };

  Search.prototype.onRadio = function () { if (this.zone === 'list') this.panel.radioChanged(); };

  Search.prototype.onHide = function () {
    this.input.blur();
    clearTimeout(this.panel.timer);
  };

  Search.prototype.onVisibility = function (hidden) {
    if (this.zone !== 'list') return;
    if (hidden) this.panel.stopPreview(); else this.panel.focusChanged();
  };

  Search.prototype.onAction = function (a) {
    if (this.zone === 'input') {
      if (a === 'down' || a === 'ok') {
        if (!this.focusRow(0) && !this.focusList() && a === 'down' && this.input.value.trim()) this.turn(!this.radio);
        return true;
      }
      if (a === 'back') { this.input.blur(); return false; } // let the app go back
      return a === 'up';
    }
    if (this.zone === 'side') {
      if (a === 'right' || a === 'left') { return a === 'left' && !this.radio ? false : this.flip(); }
      if (a === 'up' || a === 'ok') { this.focusInput(); return true; }
      return a === 'down';
    }
    if (this.zone === 'row') {
      var r = this.row[this.ri];
      if (a === 'left') { if (this.ri === 0) return false; this.focusRow(this.ri - 1); return true; }
      if (a === 'right') { if (this.ri === this.row.length - 1) return this.flip(); this.focusRow(this.ri + 1); return true; }
      if (a === 'up') { this.focusInput(); return true; }
      if (a === 'down') { this.focusList(); return true; }
      if (a === 'ok') { this.openRow(this.ri); return true; }
      if (a === 'fav') {
        this.side.togglePin(r.type, r.id);
        this.buildRow(this.row);
        this.focusRow(this.ri);
        return true;
      }
      return false;
    }
    if (a === 'up' || a === 'down') {
      if (!this.panel.move(a) && a === 'up') { if (!this.focusRow(this.ri)) this.focusInput(); }
      return true;
    }
    if (a === 'right') return this.flip();
    if (a === 'red') return this.panel.stopRadio();
    if (a === 'left') return false; // opens the side menu
    if (a === 'chup') { this.panel.page(1); return true; }
    if (a === 'chdown') { this.panel.page(-1); return true; }
    if (a === 'ok') { if (this.panel.current()) this.play(this.panel.index); return true; }
    if (a === 'fav') {
      var cur = this.panel.current();
      if (cur) { this.ctx.toggleFav(cur); this.panel.refreshRow(this.panel.index); }
      return true;
    }
    return false;
  };

  Search.prototype.destroy = function () { this.gone = true; this.panel.destroy(); };

  App.Screens = App.Screens || {};
  App.Screens.Search = Search;
})(window.App = window.App || {});
