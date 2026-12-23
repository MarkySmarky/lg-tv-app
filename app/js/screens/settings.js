// Settings: a short list. OK changes the focused line; Clear favorites wants a second OK.
(function (App) {
  'use strict';
  var UI = App.UI;

  function Settings(ctx) {
    var store = ctx.store, self = this;
    this.ctx = ctx;
    this.section = 'settings';
    this.index = 0;
    this.armed = false;
    this.el = UI.el('div', 'screen settings');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, 'Settings'));
    this.el.appendChild(header);
    // [name, value(), ok()]
    this.items = [
      ['Start on the last channel', function () { return store.setting('resume') ? 'On' : 'Off'; },
        function () { store.setSetting('resume', !store.setting('resume')); }],
      ['Clock', function () { return store.setting('h12') ? '12-hour' : '24-hour'; },
        function () { store.setSetting('h12', !store.setting('h12')); App.Epg.h12 = store.setting('h12'); ctx.tick(); }],
      ['Get the channel list again', function () { return self.busy ? 'Getting it…' : ''; },
        function () {
          if (self.busy) return;
          self.busy = true;
          ctx.refreshList().then(function () { UI.toast('Channel list updated'); }, function () { UI.toast('Could not get the list. Is the TV online?'); })
            .then(function () { self.busy = false; self.draw(); });
        }],
      ['Forget off-air channels', function () { return ''; },
        function () { store.clearOffAir(); UI.toast('Every channel will be tried again'); }],
      ['Clear favorites', function () { return self.armed ? 'Press OK again to clear' : store.favorites().length + ' saved'; },
        function () {
          if (!self.armed) { self.armed = true; return; }
          self.armed = false;
          store.clearFavorites();
          UI.toast('Favorites cleared');
        }],
      ['Reset home rows', function () { return ''; },
        function () { store.resetHome(); UI.toast('Home rows reset'); }],
      ['Your country', function () {
        var c = ctx.catalog.countryByCode[ctx.localCountry];
        return (c ? c.name : 'Not set') + (store.country() ? '' : ' (from the TV)');
      }, function () { ctx.openCountries(function (c) { ctx.setCountry(c.code); ctx.back(); }); }],
      ['Countries on Home', function () {
        var az = store.setting('countriesAZ');
        return store.setting('countriesMixed') ? (az ? 'A–Z' : 'Most channels') : 'Yours & pinned, then ' + (az ? 'A–Z' : 'most channels');
      }, function () {  // OK steps through all four
        var az = store.setting('countriesAZ');
        if (az) store.setSetting('countriesMixed', !store.setting('countriesMixed'));
        store.setSetting('countriesAZ', !az);
      }]
    ];
    this.list = UI.el('div', 'settings-list');
    this.el.appendChild(this.list);
    this.about = UI.el('div', 'about');
    this.el.appendChild(this.about);
  }

  Settings.prototype.draw = function () {
    var self = this;
    this.list.textContent = '';
    this.items.forEach(function (it, i) {
      var row = UI.el('div', 'setting' + (i === self.index ? ' focused' : ''));
      row.appendChild(UI.el('span', 'sname', it[0]));
      row.appendChild(UI.el('span', 'sval', it[1]()));
      row.addEventListener('click', function () { self.index = i; self.onAction('ok'); });
      self.list.appendChild(row);
    });
    this.about.textContent = 'Live TV v' + App.config.version + ' · channel list from ' +
      String(this.ctx.catalog.data.updated).slice(0, 10) + ' · channels by iptv-org';
  };

  Settings.prototype.onShow = function () {
    this.draw();
    UI.hints([['OK', 'Change'], ['left', 'Menu'], ['Back', 'Home']]);
  };

  Settings.prototype.onAction = function (a) {
    if (a === 'up' || a === 'down') {
      var i = this.index + (a === 'up' ? -1 : 1);
      if (i < 0 || i >= this.items.length) return a === 'down';
      this.index = i; this.armed = false;
    } else if (a === 'ok') {
      this.items[this.index][2]();
    } else return false;
    this.draw();
    return true;
  };

  App.Screens = App.Screens || {};
  App.Screens.Settings = Settings;
})(window.App = window.App || {});
