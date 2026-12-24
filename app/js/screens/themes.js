// Theme: seven cards, each a small picture of the app in that theme's own colours. OK applies one.
(function (App) {
  'use strict';
  var UI = App.UI;

  function Themes(ctx) {
    var self = this, all = App.Theme.all;
    this.ctx = ctx;
    this.section = 'settings';
    this.el = UI.el('div', 'screen themes-screen');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, 'Theme'));
    this.el.appendChild(header);
    this.grid = new UI.VirtualGrid({
      items: all, cols: 4, tileH: 366, rowGap: 26, colGap: 30, height: 830,
      make: function (t) { return self.card(t); },
      ok: function (t) { self.use(t); },
      onFocus: function (i) { self.hints(all[i]); }
    });
    this.el.appendChild(this.grid.el);
    this.grid.setIndex(all.indexOf(App.Theme.find(ctx.store.choice('theme'))));
  }

  // The theme's class on the picture gives everything in it that theme's colours.
  Themes.prototype.card = function (t) {
    var card = UI.el('div', 'tile'), mock = UI.el('div', 'tmock theme-' + t.id + (t.stage ? ' tm-stage' : '')), row = UI.el('div', 'tm-row');
    mock.appendChild(UI.el('i', 'tm-menu'));
    mock.appendChild(UI.el('div', 'tm-title', 'Live TV'));
    for (var i = 0; i < 3; i++) row.appendChild(UI.el('i', i ? '' : 'on'));
    mock.appendChild(row);
    mock.appendChild(UI.el('i', 'tm-bar'));
    card.appendChild(mock);
    card.appendChild(UI.el('div', 'name', t.name));
    card.appendChild(UI.el('div', 'sub', t.about));
    if (t.id === this.ctx.store.choice('theme')) card.appendChild(UI.favBadge('check'));
    return card;
  };

  Themes.prototype.use = function (t) {
    this.ctx.store.setChoice('theme', t.id);
    App.Theme.apply(t.id);
    this.grid.refreshAll();   // the check mark moves
  };

  Themes.prototype.onShow = function () { this.hints(this.grid.current()); };

  Themes.prototype.hints = function (t) {
    UI.hints([['OK', t.stage ? 'Use this theme and Home layout' : 'Use this theme'], ['Back', 'Settings']]);
  };

  Themes.prototype.onAction = function (a) {
    if (a === 'ok') { this.use(this.grid.current()); return true; }
    if (a === 'up' || a === 'down' || a === 'left' || a === 'right') return this.grid.move(a) || a !== 'left';
    return false;
  };

  App.Screens = App.Screens || {};
  App.Screens.Themes = Themes;
})(window.App = window.App || {});
