// Remote-control keys. Arrows and OK are the same on every TV; each brand adds its own Back,
// CH+/CH- and colour-button codes in platforms/<brand>/platform.js (App.Platform.keys).
(function (App) {
  'use strict';
  var SHARED = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok' };
  for (var d = 0; d <= 9; d++) SHARED[48 + d] = 'digit' + d; // number buttons

  function actionFor(e, inInput) {
    var brand = (App.Platform && App.Platform.keys) || {};
    var a = SHARED[e.keyCode] || brand[e.keyCode] || null;
    if (inInput) {
      // Typing in a text field: only these keys leave the field.
      return (a === 'up' || a === 'down' || a === 'back' || a === 'ok') ? a : null;
    }
    return a;
  }

  App.Keys = { actionFor: actionFor };
})(window.App = window.App || {});
