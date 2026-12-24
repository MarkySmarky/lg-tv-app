// Settings: one list in groups. OK steps the focused line to its next choice; clearing wants a second OK.
(function (App) {
  'use strict';
  var UI = App.UI, HEIGHT = 836;   // of the list: down to the button hints

  // The second line of each setting, by its id. A line without one explains itself.
  var HELP = {
    preview: "Plays the channel you're on while you browse a list",
    barSeconds: 'How long the bar stays on screen after you change channel',
    chUp: 'CH- goes the other way',
    startOn: 'What you see first',
    favorites: 'Channels you starred',
    recent: 'Channels you watched lately',
    browse: 'Countries and categories',
    light: 'The soft glow behind Home',
    resetHome: 'Shows every row again, in the original order',
    country: 'Its channels come first',
    offAir: 'Show or hide channels that failed recently',
    refresh: 'Gets the newest channels now',
    forget: 'Clears the "didn\'t play" marks',
    history: 'Fills the Recent row on Home',
    clearHistory: 'Empties the Recent row',
    clearFavorites: 'Removes every star',
    theme: "The app's colours. Signal also changes the Home layout",
    motion: 'Turn off if the app feels slow',
    hints: 'The help line at the bottom of the screen'
  };

  function Settings(ctx) {
    this.ctx = ctx;
    this.section = 'settings';
    this.index = 0;
    this.armed = null;   // the line waiting for its second OK
    this.top = 0;
    this.el = UI.el('div', 'screen settings');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, 'Settings'));
    this.el.appendChild(header);
    this.list = UI.el('div', 'settings-list');
    this.inner = UI.el('div', 'settings-inner');
    this.list.appendChild(this.inner);
    this.el.appendChild(this.list);
    this.items = [];
  }

  // labels: the text for each of the setting's values. after: optional, runs once it has changed.
  Settings.prototype.choiceItem = function (group, key, name, labels, after) {
    var store = this.ctx.store;
    return { id: key, group: group, name: name,
      value: function () { return labels[store.choice(key)]; },
      ok: function () { store.nextChoice(key); if (after) after(); } };
  };

  // Deletes something: the first OK asks, the second does it.
  Settings.prototype.clearItem = function (id, name, value, clear, done) {
    var self = this;
    return { id: id, group: 'History', name: name,
      value: function () { return self.armed === id ? 'Press OK again to clear' : value(); },
      ok: function () {
        if (self.armed !== id) { self.armed = id; return; }
        self.armed = null;
        clear();
        UI.toast(done);
      } };
  };

  // [{ id, group, name, value(), ok() }], group by group.
  Settings.prototype.makeItems = function () {
    var ctx = this.ctx, store = ctx.store, self = this, theme = App.Theme.find(store.choice('theme'));
    function none() { return ''; }
    function noHistory(row) { return row === 'recent' && store.choice('history') === 'off'; }
    var rows = [['favorites', 'Favorites row'], ['recent', 'Recent row'], ['browse', 'Browse row']]
      .map(function (r) {
        return { id: r[0], group: 'Home', name: r[1],
          value: function () { return noHistory(r[0]) ? 'History is off' : store.isHidden(r[0]) ? 'Hidden' : 'Shown'; },
          ok: function () {
            if (noHistory(r[0])) UI.toast('Turn on "Remember what I watch" to see this row');
            else if (store.isHidden(r[0])) store.showRow(r[0]);
            else store.hideRow(r[0]);
          } };
      });
    return [
      this.choiceItem('Watching', 'preview', 'Preview in channel lists', { sound: 'With sound', silent: 'Silent', off: 'Off' }),
      this.choiceItem('Watching', 'barSeconds', 'Show the channel name for', { 6: '6 seconds', 3: '3 seconds', 10: '10 seconds' }),
      this.choiceItem('Watching', 'chUp', 'CH+ button goes to', { next: 'Next channel', previous: 'Previous channel' }),

      this.choiceItem('Start', 'startOn', 'When the app opens, show', { home: 'Home', last: 'Last channel', favorites: 'Favorites' })
    ].concat(rows, [
      theme.noLight ? { id: 'light', group: 'Home', name: 'Background light', value: function () { return 'Off in ' + theme.name; },
        ok: function () { UI.toast('The ' + theme.name + ' theme has no background light'); } }
        : this.choiceItem('Home', 'light', 'Background light', { sun: 'Follows the sun', evening: 'Always evening', plain: 'Plain' }, ctx.tick),
      { id: 'resetHome', group: 'Home', name: 'Reset home rows', value: none,
        ok: function () { store.resetHome(); UI.toast('Home rows reset'); } },

      { id: 'country', group: 'Lists', name: 'Your country',
        value: function () {
          var c = ctx.catalog.countryByCode[ctx.localCountry];
          return (c ? c.name : 'Not set') + (store.country() ? '' : ' (from the TV)');
        },
        ok: function () { ctx.openCountries(function (c) { ctx.setCountry(c.code); ctx.back(); }); } },
      this.choiceItem('Lists', 'offAir', "Channels that didn't play", { show: 'Shown', hide: 'Hidden' }),
      { id: 'refresh', group: 'Lists', name: 'Update the channel list',
        value: function () { return self.busy ? 'Getting it…' : ''; },
        ok: function () {
          if (self.busy) return;
          self.busy = true;
          ctx.refreshList().then(function () { UI.toast('Channel list updated'); }, function () { UI.toast('Could not get the list. Is the TV online?'); })
            .then(function () { self.busy = false; self.refresh(); });
        } },
      { id: 'forget', group: 'Lists', name: 'Try failed channels again', value: none,
        ok: function () { store.clearOffAir(); UI.toast('Every channel will be tried again'); } },

      this.choiceItem('History', 'history', 'Remember what I watch', { on: 'On', off: 'Off' }),
      this.clearItem('clearHistory', 'Clear history', none, function () { store.clearHistory(); }, 'History cleared'),
      this.clearItem('clearFavorites', 'Clear favorites', function () { return store.favorites().length + ' saved'; },
        function () { store.clearFavorites(); }, 'Favorites cleared'),

      { id: 'theme', group: 'Display', name: 'Theme', value: function () { return theme.name; }, ok: function () { ctx.openThemes(); } },
      { id: 'clock', group: 'Display', name: 'Clock',
        value: function () { return store.setting('h12') ? '12-hour' : '24-hour'; },
        ok: function () { store.setSetting('h12', !store.setting('h12')); App.Epg.h12 = store.setting('h12'); ctx.tick(); } },
      this.choiceItem('Display', 'motion', 'Animations', { on: 'On', off: 'Off' }, ctx.tick),
      this.choiceItem('Display', 'hints', 'Button hints', { on: 'On', off: 'Off' }, ctx.tick),

      { id: 'version', group: 'About', name: 'Version', value: function () { return App.config.version; }, ok: none },
      { id: 'list', group: 'About', name: 'Channel list',
        value: function () {
          return 'Updated ' + new Date(ctx.catalog.data.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
        }, ok: none },
      { id: 'legal', group: 'About', name: 'Legal and privacy', value: none, ok: function () { ctx.openLegal(); } }
    ]);
  };

  // Make the lines, keeping the focus on the same one.
  Settings.prototype.build = function () {
    var self = this, was = this.items[this.index], group = '';
    this.items = this.makeItems();
    this.inner.textContent = '';
    this.items.forEach(function (it, i) {
      if (was && it.id === was.id) self.index = i;
      if (it.group !== group) it.title = self.inner.appendChild(UI.el('h2', null, it.group));
      group = it.group;
      it.el = UI.el('div', 'setting');
      var text = it.el.appendChild(UI.el('div'));
      text.appendChild(UI.el('div', 'sname', it.name));
      if (HELP[it.id]) text.appendChild(UI.el('div', 'shelp', HELP[it.id]));
      it.val = it.el.appendChild(UI.el('span', 'sval'));
      it.el.addEventListener('click', function () { if (i !== self.index) self.armed = null; self.focus(i); self.onAction('ok'); });
      self.inner.appendChild(it.el);
    });
    this.refresh();
    this.focus(Math.min(this.index, this.items.length - 1));
  };

  Settings.prototype.refresh = function () {
    this.items.forEach(function (it) { it.val.textContent = it.value(); });
  };

  // Scrolls no more than needed, always to the start of a line; a group's first line brings its title along.
  // The list ends above a line that would be cut through its text.
  Settings.prototype.focus = function (i) {
    function start(it) { return (it.title || it.el).offsetTop; }
    var it = this.items[i], to = it.el.offsetTop + it.el.offsetHeight + 16;
    var top = Math.max(Math.min(this.top, start(it)), to - HEIGHT);
    this.items[this.index].el.classList.remove('focused');
    this.index = i;
    it.el.classList.add('focused');
    this.top = start(this.items.find(function (x) { return start(x) >= top; }));
    this.inner.style.transform = 'translateY(' + -this.top + 'px)';
    var end = this.top + HEIGHT - 98;   // a line's text ends 92px down
    var cut = this.items.find(function (x) { return x.el.offsetTop > end; });
    this.list.style.height = (cut ? Math.min(start(cut) - this.top, HEIGHT) : HEIGHT) + 'px';
  };

  Settings.prototype.onShow = function () {
    this.build();
    UI.hints([['OK', 'Change'], ['left', 'Menu'], ['Back', 'Home']]);
  };

  Settings.prototype.onAction = function (a) {
    if (a === 'up' || a === 'down') {
      var i = this.index + (a === 'up' ? -1 : 1);
      if (i < 0 || i >= this.items.length) return a === 'down';
      this.armed = null;
      this.focus(i);
    } else if (a === 'ok') {
      this.items[this.index].ok();
    } else return false;
    this.refresh();
    return true;
  };

  App.Screens = App.Screens || {};
  App.Screens.Settings = Settings;
})(window.App = window.App || {});
