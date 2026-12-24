// A desktop browser: `npm run serve`, Playwright and CI. Keyboard keys stand in for the remote.
// Not a TV (status "dev" in brand.json). The adapter contract is described in platforms/README.md.
(function (App) {
  'use strict';
  App.Platform = {
    id: 'browser',
    // Escape = Back, PageUp/PageDown = CH+/CH-, y = Yellow (favorite), b = Blue, r = Red (stop the radio).
    keys: { 27: 'back', 33: 'chup', 34: 'chdown', 82: 'red', 89: 'fav', 66: 'blue' },
    registerKeys: function () {},
    exit: function (win) { win.close(); },
    onResume: function () {}
  };
})(window.App = window.App || {});
