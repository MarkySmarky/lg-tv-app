// A small log of what the player decided (probe answers, stalls, fixes, failures), kept on the TV
// across restarts. Read it from the web inspector: App.ctx.diag.dump().
(function (App) {
  'use strict';
  var KEY = 'livetv.diag', MAX = 200;

  // defer(fn): runs fn a little later (default 3 s), so a burst of entries is one write.
  function Diag(storage, now, defer) {
    this.storage = storage;
    this.now = now || function () { return Date.now(); };
    this.defer = defer || function (fn) { setTimeout(fn, 3000); };
    this.waiting = false;
    var saved = null;
    try { saved = JSON.parse(storage.getItem(KEY)); } catch (e) { saved = null; }
    this.list = Array.isArray(saved) ? saved.slice(-MAX) : [];
  }

  Diag.prototype.log = function (entry) {
    entry.t = this.now();
    this.list.push(entry);
    if (this.list.length > MAX) this.list.splice(0, this.list.length - MAX);
    if (this.waiting) return;
    this.waiting = true;
    var self = this;
    this.defer(function () { self.flush(); });
  };

  Diag.prototype.flush = function () {
    if (!this.waiting) return;
    this.waiting = false;
    try { this.storage.setItem(KEY, JSON.stringify(this.list)); } catch (e) { /* storage full: keep in memory */ }
  };

  Diag.prototype.dump = function () { return this.list.slice(); };

  App.Diag = Diag;
})(window.App = window.App || {});
