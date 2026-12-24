// The radio test: which radio plays on this TV, does the screen saver come on, and what happens when you leave the
// app and come back. For real TVs, so ES2017 in one classic script. Not part of Live TV. How to run it: ../README.md
(function () {
  'use strict';
  var REF = 'https://streams.radiomast.io/';      // reference streams, made for testing players
  // Each format is tried in a <video> first, because Live TV has one <video> for everything; <audio> only if that fails.
  var FORMATS = [
    { id: 'mp3', name: 'MP3', url: REF + 'ref-128k-mp3-stereo' },
    { id: 'mp3-http', name: 'MP3, http address', url: REF.replace('https', 'http') + 'ref-128k-mp3-stereo' },
    { id: 'aac', name: 'AAC', url: REF + 'ref-128k-aaclc-stereo' },
    { id: 'aacp', name: 'AAC+ (HE-AAC)', url: REF + 'ref-64k-heaacv1-stereo' },
    { id: 'aacp2', name: 'AAC+ v2', url: REF + 'ref-64k-heaacv2-stereo' },
    { id: 'hls-aac', name: 'HLS, AAC', url: REF + 'ref-128k-aaclc-stereo/hls.m3u8' },
    { id: 'hls-mp3', name: 'HLS, MP3', url: REF + 'ref-128k-mp3-stereo/hls.m3u8' }
  ];
  // A TV channel stands in for Live TV's preview: a picture with sound of its own, which the test mutes.
  var VIDEO = 'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8';
  var ROWS = [{ id: 'all', name: 'Test all formats', run: function () { runFormats(FORMATS); } }]
    .concat(FORMATS.map(function (f) { return { id: f.id, name: f.name, run: function () { runFormats([f]); } }; }))
    .concat([
      { id: 'saver-video', name: 'Screen saver, video player', run: function () { runSaver('saver-video', 'video'); } },
      { id: 'saver-audio', name: 'Screen saver, audio player', run: function () { runSaver('saver-audio', 'audio'); } },
      { id: 'leave', name: 'Leave and come back', run: runLeave },
      { id: 'both', name: 'Radio with silent video', run: runBoth },
      { id: 'clear', name: 'Clear results', run: clearResults }
    ]);

  // Tests shorten these.
  var T = window.RADIO_TIMES = window.RADIO_TIMES || { start: 15000, moved: 2, saver: 30 * 60000, settle: 6000, tick: 1000, gap: 5000 };
  var KEY = 'radio-test';
  var keys = (window.App && window.App.Platform && window.App.Platform.keys) || {};
  var at = 0;            // focused row
  var run = 0;           // bumped when a test starts or ends: answers from an older one are dropped
  var testing = false;
  var ask = null;        // { options: [[label, fn]], at } while a question is up
  var anyKey = null;     // while the screen saver test waits: called on the next button
  var visible = null;    // called with true/false when the TV hides or shows the app
  var media = null;      // the element started last
  var under = null;      // the radio, while a second element plays beside it
  var ticker = null;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- results, kept on the TV so that closing the app does not lose them ----------

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  var saved = load();
  if (!saved.results) saved.results = {};
  function save() { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* shown, not kept */ } }
  // how: good | bad | unsure
  function result(id, how, words, detail) {
    saved.results[id] = { how: how, words: words, detail: detail || '' };
    save();
    drawRows();
  }
  function clearResults() {
    question('Clear all results?', '', [['Keep them', home], ['Clear them', function () { saved = { results: {} }; save(); home(); }]]);
  }

  // ---------- screen ----------

  function el(cls, text) {
    var e = document.createElement('div');
    e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function drawRows() {
    var box = $('rows');
    box.innerHTML = '';
    ROWS.forEach(function (r, i) {
      var row = el('row' + (i === at && !testing ? ' focused' : '')), res = el('result'), got = saved.results[r.id];
      row.appendChild(el('name', r.name));
      if (got) {
        var b = document.createElement('b');
        b.className = got.how;
        b.textContent = got.words;
        res.appendChild(b);
        if (got.detail) res.appendChild(document.createTextNode(' ' + got.detail));
      } else if (r.id !== 'all' && r.id !== 'clear') res.textContent = 'Not tested';
      row.appendChild(res);
      row.addEventListener('mouseenter', function () { if (!testing && at !== i) { at = i; drawRows(); } });
      row.addEventListener('click', function () { if (!testing) { at = i; start(); } });
      box.appendChild(row);
    });
  }

  function panel(step, title, big, text) {
    $('step').textContent = step;
    $('title').textContent = title;
    $('big').textContent = big;
    $('text').textContent = text;
    $('buttons').innerHTML = '';
    ask = null;
  }

  function question(title, text, options) {
    panel('Question', title, '', text);
    ask = { options: options, at: 0 };
    options.forEach(function (o, i) {
      var b = el('button', o[0]);
      b.addEventListener('mouseenter', function () { if (ask) { ask.at = i; focusButton(); } });
      b.addEventListener('click', function (e) { e.stopPropagation(); o[1](); });
      $('buttons').appendChild(b);
    });
    focusButton();
  }
  function focusButton() {
    var b = $('buttons').children;
    for (var i = 0; i < b.length; i++) b[i].classList.toggle('focused', i === ask.at);
  }

  function home() {
    run++;
    testing = false;
    anyKey = visible = null;
    clearInterval(ticker);
    stopMedia();
    if (saved.leaving) { delete saved.leaving; save(); }
    panel('Ready', 'Choose a test', '', 'Up and Down to move, OK to start.\n\nStart with "Test all formats". It takes about 3 minutes.\n\n' +
      'Results stay here when you close the app. Take a photo of this screen when you are done.\n\nBack closes the app.');
    drawRows();
  }

  function start() {
    testing = true;
    ROWS[at].run();
    drawRows();
  }

  // ---------- playing ----------

  function stopMedia() {
    [media, under].forEach(drop);
    media = under = null;
  }

  function drop(m) {
    if (!m) return;
    m.pause();
    m.removeAttribute('src');
    m.load();
    if (m.parentNode) m.parentNode.removeChild(m);
  }

  // Playing means that the player's clock moves: some TVs say 'playing' and then stay silent.
  // done({ ok, ms, why }). beside: keep what plays now, and play this one muted next to it.
  function play(url, kind, done, beside) {
    if (beside) under = media;
    else stopMedia();
    var m = media = document.createElement(kind), t0 = Date.now(), from = null, over = false, mine = run;
    function finish(r) {
      if (over) return;
      over = true;
      clearInterval(poll);
      if (mine === run && media === m) done(r);
    }
    m.addEventListener('playing', function () { if (from === null) from = m.currentTime; });
    m.addEventListener('error', function () { finish({ ok: false, why: 'error ' + (m.error ? m.error.code : '?') }); });
    m.addEventListener('ended', function () { finish({ ok: false, why: 'ended at once' }); });
    var poll = setInterval(function () {
      if (mine !== run || media !== m) { clearInterval(poll); return; }
      if (from !== null && m.currentTime - from >= T.moved) finish({ ok: true, ms: Date.now() - t0 - T.moved * 1000 });
      else if (Date.now() - t0 > T.start) finish({ ok: false, why: from === null ? 'never started' : 'stood still' });
    }, 200);
    m.muted = !!beside;
    $('player').appendChild(m);
    m.setAttribute('src', url);
    m.load();
    var p = m.play();
    if (p && p.catch) p.catch(function () { /* reported by 'error' or the time limit */ });
  }

  // After a failure: is the station up? Looks at the answer's first line, then hangs up (a station never ends).
  function reachable(url, done) {
    var x = new XMLHttpRequest(), over = false;
    function end(ok) { if (over) return; over = true; x.abort(); done(ok); }
    x.open('GET', url, true);
    x.timeout = 8000;
    x.onreadystatechange = function () { if (x.readyState >= 2) end(x.status >= 200 && x.status < 400); };
    x.onerror = x.ontimeout = function () { end(false); };
    x.send();
  }

  function seconds(ms) { return (Math.max(0, ms) / 1000).toFixed(1) + ' s'; }

  // ---------- 1. formats ----------

  function runFormats(list) {
    var i = -1, mine = ++run;
    function next() {
      stopMedia();
      if (++i >= list.length) { home(); return; }
      var f = list[i], step = list.length > 1 ? 'Format ' + (i + 1) + ' of ' + list.length : 'Format';
      tryIn('video');
      function tryIn(kind, firstWhy) {
        panel(step, f.name, 'Starting', (kind === 'audio' ? 'The video player could not play it. Trying the audio player.' : 'Wait for the music.') + '\n\nBack stops the test.');
        play(f.url, kind, function (r) {
          if (r.ok) heard(kind, r, firstWhy);
          else if (kind === 'video') tryIn('audio', r.why);
          else {
            stopMedia();
            panel(step, f.name, 'Checking', 'It did not play. Checking that the station is up.');
            reachable(f.url, function (up) {
              if (mine !== run) return;
              if (up) result(f.id, 'bad', 'Does not play', 'video: ' + firstWhy + ', audio: ' + r.why);
              else result(f.id, 'unsure', 'No answer', 'from the station, try later');
              next();
            });
          }
        });
      }
      function heard(kind, r, firstWhy) {
        var how = (kind === 'video' ? 'video player' : 'audio player only, video: ' + firstWhy) + ', started in ' + seconds(r.ms);
        question('Do you hear music?', f.name + ' is playing now.', [
          ['Yes', function () { result(f.id, kind === 'video' ? 'good' : 'unsure', 'Plays', how); next(); }],
          ['No, it is silent', function () { result(f.id, 'bad', 'Silent', how); next(); }]
        ]);
      }
    }
    next();
  }

  // ---------- 2. screen saver ----------

  // The station for the long tests: the first format that this TV played, so that a TV without MP3 can still do them.
  function station(kind) {
    return FORMATS.find(function (f) {
      var got = saved.results[f.id];
      return got && got.words === 'Plays' && (kind === 'audio' || got.how === 'good');
    }) || FORMATS[0];
  }

  function minutes(ms) {
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2);
  }

  function runSaver(id, kind) {
    var f = station(kind);
    run++;
    panel('Screen saver', 'Starting the radio', '', 'Back stops the test.');
    play(f.url, kind, function (r) {
      if (!r.ok) { result(id, 'unsure', 'Not tested', f.name + ' did not play: ' + r.why); home(); return; }
      var t0 = Date.now(), last = t0, notes = [];
      panel('Screen saver', 'Put the remote down', '0:00', 'Do not press anything.\n\nWatch for the screen saver. When it comes on, listen: does the radio go on? ' +
        'Then press OK. Press it again if this screen shows no question.\n\nNothing after 30 minutes: the question comes by itself.');
      visible = function (on) { notes.push((on ? 'app shown at ' : 'app hidden at ') + minutes(Date.now() - t0)); };
      function stop() {
        var after = Date.now() - t0;
        clearInterval(ticker);
        anyKey = visible = null;
        var when = 'at about ' + minutes(after), extra = notes.length ? ', ' + notes.slice(0, 2).join(', ') : '';
        question('What happened?', 'After ' + minutes(after) + ' of radio.', [
          ['Screen saver came on, radio went on', function () { result(id, 'unsure', 'Saver, radio on', when + extra); home(); }],
          ['Screen saver came on, radio stopped', function () { result(id, 'bad', 'Saver, radio off', when + extra); home(); }],
          ['The screen went off', function () { result(id, 'bad', 'Screen went off', when + extra); home(); }],
          ['No screen saver', function () { result(id, after >= T.saver ? 'good' : 'unsure', 'No screen saver', 'in ' + minutes(after) + extra); home(); }]
        ]);
      }
      anyKey = stop;
      ticker = setInterval(function () {
        var now = Date.now();
        if (now - last > T.gap) notes.push('TV froze the app at ' + minutes(last - t0));
        last = now;
        $('big').textContent = minutes(now - t0);
        if (now - t0 >= T.saver) stop();
      }, T.tick);
    });
  }

  // ---------- 3. leave and come back ----------

  function runLeave() {
    var mine = ++run, f = station('video'), url = f.url;
    panel('Leave and come back', 'Starting the radio', '', 'Back stops the test.');
    play(url, 'video', function (r) {
      if (!r.ok) { result('leave', 'unsure', 'Not tested', f.name + ' did not play: ' + r.why); home(); return; }
      var m = media, last = Date.now(), leftAt = 0, clockThen = 0, back = false;
      saved.leaving = true;                        // still there at the next start: the TV closed the app
      save();
      panel('Leave and come back', 'Leave the app now', '', 'Press Home and open another app.\n\nWait 20 seconds and listen: does the radio go on?\n\n' +
        'Then open Radio test again, the same way you opened it before.');
      function left(when) { if (!leftAt) { leftAt = when; clockThen = m.currentTime; } }
      function returned() {
        if (!leftAt || back) return;
        back = true;
        clearInterval(ticker);
        visible = null;
        delete saved.leaving;
        save();
        var away = Math.round((Date.now() - leftAt) / 1000), moved = Math.max(0, Math.round(m.currentTime - clockThen));
        var facts = 'away ' + away + ' s, player moved ' + moved + ' s';
        panel('Leave and come back', 'Welcome back', '', 'Checking whether the radio goes on by itself.');
        watch(function (ok) {
          if (ok) { heard('good', 'Goes on by itself'); return; }
          var p = m.play();
          if (p && p.catch) p.catch(function () {});
          watch(function (ok2) {
            if (ok2) { heard('good', 'Goes on after Play'); return; }
            play(url, 'video', function (r2) { heard(r2.ok ? 'unsure' : 'bad', r2.ok ? 'Needs a new start' : 'Does not restart'); });
          });
        });
        function heard(how, words) {
          if (mine !== run) return;
          function done(sound) { return function () { result('leave', how, words, facts + ', ' + sound); home(); }; }
          question('Did the radio go on while you were away?', 'After coming back: ' + words.toLowerCase() + '.',
            [['No, it was silent', done('silent while away')], ['Yes, I heard it', done('heard while away')]]);
        }
      }
      function watch(done) {
        var from = m.currentTime;
        setTimeout(function () { if (mine === run) done(!m.paused && m.currentTime - from >= T.moved); }, T.settle);
      }
      visible = function (on) { if (on) returned(); else left(Date.now()); };
      ticker = setInterval(function () {           // a TV that freezes the app without telling it
        var now = Date.now();
        if (!leftAt && now - last > T.gap) { left(last); returned(); }
        last = now;
      }, T.tick);
    });
  }

  // ---------- 4. radio with silent video ----------

  // Is the element's clock still moving? Looks over one settle time.
  function moving(m, done) {
    var from = m.currentTime, mine = run;
    setTimeout(function () { if (mine === run) done(!m.paused && m.currentTime - from >= T.moved); }, T.settle);
  }

  // Can Live TV show a silent preview while the radio plays? First with the radio in an audio player, then, if that
  // does not work, in a second video player. TVs may report that both play and still keep one silent: so it asks.
  function runBoth() {
    var mine = ++run, f = FORMATS[2], kinds = ['audio', 'video'], failed = [];
    function attempt(i, words) {
      stopMedia();
      if (i === kinds.length) { result('both', 'bad', words, failed.join(', ')); home(); return; }
      var kind = kinds[i], player = kind + ' player';
      function no(as, why) { failed.push(player + ': ' + why); attempt(i + 1, as); }
      function notTested(why) { result('both', 'unsure', 'Not tested', why); home(); }
      panel('Radio with silent video', 'Starting the radio', '', 'Wait for the music, then the picture.\n\nBack stops the test.');
      play(f.url, kind, function (r) {
        if (!r.ok) { if (i) no(words, 'radio did not start'); else notTested(f.name + ' did not play: ' + r.why); return; }
        var radio = media;
        panel('Radio with silent video', 'Adding the picture', '', 'The music should go on.\n\nBack stops the test.');
        play(VIDEO, 'video', function (r2) {
          if (!r2.ok) {                                  // the TV's doing, or a video that nothing plays?
            play(VIDEO, 'video', function (alone) {
              if (alone.ok) no('One at a time', 'video did not start beside the radio');
              else notTested('the test video did not play: ' + alone.why);
            });
            return;
          }
          change();
        }, true);
        // A preview moves from channel to channel: take the picture away, put a new one, and see that both go on.
        function change() {
          drop(media);
          media = radio;
          under = null;
          play(VIDEO, 'video', function (r3) {
            if (!r3.ok) { no('One at a time', 'the next video did not start'); return; }
            var video = media;
            moving(radio, function (music) {
              if (mine !== run) return;
              if (!music || video.paused) { no('One at a time', music ? 'video stopped' : 'radio stopped'); return; }
              question('Picture and music?', 'A moving picture, and the radio, both at once.', [
                ['Yes, both', function () { result('both', 'good', 'Both play', 'radio in the ' + player + ', video muted'); home(); }],
                ['Picture, no music', function () { no('Video only', 'no music heard'); }],
                ['Music, no picture', function () { no('Radio only', 'no picture seen'); }],
                ['Neither', function () { no('Neither plays', 'nothing seen or heard'); }]
              ]);
            });
          }, true);
        }
      });
    }
    attempt(0, '');
  }

  // ---------- remote ----------

  document.addEventListener('visibilitychange', function () { if (visible) visible(!document.hidden); });

  function exit() { window.App.Platform.exit(window); }

  document.addEventListener('keydown', function (e) {
    var k = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok' }[e.keyCode] || keys[e.keyCode];
    if (anyKey) { e.preventDefault(); anyKey(); return; }      // any button at all ends the wait
    if (!k) return;
    e.preventDefault();
    if (k === 'back') { if (testing) home(); else exit(); return; }
    var d = k === 'up' ? -1 : k === 'down' ? 1 : 0;
    if (ask) {
      if (d) { ask.at = Math.max(0, Math.min(ask.options.length - 1, ask.at + d)); focusButton(); }
      if (k === 'ok') ask.options[ask.at][1]();
    } else if (!testing) {
      if (d) { at = Math.max(0, Math.min(ROWS.length - 1, at + d)); drawRows(); }
      if (k === 'ok') start();
    }
  });

  // LG's pointer remote sends a click, not a button, while its pointer shows.
  document.addEventListener('click', function () { if (anyKey) anyKey(); });

  // ---------- start ----------

  (function () {
    var ua = navigator.userAgent, chrome = (/Chrom(?:e|ium)\/(\d+)/.exec(ua) || [])[1], tizen = (/Tizen (\d+(?:\.\d+)?)/.exec(ua) || [])[1];
    var brand = { lg: 'LG', samsung: 'Samsung' }[(window.App && window.App.Platform || {}).id] || 'Browser, not a TV';
    $('tv').textContent = brand + (tizen ? ', Tizen ' + tizen : '') + (chrome ? ', browser engine ' + chrome : '');
    if (saved.leaving) result('leave', 'bad', 'TV closed the app', 'radio stopped, the app started again');
    home();
  })();
})();
