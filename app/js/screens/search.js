// Search: type part of a name. Matching countries and categories show as a row; matching
// channels as a guide list with a live preview. Focusing the text field opens the TV keyboard.
(function (App) {
  'use strict';
  var UI = App.UI;
  var LIMIT = 300;

  function Search(ctx) {
    var self = this, timer = null;
    this.ctx = ctx;
    this.section = 'search';
    this.el = UI.el('div', 'screen list search');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, 'Search'));
    this.input = UI.el('input', 'search-input');
    this.input.type = 'text';
    this.input.placeholder = 'Channel, country or category…';
    header.appendChild(this.input);
    this.count = UI.el('div', 'count');
    header.appendChild(this.count);
    this.el.appendChild(header);
    this.found = UI.el('div', 'found');
    this.el.appendChild(this.found);
    this.zone = 'input';   // 'input' | 'row' | 'list'
    this.ri = 0;
    this.resumed = false;
    this.input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { self.runSearch(); }, 350);
    });
    this.input.addEventListener('click', function () { self.focusInput(); });
    this.runSearch();
  }

  Search.prototype.runSearch = function () {
    var ctx = this.ctx, self = this, q = this.input.value.trim();
    var r = ctx.catalog.searchAll(q, LIMIT);
    this.results = r.channels;
    this.buildRow(r.countries.map(function (c) { return { type: 'country', id: c.code, item: c }; })
      .concat(r.categories.map(function (k) { return { type: 'category', id: k.id, item: k }; })));
    if (this.panel) { this.panel.destroy(); this.el.removeChild(this.panel.el); }
    this.panel = new App.Screens.GuidePanel(ctx, {
      items: this.results, showCountry: true, height: this.row.length ? 544 : undefined,  // shorter under the matches row
      emptyText: q && !this.row.length ? 'Nothing matches “' + q + '”.' : '',
      onOk: function (i) { self.play(i); }
    });
    this.el.appendChild(this.panel.el);
    this.count.textContent = q ? App.Format.channels(this.results.length) + (this.results.length === LIMIT ? '+' : '') : '';
    if (this.zone !== 'input') this.focusInput();
  };

  Search.prototype.buildRow = function (row) {
    var self = this, ctx = this.ctx;
    this.row = row;
    this.found.innerHTML = '';
    this.found.style.display = row.length ? '' : 'none';
    if (!row.length) return;
    this.found.appendChild(UI.el('h2', null, 'Countries & categories'));
    var track = UI.el('div', 'track');
    this.rowEls = row.map(function (r, i) {
      var t = r.type === 'country' ? UI.countryTile(r.item, ctx.store) : UI.categoryTile(r.item, ctx.store);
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
    if (r) this.ctx.openList(r.type, r.id);
  };

  Search.prototype.leave = function () {
    this.input.classList.remove('focused');
    this.input.blur(); // closes the on-screen keyboard
    if (this.rowEls && this.rowEls[this.ri]) this.rowEls[this.ri].classList.remove('focused');
    this.panel.blur();
    this.el.classList.remove('in-list');
  };

  Search.prototype.focusInput = function () {
    this.leave();
    this.panel.stopPreview();
    this.zone = 'input';
    this.input.classList.add('focused');
    this.input.focus();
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
    else if (this.zone === 'row') { this.buildRow(this.row); this.focusRow(this.ri); }
    else {
      this.panel.grid.refreshAll();
      if (!this.resumed && !this.panel.previewing) this.panel.focusChanged();
    }
    this.resumed = false;
    UI.hints([['OK', 'Open'], ['down', 'Results'], ['', 'Favorite / Pin', 'yellow'], ['Back', 'Back']]);
  };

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
      if (a === 'down' || a === 'ok') { if (!this.focusRow(0)) this.focusList(); return true; }
      if (a === 'back') { this.input.blur(); return false; } // let the app go back
      return a === 'up';
    }
    if (this.zone === 'row') {
      var r = this.row[this.ri];
      if (a === 'left') { if (this.ri === 0) return false; this.focusRow(this.ri - 1); return true; }
      if (a === 'right') { this.focusRow(this.ri + 1); return true; }
      if (a === 'up') { this.focusInput(); return true; }
      if (a === 'down') { this.focusList(); return true; }
      if (a === 'ok') { this.openRow(this.ri); return true; }
      if (a === 'fav') {
        this.ctx.togglePin(r.type, r.id);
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
    if (a === 'right') return true;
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

  Search.prototype.destroy = function () { this.panel.destroy(); };

  App.Screens = App.Screens || {};
  App.Screens.Search = Search;
})(window.App = window.App || {});
