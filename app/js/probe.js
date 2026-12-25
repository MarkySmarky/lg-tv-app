// Checks stream URLs before the TV's player gets them. An HTTP answer arrives in ~0.3–1.3 s on
// the TV, while the <video> element can only tell a dead stream from a slow one by timing out
// (12 s). The packaged app can read cross-origin responses, so status and playlist are visible.
(function (App) {
  'use strict';
  var CACHE_MS = 45000;

  // alive | dead | forbidden | transient | invalid | unknown (no answer, or not HLS but maybe
  // playable, e.g. DASH: let <video> try it)
  function classify(status, text) {
    if (!status) return 'unknown';
    if (status >= 200 && status < 300) {
      var body = String(text || '').replace(/^[\uFEFF\s]+/, '');
      if (body.indexOf('#EXTM3U') === 0) {
        return body.indexOf('#EXT-X-ENDLIST') !== -1 ? 'invalid' : 'alive';  // finished video, not live
      }
      if (!body || /^<(!doctype|html|head|body)/i.test(body)) return 'invalid';  // an HTML error page
      return 'unknown';
    }
    if (status === 403 || status === 451) return 'forbidden';      // usually geo-blocked
    if (status === 408 || status === 429 || status >= 500) return 'transient';
    return 'dead';
  }

  function resolve(base, ref) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) return ref;
    var m = /^([a-z][a-z0-9+.-]*:)\/\/([^\/?#]*)([^?#]*)/i.exec(base);
    if (!m) return ref;
    if (ref.indexOf('//') === 0) return m[1] + ref;
    if (ref.charAt(0) === '/') return m[1] + '//' + m[2] + ref;
    var dir = m[3].slice(0, m[3].lastIndexOf('/') + 1).split('/');
    dir.pop();                                       // drop the empty segment after the last '/'
    ref.split('/').forEach(function (part) {
      if (part === '..') { if (dir.length > 1) dir.pop(); } else if (part !== '.') dir.push(part);
    });
    return m[1] + '//' + m[2] + dir.join('/');
  }

  function parse(text, baseUrl) {
    var lines = String(text || '').split(/\r?\n/), out = { master: false, variant: null, target: null, holdBack: null };
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim(), m;
      if (l.indexOf('#EXT-X-STREAM-INF') === 0) {
        out.master = true;
        if (!out.variant) {
          for (var j = i + 1; j < lines.length; j++) {
            var u = lines[j].trim();
            if (u && u.charAt(0) !== '#') { out.variant = resolve(baseUrl, u); break; }
          }
        }
      } else if ((m = /^#EXT-X-TARGETDURATION:\s*([\d.]+)/.exec(l))) {
        out.target = parseFloat(m[1]);
      } else if (l.indexOf('#EXT-X-SERVER-CONTROL') === 0 && (m = /HOLD-BACK=([\d.]+)/.exec(l.replace('PART-HOLD-BACK', '')))) {
        out.holdBack = parseFloat(m[1]);
      }
    }
    return out;
  }

  // xhrFactory() -> XMLHttpRequest-like; now() -> ms.
  function Probe(xhrFactory, now) {
    this.xhr = xhrFactory || function () { return new XMLHttpRequest(); };
    this.now = now || function () { return Date.now(); };
    this.cache = {};
  }

  // audio: a radio station can be one endless sound file, whose answer never finishes. Its first
  // bytes are proof enough, and hanging up then leaves the station's connection to the player.
  Probe.prototype.get = function (url, timeoutMs, audio) {
    var xhr = this.xhr();
    return new Promise(function (done) {
      function finish(status) { done({ status: status, text: status ? xhr.responseText : '', at: xhr.responseURL || url }); }
      xhr.open('GET', url, true);
      xhr.timeout = timeoutMs;
      if (audio) xhr.onreadystatechange = function () {
        if (xhr.readyState !== 3 || xhr.status < 200 || xhr.status > 299) return;
        if (!/^\s*[^\s#<]/.test(xhr.responseText)) return;   // nothing yet, a playlist or a web page: read on
        done({ status: xhr.status, stream: true });
        xhr.abort();
      };
      xhr.onload = function () { finish(xhr.status); };
      xhr.onerror = function () { finish(0); };
      xhr.ontimeout = function () { done({ status: 0, text: '', timedOut: true }); };
      xhr.send();
    });
  };

  Probe.prototype.check = function (url, timeoutMs, audio) {
    var self = this, hit = this.cache[url];
    if (hit && (!hit.at || this.now() - hit.at <= CACHE_MS)) return hit.promise;
    var t0 = this.now(), entry = { at: 0 };
    for (var u in this.cache) {                    // forget stale answers: a TV can stay on for days
      var e = this.cache[u];
      if (e.at && t0 - e.at > CACHE_MS) delete this.cache[u];
    }
    entry.promise = this.get(url, timeoutMs, audio).then(function (res) {
      var r = {
        url: url, status: res.status, ms: self.now() - t0, target: null, holdBack: null,
        kind: res.stream ? 'alive' : res.timedOut ? 'transient' : classify(res.status, res.text), stream: !!res.stream
      };
      if (r.kind !== 'alive' || r.stream) return r;
      var p = parse(res.text, res.at || url);                       // after any redirect
      r.target = p.target; r.holdBack = p.holdBack;
      if (!p.master || !p.variant) return r;
      return self.get(p.variant, Math.min(timeoutMs, 1500)).then(function (v) {  // timing only: brief
        if (classify(v.status, v.text) === 'alive') {
          var vp = parse(v.text, v.at || p.variant);
          r.target = vp.target; r.holdBack = vp.holdBack;
        }
        return r;
      });
    }).then(function (r) { entry.at = self.now(); entry.r = r; return r; });
    this.cache[url] = entry;
    return entry.promise;
  };

  // The answer for url if it is in and fresh, else null: lets a tune start on a URL known to work.
  Probe.prototype.known = function (url) {
    var hit = this.cache[url];
    return hit && hit.r && this.now() - hit.at <= CACHE_MS ? hit.r : null;
  };

  // All URLs at once. Resolves with one result per URL (in order; unanswered ones 'pending') as
  // soon as the best-ranked URL is known to be alive, or when every URL has answered.
  // onUpdate(results), if given, hears each answer as it comes in.
  Probe.prototype.race = function (urls, timeoutMs, onUpdate, audio) {
    var self = this;
    return new Promise(function (done) {
      var out = urls.map(function (u) { return { url: u, kind: 'pending' }; }), finished = false;
      function settle() {
        if (finished) return;
        for (var i = 0; i < out.length; i++) {
          if (out[i].kind === 'pending') return;
          if (out[i].kind === 'alive') break;
        }
        finished = true;
        done(out.slice());
      }
      if (!urls.length) { finished = true; done([]); return; }
      urls.forEach(function (u, i) {
        self.check(u, timeoutMs, audio).then(function (r) {
          out[i] = r;
          if (onUpdate && !finished) onUpdate(out.slice());
          settle();
        });
      });
    });
  };

  Probe.prototype.warm = function (urls, timeoutMs, audio) {
    for (var i = 0; i < urls.length; i++) this.check(urls[i], timeoutMs || 4000, audio);
  };

  Probe.classify = classify;
  Probe.parse = parse;
  App.Probe = Probe;
})(window.App = window.App || {});
