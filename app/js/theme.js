// The colour theme: a class on <html>; its colours are in themes.css. Loaded in the head, so the
// first thing drawn already has the person's theme.
(function (App) {
  'use strict';
  var ALL = [
    { id: 'sunset', name: 'Sunset', about: 'Charcoal and amber' },
    { id: 'ocean', name: 'Ocean', about: 'Deep, clear blue' },
    { id: 'aurora', name: 'Aurora', about: 'Pine green and violet' },
    { id: 'velvet', name: 'Velvet', about: 'Plum and rose gold' },
    { id: 'black', name: 'Black', about: 'Pure black, for dark rooms' },
    { id: 'daylight', name: 'Daylight', about: 'Light, for bright rooms' }
  ];

  function find(id) { return ALL.filter(function (t) { return t.id === id; })[0] || ALL[0]; }

  function apply(id, root) { (root || document.documentElement).className = 'theme-' + find(id).id; }

  // Before the store exists: read the choice straight from where the store keeps it.
  function start(root, storage) {
    var id = '';
    try { id = JSON.parse((storage || window.localStorage).getItem('livetv.v1')).settings.theme; } catch (e) { /* nothing saved yet */ }
    apply(id, root);
  }

  App.Theme = { all: ALL, find: find, apply: apply, start: start };
  if (window.document) start();
})(window.App = window.App || {});
