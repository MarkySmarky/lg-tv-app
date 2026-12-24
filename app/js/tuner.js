// The app's one <video>. Tunes a channel by trying its sources in order, watches for stalls,
// and reports what's happening as a state object. Screens decide how to show it.
// The same element is moved between the guide's preview box and full screen (place), so going
// full screen never re-tunes. Proven on webOS 5 in the 2026-12-18 spike.
(function (App) {
  'use strict';

  var DEFAULTS = { startTimeout: 12000, probedStartMs: 8000, radioStartMs: 20000, probeMs: 4000, stallDelay: 600, stuckMs: 10000, liveOffset: 16,
    pollMs: 250, stallMs: 1500, seekGraceMs: 8000, rungMs: 1000, driftCooldownMs: 5000 };
  // Order to try URLs in, by what the probe found. Missing kinds are never tried.
  var RANK = { alive: 0, unprobed: 1, unknown: 1, pending: 1, transient: 2 };
  var LIVE = { tuning: true, playing: true, buffering: true };
  var FAILED = { dead: true, forbidden: true, invalid: true };

  function Tuner(video, opts) {
    this.video = video;
    this.opts = opts || {};
    this.timers = this.opts.timers || {
      set: function (fn, ms) { return window.setTimeout(fn, ms); },
      clear: function (id) { window.clearTimeout(id); }
    };
    this.state = { type: 'idle' };
    this.channel = null;
    this.listener = null;
    this.idx = 0;
    this.order = [];           // [{u, kind, target, holdBack, stream}] URLs to try, best first
    this.tuneId = 0;           // bumped on every tune/stop: late probe answers are ignored
    this.noted = {};           // URLs whose probe failure is already in memory, this tune
    this.probeOut = false;     // the check of this tune's URLs has not finished
    this.verdictDue = false;   // every URL failed; off-air as soon as the check says why
    this.attempt = 0;          // bumped on every load/stop: stale timers and events are ignored
    this.failedAttempt = -1;   // a source can report several errors: act on the first only
    this.curSrc = null;
    this.reconnected = false;  // one reload of the same source per stall before moving on
    this.stallAt = null;       // picture time when a mid-play stall began
    this.positioned = false;   // this load jumped back from the live edge already (once per load)
    this.ownSeek = false;      // a seek we made is refilling the buffer, until the picture moves
                               // ('seeked' is no sign: webOS fires it before it refills)
    this.timer = this.stallTimer = this.stuckTimer = this.pollTimer = null;
    this.stall = null;         // {ms, endAt, nudges, lastRung} while the picture is stuck
    this.lastT = 0;            // picture time at the last poll
    this.extra = 0;            // seconds added to the cushion after stalls on this channel
    this.driftWait = 0;        // ms until the next drift correction is allowed
    this.stillMs = 0;          // how long the picture has not moved
    var self = this;
    video.addEventListener('playing', function () { self.onPlaying(); });
    video.addEventListener('error', function () { self.onError(); });
    video.addEventListener('ended', function () { self.onError(); });
    // Only 'waiting' means the picture stopped. 'stalled' just means no new data for ~3s, which
    // live streams do between chunks while the picture plays on from the buffer.
    video.addEventListener('waiting', function () { self.onStall(); });
    video.addEventListener('timeupdate', function () { self.onProgress(); });
  }

  // Read at use time: tests and e2e change App.config after the tuner exists.
  Tuner.prototype.opt = function (k) {
    if (this.opts[k]) return this.opts[k];
    return (App.config && App.config[k]) || DEFAULTS[k];
  };

  Tuner.prototype.log = function (ev, d) {
    if (!this.opts.log) return;
    var m = /^[a-z]+:\/\/([^\/:?#]+)/i.exec(this.curSrc || '');
    this.opts.log({ ev: ev, d: d === undefined ? '' : String(d), ch: this.channel ? this.channel.id : '', host: m ? m[1] : '' });
  };

  Tuner.prototype.emit = function (state) {
    this.state = state;
    if (this.listener) this.listener(state);
  };

  Tuner.prototype.clearTimers = function () {
    this.timers.clear(this.timer);
    this.timers.clear(this.stallTimer);
    this.timers.clear(this.stuckTimer);
    this.timers.clear(this.pollTimer);
    this.timer = this.stallTimer = this.stuckTimer = this.pollTimer = null;
  };

  // True only for events that belong to the load in progress.
  Tuner.prototype.active = function () {
    return this.curSrc !== null && !!LIVE[this.state.type] && this.video.getAttribute('src') === this.curSrc;
  };

  // Start at once with the best URL we know of, and check every URL meanwhile (like Famelack,
  // which just plays). Waiting for the check first cost ~0.5 s a channel on the TV (up to 2.8 s).
  // The check still saves the 12 s a dead URL would take <video> to give up on: its answers
  // drop a dead or blocked URL the moment they come in, and order the fallbacks.
  // Audio mode: channel.r marks a radio station, sound only.
  Tuner.prototype.tune = function (channel, listener) {
    if (this.channel && channel.id === this.channel.id && LIVE[this.state.type]) {
      this.listener = listener;
      listener(this.state);
      return;
    }
    this.channel = channel;
    this.listener = listener;
    this.idx = 0;
    this.reconnected = false;
    this.extra = 0;
    this.noted = {};
    this.probeResults = null;
    this.probeOut = this.verdictDue = false;
    var my = ++this.tuneId, self = this, probe = this.opts.probe;
    // Answers already in (warmed neighbours, a recent visit) decide the first URL.
    var known = channel.s.map(function (st) { return probe && probe.known ? probe.known(st.u) : null; });
    var all = channel.s.map(function (st, i) {
      var r = known[i];
      return r ? { u: st.u, kind: r.kind, target: r.target || null, holdBack: r.holdBack || null, stream: r.stream, i: i } : { u: st.u, kind: 'unprobed', i: i };
    });
    this.order = this.sortOrder(all.filter(function (o) { return RANK[o.kind] !== undefined; }));
    if (!probe) { this.load(null); return; }
    if (known.every(Boolean)) this.probeResults = known;
    this.load(null);                                   // off-air at once if every URL is known dead
    if (!LIVE[this.state.type]) return;
    this.probeOut = true;
    var urls = this.order.concat(all.filter(function (o) { return RANK[o.kind] === undefined; })).map(function (o) { return o.u; });
    probe.race(urls, this.opt('probeMs'), function (r) {
      if (my === self.tuneId) self.useProbe(r, false);
    }, channel.r).then(function (r) {
      if (my !== self.tuneId) return;
      self.probeOut = false;
      self.useProbe(r, true);
    });
  };

  // Fold probe answers in (some may still be 'pending'). URLs already tried keep their place; the
  // rest are re-ordered. While still tuning, a URL found dead/blocked is left at once, and a server
  // error is left for a URL found alive. Once the picture plays, nothing is switched.
  Tuner.prototype.useProbe = function (results, final) {
    if (!LIVE[this.state.type]) return;
    var mem = this.opts.memory, byUrl = {}, noted = this.noted;
    this.probeResults = results;
    results.forEach(function (r) {
      if (r.kind === 'pending') return;
      byUrl[r.url] = r;
      if (mem && FAILED[r.kind] && !noted[r.url]) { noted[r.url] = true; mem.urlFailed(r.url, r.kind); }
    });
    if (final) this.log('probe', results.map(function (r) { return r.kind + (r.ms !== undefined ? ' ' + r.ms + 'ms' : ''); }).join(', '));
    if (this.verdictDue) { if (final) this.offAir(); return; }
    function withAnswer(o) {
      var r = byUrl[o.u];
      return r ? { u: o.u, kind: r.kind, target: r.target || null, holdBack: r.holdBack || null, stream: r.stream, i: o.i } : o;
    }
    var cur = withAnswer(this.order[this.idx]);
    var rest = this.sortOrder(this.order.slice(this.idx + 1).map(withAnswer).filter(function (o) { return RANK[o.kind] !== undefined; }));
    this.order = this.order.slice(0, this.idx).concat([cur], rest);
    if (this.state.type !== 'tuning') return;
    if (FAILED[cur.kind] || (cur.kind === 'transient' && rest.length && rest[0].kind === 'alive')) {
      this.idx++;
      this.reconnected = false;
      this.load(null);                                 // off-air if nothing is left
    }
  };

  // Best first: what the probe found, then the URL that worked last time, then catalog order,
  // with URLs that failed recently at the back.
  Tuner.prototype.sortOrder = function (list) {
    var mem = this.opts.memory, good = mem && this.channel ? mem.goodUrl(this.channel.id) : null;
    function key(o) {
      return [RANK[o.kind], o.u === good ? 0 : 1, mem && mem.urlFailure(o.u) ? 1 : 0, o.i];
    }
    return list.sort(function (a, b) {
      var ka = key(a), kb = key(b);
      for (var k = 0; k < ka.length; k++) if (ka[k] !== kb[k]) return ka[k] - kb[k];
      return 0;
    });
  };

  // Why the channel can't be watched: geo (refused in this country), gone (no live stream at
  // any URL), down (servers didn't answer or the picture never started).
  Tuner.prototype.failReason = function () {
    var r = this.probeResults;
    if (!r) return 'down';
    if (r.some(function (x) { return x.kind === 'forbidden'; })) return 'geo';
    if (r.every(function (x) { return x.kind === 'dead' || x.kind === 'invalid'; })) return 'gone';
    return 'down';
  };

  // note = null: a first try ("tuning"); otherwise a recovery shown as buffering with that note.
  Tuner.prototype.load = function (note) {
    var self = this, ch = this.channel, my = ++this.attempt;
    this.clearTimers();
    this.stallAt = null;
    this.stall = null;
    this.positioned = false;
    this.ownSeek = false;
    if (this.idx >= this.order.length) { this.offAir(); return; }
    var src = this.order[this.idx];
    this.curSrc = src.u;
    this.log('load', (this.idx + 1) + '/' + this.order.length + ' ' + src.kind + (note ? ' ' + note : ''));
    this.video.setAttribute('src', this.curSrc);
    this.video.load();
    var p = this.video.play();
    if (p && p.catch) p.catch(function () { /* reported through 'error' or the timeout */ });
    if (note) this.emit({ type: 'buffering', channel: ch, note: note });
    else this.emit({ type: 'tuning', channel: ch, source: this.idx + 1, total: this.order.length });
    this.timer = this.timers.set(function () {
      if (my === self.attempt) self.advance();
    }, ch.r ? this.opt('radioStartMs')               // an LG takes 10.6 s to start an endless MP3
      : note ? this.opt('stuckMs') : src.kind === 'alive' ? this.opt('probedStartMs') : this.opt('startTimeout'));
  };

  Tuner.prototype.advance = function () {
    this.log('next');
    if (this.opts.memory && this.curSrc) this.opts.memory.urlFailed(this.curSrc, 'video');
    var recovering = this.state.type === 'buffering' || this.state.type === 'playing';
    var ch = this.channel;
    this.idx++;
    this.reconnected = false;
    if (this.idx >= this.order.length) { this.offAir(); return; }
    this.load(recovering ? 'Trying source ' + (this.idx + 1) + ' of ' + this.order.length + '…' : null);
  };

  // A failure before the picture started: next URL. While watching (an error, or a live stream
  // that 'ends'): reconnect to the same URL once first.
  Tuner.prototype.onError = function () {
    if (!this.active() || this.failedAttempt === this.attempt) return;
    this.failedAttempt = this.attempt;
    var err = this.video.error;
    this.log('error', err ? 'code ' + err.code + (err.message ? ' ' + err.message : '') : 'ended');
    if (this.state.type === 'playing' && !this.reconnected) { this.reconnect(); return; }
    this.advance();
  };

  Tuner.prototype.reconnect = function () {
    this.load('Reconnecting…');
    this.reconnected = true;
  };

  // True for one endless sound file (a radio station with no playlist): it has no live window, and a
  // jump could make its server start over.
  Tuner.prototype.endless = function () { return !!(this.order[this.idx] || {}).stream; };

  // [start, end] of a live stream's window, or null for recorded video / unknown.
  Tuner.prototype.liveWindow = function () {
    var v = this.video, s = v.seekable;
    if (v.duration !== Infinity || !s || !s.length || this.endless()) return null;
    var end = s.end(s.length - 1);
    return end === Infinity ? null : [s.start(s.length - 1), end];   // Chromium, for an endless file
  };

  // Play a little behind live: the TV can only buffer what the server has already published,
  // so the distance to the live edge is the cushion against a slow server (measured: 3s -> 21s).
  // How far behind live to play: the stream's HOLD-BACK, else three segments (the HLS spec,
  // hls.js, ExoPlayer, video.js), else 16 s; at least 12 s, and 4 s clear of the window start.
  // Grows by 1 s per stall (as hls.js / ExoPlayer do), by at most one segment.
  Tuner.prototype.offset = function (w) {
    var src = this.order[this.idx] || {}, seg = src.target || 6;
    var base = src.holdBack || (src.target ? 3 * src.target : this.opt('liveOffset'));
    var off = Math.max(12, base) + Math.min(this.extra, seg);
    if (w) off = Math.min(off, w[1] - w[0] - 4);
    return Math.max(off, 1);
  };

  // A real stall close to live: the server hasn't published what comes next yet. Jump back to
  // what it has, once per load. We don't do this at the start: on webOS that jump throws the
  // buffer away and refetches (+2.3 s before the picture moves, measured), while inside a stall
  // the picture is frozen anyway. Stable channels never pay for it.
  Tuner.prototype.cushionOnce = function () {
    var w = this.liveWindow();
    if (!w || this.positioned || w[1] - this.video.currentTime >= this.offset(w) - 2) return;
    this.positioned = true;
    this.log('cushion', (w[1] - this.video.currentTime).toFixed(1) + 's from live');
    this.toCushion(w);
  };

  Tuner.prototype.toCushion = function (w) {
    var target = Math.max(w[0] + 1, w[1] - this.offset(w));
    if (Math.abs(this.video.currentTime - target) < 1) return;
    this.seekTo(target);
  };

  // A seek we make: the jump itself is not progress of the picture.
  Tuner.prototype.seekTo = function (t) {
    this.ownSeek = true;             // the TV's 'waiting' while it refills for this is ours
    this.video.currentTime = t;
    this.lastT = t;
    this.stillMs = 0;
  };

  Tuner.prototype.onPlaying = function (moved) {
    if (!this.active()) return;
    // Once Buffering… is showing, the TV says 'playing' after our nudges even while the picture
    // stays frozen: only a moving picture ends that stall (watch / onProgress -> recovered).
    // A brief stall with no badge yet just ends here; if still frozen, the watchdog sees it.
    if (this.stall && this.state.type !== 'playing') return;
    if (this.channel.r && this.state.type !== 'playing' && !moved) { this.awaitSound(); return; }
    if (this.state.type !== 'playing') this.log('playing', this.video.videoHeight ? this.video.videoHeight + 'p' : '');
    if (this.opts.memory && this.state.type !== 'playing') this.opts.memory.setGoodUrl(this.channel.id, this.curSrc);
    this.clearTimers();
    this.stallAt = null;
    this.reconnected = false;
    this.startWatch();
    this.emit({ type: 'playing', channel: this.channel, height: this.video.videoHeight || 0 });
  };

  // A station has no picture to show that it plays, and an LG says 'playing' up to 7.5 s before there is
  // sound: it plays once its clock moves. Until then the start limit goes on.
  Tuner.prototype.awaitSound = function () {
    if (this.pollTimer) return;                      // waiting already
    var self = this, my = this.attempt, from = this.video.currentTime;
    var poll = function () {
      if (my !== self.attempt) return;
      if (self.video.currentTime > from + 0.05) self.onPlaying(true);
      else self.pollTimer = self.timers.set(poll, self.opt('pollMs'));
    };
    this.pollTimer = this.timers.set(poll, this.opt('pollMs'));
  };

  // timeupdate: quick recovery and window check between watchdog polls.
  Tuner.prototype.onProgress = function () {
    if (!this.active()) return;
    var w = this.liveWindow();
    if (w && this.state.type === 'playing' && this.video.currentTime < w[0]) this.toCushion(w); // fell out of the window
    if (this.stall && this.video.currentTime > this.lastT + 0.25) this.recovered();
  };

  // ----- watchdog: like hls.js and Shaka, trust the picture's clock, not the TV's events -----
  Tuner.prototype.startWatch = function () {
    var self = this, my = this.attempt;
    this.timers.clear(this.pollTimer);
    this.lastT = this.video.currentTime;
    this.stillMs = 0;
    this.stall = null;
    var poll = function () {
      if (my !== self.attempt) return;
      self.pollTimer = self.timers.set(poll, self.opt('pollMs'));
      self.watch();
    };
    this.pollTimer = this.timers.set(poll, this.opt('pollMs'));
  };

  Tuner.prototype.watch = function () {
    if (!this.active()) return;
    var v = this.video, step = this.opt('pollMs');
    if (this.driftWait > 0) this.driftWait -= step;
    if (v.currentTime > this.lastT + 0.05) {         // the picture moved
      this.lastT = v.currentTime;
      this.stillMs = 0;
      this.ownSeek = false;
      if (this.stall) this.recovered();
      this.checkDrift();
      return;
    }
    if (v.paused && !this.stall) return;
    this.stillMs += step;
    if (!this.stall) {
      if (this.stillMs >= (this.ownSeek ? this.opt('seekGraceMs') : this.opt('stallMs'))) this.beginStall(true);
      return;
    }
    this.stall.ms += step;
    if (this.stall.ms - this.stall.lastRung >= this.opt('rungMs')) this.rung();
  };

  // A stall starts on 'waiting' (badge after a short delay, as most stalls are brief) or when
  // the watchdog sees a frozen picture (badge at once: it has been frozen 1.5 s already).
  Tuner.prototype.onStall = function () {
    if (!this.active() || this.state.type !== 'playing' || this.stall || this.ownSeek) return;
    this.beginStall(false);
  };

  Tuner.prototype.beginStall = function (frozen) {
    var self = this, my = this.attempt, w = this.liveWindow();
    this.stall = { ms: 0, endAt: w ? w[1] : null, nudges: 0, lastRung: 0 };
    this.log('stall', frozen ? 'frozen' : 'waiting');
    this.stallAt = this.video.currentTime;
    this.lastT = this.video.currentTime;
    var show = function () {
      self.emit({ type: 'buffering', channel: self.channel, note: 'Buffering…' });
      self.cushionOnce();
      self.stuckTimer = self.timers.set(function () { if (my === self.attempt) self.stuck(); }, self.opt('stuckMs'));
    };
    if (frozen) { show(); return; }
    this.stallTimer = this.timers.set(function () { if (my === self.attempt) show(); }, this.opt('stallDelay'));
  };

  // Gentle fixes first, one per second: jump a hole in the buffer, get back into the live window,
  // nudge the picture over a bad frame.
  Tuner.prototype.rung = function () {
    var v = this.video, t = v.currentTime, b = v.buffered, w = this.liveWindow(), i;
    this.stall.lastRung = this.stall.ms;
    if (this.endless()) return;                      // only waiting or reconnecting helps
    var ahead = 0, gapTo = null;
    for (i = 0; b && i < b.length; i++) {
      if (b.start(i) <= t + 0.05 && b.end(i) > t) ahead = b.end(i) - t;
      else if (b.start(i) > t && gapTo === null) gapTo = b.start(i);
    }
    if (ahead < 0.5 && gapTo !== null) { this.log('gap', (gapTo - t).toFixed(1) + 's'); this.seekTo(gapTo + 0.1); return; }
    if (w && t < w[0]) { this.log('window'); this.toCushion(w); return; }
    if (ahead >= 0.5 && this.stall.nudges < 3 && this.stall.ms >= 2000) {   // hls.js waits 2 s too
      this.stall.nudges++;
      this.log('nudge', '+' + (0.1 * this.stall.nudges).toFixed(1) + 's');
      this.seekTo(t + 0.1 * this.stall.nudges);
    }
  };

  // Many stalls can leave the picture minutes behind live: jump forward again (hls.js
  // liveMaxLatency, dash.js maxDrift), at most every few seconds.
  Tuner.prototype.checkDrift = function () {
    var w = this.liveWindow();
    if (!w || this.driftWait > 0) return;
    var off = this.offset(w), seg = (this.order[this.idx] || {}).target || 6;
    if (w[1] - this.video.currentTime > off + Math.max(2 * seg, 10)) {
      this.log('drift', (w[1] - this.video.currentTime).toFixed(0) + 's behind');
      this.driftWait = this.opt('driftCooldownMs');
      this.toCushion(w);
    }
  };

  Tuner.prototype.recovered = function () {
    this.log('recovered', this.stall ? (this.stall.ms / 1000).toFixed(1) + 's' : '');
    this.extra += 1;
    this.timers.clear(this.stallTimer);
    this.timers.clear(this.stuckTimer);
    this.stallTimer = this.stuckTimer = null;
    this.stall = null;
    this.stallAt = null;
    this.reconnected = false;
    if (this.state.type !== 'playing') this.emit({ type: 'playing', channel: this.channel, height: this.video.videoHeight || 0 });
  };

  // Still stuck after stuckMs: if the live window stopped moving, the server stopped publishing
  // and reloading won't help, so try the next URL. Otherwise reload once, then the next URL.
  Tuner.prototype.stuck = function () {
    var w = this.liveWindow(), serverStopped = this.stall && this.stall.endAt !== null && w && w[1] <= this.stall.endAt;
    if (!this.reconnected && !serverStopped) { this.reconnect(); return; }
    this.advance();
  };

  Tuner.prototype.release = function () {
    this.clearTimers();
    this.attempt++;
    this.curSrc = null;
    this.video.pause();
    if (this.video.getAttribute('src') !== null) {
      this.video.removeAttribute('src');
      this.video.load(); // frees the decoder and the network connection
    }
  };

  Tuner.prototype.offAir = function () {
    if (this.probeOut && !this.verdictDue) {
      // <video> gave up on every URL before the check answered (a 403 fails about as fast as the
      // check). Wait for its answer, so the message says why (not available here? gone?).
      var self = this, my = this.tuneId;
      this.release();
      this.verdictDue = true;
      this.timer = this.timers.set(function () {
        if (my === self.tuneId) { self.probeOut = false; self.offAir(); }
      }, this.opt('probeMs') + 1000);
      return;
    }
    this.probeOut = this.verdictDue = false;
    this.log('offair', this.failReason());
    this.release();
    this.emit({ type: 'offair', channel: this.channel, reason: this.failReason() });
  };

  Tuner.prototype.stop = function () {
    this.listener = null;
    this.tuneId++;
    this.release();
    this.channel = null;
    this.state = { type: 'idle' };
  };

  // Like stop, but keeps the decoder: freeing it (load()) stalls a TV on every arrow press in a
  // guide. The next tune() replaces the stream; leaving the screen calls stop().
  Tuner.prototype.hush = function () {
    this.listener = null;
    this.tuneId++;
    this.clearTimers();
    this.attempt++;
    this.video.pause();
    this.channel = null;
    this.state = { type: 'idle' };
  };

  Tuner.prototype.setMuted = function (on) { this.video.muted = !!on; };

  // rect {left, top, width, height} in px, or null for full screen.
  Tuner.prototype.place = function (rect) {
    var r = rect || { left: 0, top: 0, width: 1920, height: 1080 }, s = this.video.style;
    s.left = r.left + 'px';
    s.top = r.top + 'px';
    s.width = r.width + 'px';
    s.height = r.height + 'px';
  };

  App.Tuner = Tuner;
})(window.App = window.App || {});
