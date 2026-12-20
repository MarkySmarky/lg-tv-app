// LG (webOS) TVs. The adapter contract is described in platforms/README.md.
(function (App) {
  'use strict';
  App.Platform = {
    id: 'lg',
    // Back, CH+/CH- and the colour buttons on the LG remote (arrows and OK are shared).
    keys: { 461: 'back', 33: 'chup', 34: 'chdown', 405: 'fav', 403: 'red', 404: 'green', 406: 'blue' },
    // webOS sends every remote button to the app without asking.
    registerKeys: function () {},
    exit: function (win) { win.close(); },
    // Opening the app from the home bar while it runs fires 'webOSRelaunch', not a page load.
    onResume: function (win, fn) {
      if (win.document) win.document.addEventListener('webOSRelaunch', fn);
    }
  };
})(window.App = window.App || {});
