// Legal and privacy: what the app is and isn't, on one page. Says the same as the README's Disclaimer.
(function (App) {
  'use strict';
  var UI = App.UI;
  var TEXT = [
    ['Channels', "Live TV is a player. It doesn't host, store or publish any video or channel list. The TV gets the list of public streams from " +
      'iptv-org and plays each one from the station\'s own server. The stations are responsible for their streams. Use Live TV only where watching them is allowed.'],
    ['Names and logos', 'Channel names and logos belong to their owners. Live TV is not affiliated with the stations, iptv-org or the maker of this TV.'],
    ['Privacy', 'No account, no ads and no tracking. Your favorites, history and settings stay on this TV. ' +
      'The servers that send the channel list, pictures, programme guide and streams can see your internet address, like any website you visit.'],
    ['License', 'Live TV is free and open source, under the MIT License. It comes as is, without any warranty. The channel data from iptv-org is released under the Unlicense.']
  ];

  function Legal() {
    this.section = 'settings';
    this.el = UI.el('div', 'screen legal');
    var header = UI.el('div', 'header');
    header.appendChild(UI.el('h1', null, 'Legal and privacy'));
    this.el.appendChild(header);
    TEXT.forEach(function (t) {
      this.el.appendChild(UI.el('h2', null, t[0]));
      this.el.appendChild(UI.el('p', null, t[1]));
    }, this);
  }

  Legal.prototype.onShow = function () { UI.hints([['left', 'Menu'], ['Back', 'Settings']]); };
  Legal.prototype.onAction = function (a) { return a === 'up' || a === 'down' || a === 'right' || a === 'ok'; };

  App.Screens = App.Screens || {};
  App.Screens.Legal = Legal;
})(window.App = window.App || {});
