// Home: a greeting, then Favorites, Recent (watched lately, not a favorite) and Browse (pinned
// countries and categories, then all of them). Each channel shows once. Before there is anything
// of the person's own, their country's channels come first.
(function (App) {
  'use strict';
  var UI = App.UI;
  var RECENT_SHOWN = 4;
  var START_SHOWN = 8;    // the country's channels at first launch, before "See all"
  var WARM_DELAY = 400;   // ms the focus rests on a channel before its stream is checked

  function Home(ctx) {
    this.ctx = ctx;
    this.section = 'home';
    this.el = UI.el('div', 'screen home');
    // The header: greeting and date.
    this.header = UI.el('div', 'header');
    var hi = UI.el('div', 'hero-hi');
    this.title = UI.el('h1');
    hi.appendChild(this.title);
    this.date = UI.el('div', 'hero-date');
    hi.appendChild(this.date);
    this.header.appendChild(hi);
    this.el.appendChild(this.header);
    this.timer = null;
    this.warmTimer = null;
    this.follow = false;   // watching from Home: come back to the channel it ended on
    this.rows = null;      // built by onShow
  }

  function nothing() {}

  // Full screen from Home, zapping through the channel's own country.
  Home.prototype.play = function (list, i) {
    this.follow = !list[i].r;   // stations are not in Recent
    this.ctx.play(list, i);
  };

  // Items: { id, make(), ok(), fav(), yellow: what fav does, for the hint bar }.
  Home.prototype.channelItems = function (list, showCountry) {
    var ctx = this.ctx, self = this;
    return list.map(function (ch, i) {
      return {
        id: ch.id, ch: ch, yellow: ctx.store.isFav(ch.id) ? 'Remove favorite' : 'Favorite',
        make: function () {
          return UI.channelTile(ch, ctx.store, { showCountry: showCountry, country: ctx.catalog.countryByCode[ch.c], card: true, mark: true });
        },
        ok: function () { self.play(list, i); },
        fav: function () { ctx.toggleFav(ch); }
      };
    });
  };

  Home.prototype.startRow = function () {
    var ctx = this.ctx, code = ctx.localCountry, list = ctx.catalog.listFor('country', code);
    var items = this.channelItems(list, false).slice(0, START_SHOWN);
    if (items.length) items.push({
      make: function () { return UI.actionTile('See all', App.Format.channels(list.length), 'more'); },
      ok: function () { ctx.openList('country', code); },
      fav: nothing
    });
    return { key: 'start', title: ctx.catalog.titleFor('country', code), cls: 'channels', fixed: true, items: items };
  };

  Home.prototype.browseRow = function () {
    var ctx = this.ctx, cat = ctx.catalog;
    var items = ctx.store.pins().filter(function (p) {   // a pinned country can leave the channel list
      return p.type === 'country' ? cat.countryByCode[p.id] : cat.categoryById[p.id];
    }).map(function (p) {
      return {
        id: p.type + ':' + p.id, yellow: 'Unpin',
        make: function () {
          return UI.roundTile(cat.titleFor(p.type, p.id), p.type === 'country' ? UI.flagArt(cat.countryByCode[p.id]) : UI.iconArt(p.id));
        },
        ok: function () { ctx.openList(p.type, p.id); },
        fav: function () { ctx.togglePin(p.type, p.id); }
      };
    });
    var pinned = items.length;
    items.push({
      id: 'countries',
      make: function () { return UI.roundTile('All countries', UI.iconArt('countries'), pinned ? 'apart' : ''); },
      ok: function () { ctx.openCountries(); },
      fav: nothing
    }, {
      id: 'categories',
      make: function () { return UI.roundTile('All categories', UI.iconArt('categories')); },
      ok: function () { ctx.openCategories(); },
      fav: nothing
    }, {
      id: 'radio',
      make: function () { return UI.roundTile('Radio', UI.iconArt('radio')); },
      ok: function () { ctx.goSection('radio'); },
      fav: nothing
    });
    return { key: 'browse', title: 'Browse', cls: 'browse', items: items };
  };

  Home.prototype.build = function () {
    var ctx = this.ctx, cat = ctx.catalog, store = ctx.store, self = this;
    var favorites = cat.listFor('favorites'), recent = cat.homeRecent(RECENT_SHOWN);
    var byKey = {
      favorites: { key: 'favorites', title: 'Favorites', cls: 'channels favorites', items: this.channelItems(favorites, true) },
      recent: { key: 'recent', title: 'Recent', cls: 'channels recent', items: this.channelItems(recent, true) },
      browse: this.browseRow()
    };
    // The person's layout: their order (empty rows included, so they keep their place), minus hidden.
    this.allKeys = App.Nav.arrangeRows(Object.keys(byKey), store.homeOrder());
    var rows = this.allKeys.map(function (k) { return byKey[k]; })
      .filter(function (row) { return row.items.length && !store.isHidden(row.key); });

    var channelsHidden = store.isHidden('favorites') && store.isHidden('recent');
    if (!favorites.length && !recent.length && !channelsHidden) {
      var start = this.startRow();
      if (start.items.length) rows.unshift(start);
    }
    if (!rows.length) {  // every row hidden: one tile brings them back (no hunting through Settings)
      rows.push({ key: 'empty', title: 'Home is empty', fixed: true, items: [{
        make: function () { return UI.actionTile('Show all rows', 'Bring back every Home row', 'all'); },
        ok: function () { store.resetHome(); self.onShow(); },
        fav: nothing
      }] });
    }

    // The focus stays on the same tile, even when it moved to another row; else about where it was.
    // At launch: the channel watched last.
    var was = this.rows && this.rows.pos, last = cat.listFor('recent')[0];
    this.pendingFocus = was ? { key: this.rows.rows[was.r].key, c: was.c, id: this.rows.current().id }
      : { key: rows[0].key, c: 0, id: last && last.id };
    if (this.rows) this.el.removeChild(this.rows.el);
    this.rows = new UI.Rows(rows, function (item) { self.onFocus(item); });
    this.el.appendChild(this.rows.el);   // focus needs layout (offsets): onShow does it, once attached
    this.tick();
  };

  // Focus the tile with this id. False: no such tile.
  Home.prototype.focusId = function (id) {
    var rows = this.rows.rows;
    for (var r = 0; id && r < rows.length; r++) {
      for (var c = 0; c < rows[r].items.length; c++) {
        if (rows[r].items[c].id === id) { this.rows.focus({ r: r, c: c }); return true; }
      }
    }
    return false;
  };

  // Resting on a channel checks its stream in the background, so OK starts on one that works.
  Home.prototype.onFocus = function (item) {
    var ctx = this.ctx;
    clearTimeout(this.warmTimer);
    ctx.bar.drop();
    if (item.ch) this.warmTimer = setTimeout(function () { ctx.warm([item.ch]); }, WARM_DELAY);
    if (this.hintsFor !== this.hintKey()) this.showHints();
  };

  // Everything the rows are made from, besides the channel list itself.
  Home.prototype.signature = function () {
    var d = this.ctx.store.d;
    return JSON.stringify([d.favorites, d.pins, d.recent, d.failed, d.home, d.settings, this.ctx.localCountry]);
  };

  // Every few seconds: the greeting and date.
  Home.prototype.tick = function () {
    var now = new Date();
    this.title.textContent = App.Format.greeting(now.getHours());
    this.date.textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  };

  Home.prototype.onHide = function () {
    clearInterval(this.timer);
    clearTimeout(this.warmTimer);
    this.timer = null;
    this.editing = false;
  };
  Home.prototype.destroy = Home.prototype.onHide;

  Home.prototype.onShow = function () {
    var self = this;
    clearInterval(this.timer);
    this.timer = setInterval(function () {
      self.tick();
    }, 10000);
    // Making every tile again costs the TV a freeze: only when something Home shows has changed.
    var sig = this.signature(), cat = this.ctx.catalog;
    if (sig !== this.builtSig || cat !== this.builtFrom) {
      this.build();
      this.builtSig = sig;
      this.builtFrom = cat;
      var p = this.pendingFocus;
      if (!this.focusId(p.id)) this.rows.restore(p.key, p.c);
    } else this.tick();
    if (this.follow) {
      var last = cat.listFor('recent')[0];
      if (last) this.focusId(last.id);
      this.follow = false;
    }
    this.showEditing();
  };

  Home.prototype.row = function () { return this.rows.rows[this.rows.pos.r]; };

  Home.prototype.showEditing = function () {
    var on = this.editing && this.rows.pos ? this.rows.pos.r : -1;
    this.rows.rowEls.forEach(function (el, r) { el.classList.toggle('editing', r === on); });  // the pointer may have left the edited row
    this.showHints();
  };

  // What the hint bar depends on: drawn again only when this changes, not on every move.
  Home.prototype.hintKey = function () {
    return [this.editing, this.row().key, this.rows.current().yellow].join();
  };

  Home.prototype.showHints = function () {
    var row = this.row(), yellow = this.rows.current().yellow, list;
    this.hintsFor = this.hintKey();
    if (this.editing) {
      list = [['updown', 'Move row'], ['', 'Hide row', 'yellow'], ['OK', 'Done']];
      if (row.key === 'favorites' && row.items.length > 1) list.unshift(['leftright', 'Move channel']);
    } else {
      list = [['OK', 'Open'], ['left', 'Menu']];
      if (yellow) list.push(['', yellow, 'yellow']);
      if (!row.fixed) list.push(['', 'Edit rows', 'blue']);
      list.push(['Back', 'Exit']);
    }
    UI.hints(list);
  };

  // Edit mode (Blue): Up/Down move the focused row, Left/Right the focused favorite, Yellow hides
  // the row, OK/Back/Blue finish.
  Home.prototype.onEdit = function (a) {
    var row = this.row(), store = this.ctx.store;
    if (a === 'up' || a === 'down') {
      var shown = this.rows.rows.map(function (x) { return x.key; });
      store.setHomeOrder(App.Nav.moveKey(this.allKeys, row.key, a, shown));
    } else if ((a === 'left' || a === 'right') && row.key === 'favorites') {
      var ids = row.items.map(function (x) { return x.id; });
      store.setFavorites(App.Nav.moveKey(store.favorites(), this.rows.current().id, a === 'left' ? 'up' : 'down', ids));
    } else if (a === 'fav') {
      store.hideRow(row.key);
      UI.toast('Hidden. Settings > Home shows it again');
      this.editing = false;
    } else if (a === 'ok' || a === 'back' || a === 'blue') {
      this.editing = false;
    }
    this.onShow();
    return true;  // every other key does nothing while editing
  };

  Home.prototype.onAction = function (a) {
    if (this.editing) return this.onEdit(a);
    if (a === 'blue') { if (!this.row().fixed) { this.editing = true; this.showEditing(); } return true; }
    if (a === 'ok') { this.rows.current().ok(); return true; }
    if (a === 'fav') { this.rows.current().fav(); this.onShow(); return true; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') return this.rows.move(a) || (a !== 'left' && a !== 'up');
    return false;
  };

  App.Screens = App.Screens || {};
  App.Screens.Home = Home;
})(window.App = window.App || {});
