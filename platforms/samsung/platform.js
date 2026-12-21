// Samsung (Tizen) TVs. The adapter contract is described in platforms/README.md.
(function (App) {
  'use strict';
  // Samsung only sends these buttons to an app that asks for them (arrows, OK and Back come anyway).
  var TIZEN_KEYS = ['ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

  App.Platform = {
    id: 'samsung',
    keys: { 10009: 'back', 427: 'chup', 428: 'chdown', 405: 'fav', 403: 'red', 404: 'green', 406: 'blue' },
    registerKeys: function (win) {
      var t = win.tizen;
      if (!t || !t.tvinputdevice) return;
      try { t.tvinputdevice.registerKeyBatch(TIZEN_KEYS); } catch (e) { /* the app still works without them */ }
    },
    exit: function (win) {
      var t = win.tizen;
      if (t && t.application) { t.application.getCurrentApplication().exit(); return; }
      win.close();
    },
    // Tizen reports coming back through 'visibilitychange', which the app already handles.
    onResume: function () {}
  };
})(window.App = window.App || {});
