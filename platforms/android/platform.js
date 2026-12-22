// Android TV / Google TV / Fire TV / car head units. The adapter contract is described in platforms/README.md.
(function (App) {
  'use strict';
  // The Java wrapper forwards keys Android would swallow as a keydown with keyCode 1000 + KeyEvent code.
  // Fire TV remotes have no CH+/CH- or colour keys: fast-forward/rewind zap and Menu is the favorite.
  App.Platform = {
    id: 'android',
    keys: { 1004: 'back', 1166: 'chup', 1167: 'chdown', 1090: 'chup', 1089: 'chdown',
      1185: 'fav', 1082: 'fav', 1183: 'red', 1184: 'green', 1186: 'blue' },
    registerKeys: function () {},
    exit: function (win) {
      if (win.LiveTV && win.LiveTV.exit) { win.LiveTV.exit(); return; }
      win.close();
    },
    // The WebView fires 'visibilitychange', which the app already handles.
    onResume: function () {}
  };
})(window.App = window.App || {});
