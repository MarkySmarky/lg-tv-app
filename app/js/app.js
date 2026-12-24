// App shell: screen stack, remote-key dispatch, Back/exit behaviour, catalog loading.
(function (App) {
  'use strict';
  var UI = App.UI, S = App.Screens;
  var stack = [];
  var root, ctx, menu, bar, lastBack = 0, napTimer;

  function top() { return stack[stack.length - 1]; }

  function push(screen) {
    var t = top();
    if (t) { if (t.onHide) t.onHide(); t.el.style.display = 'none'; }
    stack.push(screen);
    root.appendChild(screen.el);
    syncMenu();
    if (screen.onShow) screen.onShow();
  }

  // The strip and the clock show on every screen but the player, highlighting the screen's own section.
  function syncMenu() {
    var t = top();
    if (menu && t) menu.setSection(t.section || null, !t.fullscreen && !t.stage);
    if (bar && t) bar.show(t.section === 'home' || t.bigClock ? t : null);
    if (t) document.getElementById('clock').className = t.fullscreen && !t.clock ? 'off' : t.stage ? 'stage-clock' : t.section === 'home' || t.bigClock ? 'big' : t.panel ? 'cards' : '';
  }

  // Every few seconds: the clock on every screen, the light (Home and the loading screen), and Settings' motion and hints.
  function tick() {
    var now = new Date(), el = document.getElementById('clock');
    var time = App.Format.clock(now, ctx.store.setting('h12')).split(' ');   // "9:05 PM": the PM is small
    el.textContent = time[0];
    if (time[1]) el.appendChild(UI.el('small', null, ' ' + time[1]));
    document.body.className = App.Format.sky(ctx.store.choice('light'), now) +
      (ctx.store.choice('motion') === 'off' ? ' still' : '') + (ctx.store.choice('hints') === 'off' ? ' nohints' : '');
  }

  // The station plays, stops or changes: the menu's line, and the screen on top.
  function radioChanged() {
    menu.setRadio(bar.channel(), bar.on);
    if (top() && top().onRadio) top().onRadio();
    touched(false);
  }

  // Nobody has touched the remote for a while and the radio plays: the resting screen, as a still page can burn in.
  // again: false keeps a countdown that runs (a station that buffers must not put it off for ever).
  function touched(again) {
    if (again === false && napTimer && bar.on) return;
    clearTimeout(napTimer);
    napTimer = 0;
    if (bar.on) napTimer = setTimeout(function () {
      napTimer = 0;
      if (!bar.on) return;
      if (bar.st.type !== 'playing') { touched(); return; }
      if (menu.isOpen) menu.close();
      var onDial = top() instanceof S.Dial;
      if (!onDial) ctx.openRadio();
      top().nap(!onDial);
    }, App.config.restAfter);
  }

  // Menu choice: back to Home, then open that section on top of it.
  function goSection(name) {
    if (name === 'station') { ctx.openRadio(); return; }
    var fromRadio = top().section === 'radio';
    while (stack.length > 1) pop();
    if (name === 'search') push(new S.Search(ctx, fromRadio));
    else if (name === 'radio') push(new S.Radio(ctx));
    else if (name === 'favorites') ctx.openList('favorites');
    else if (name === 'countries') ctx.openCountries();
    else if (name === 'categories') ctx.openCategories();
    else if (name === 'settings') push(new S.Settings(ctx));
  }

  function HomeOf() { return App.Theme.find(ctx.store.choice('theme')).stage ? S.Stage : S.Home; }
  function newHome() { return new (HomeOf())(ctx); }

  function pop() {
    var s = stack.pop();
    if (s.destroy) s.destroy();
    root.removeChild(s.el);
    if (stack.length === 1 && !(stack[0] instanceof HomeOf())) {   // another theme was chosen, with another Home
      stack[0].destroy();
      root.removeChild(stack[0].el);
      stack[0] = newHome();
      root.appendChild(stack[0].el);
    }
    var t = top();
    t.el.style.display = '';
    syncMenu();
    if (t.onShow) t.onShow();
  }

  function exitApp() {
    if (Date.now() - lastBack < 2500) { App.Platform.exit(window); return; }
    lastBack = Date.now();
    UI.toast('Press Back again to exit');
  }

  // A held button repeats faster than a TV can draw, and the presses pile up: the focus runs on after
  // the button is let go. So: one step per frame. Holding Back goes back once, never out of the app.
  var MOVES = { left: true, right: true, up: true, down: true, chup: true, chdown: true }, moved = false;
  function tooFast(a) {
    if (a === 'back') return true;
    if (!MOVES[a]) return false;
    if (moved) return true;
    moved = true;
    requestAnimationFrame(function () { moved = false; });
    return false;
  }

  function onKey(e) {
    if (bar) touched();
    var active = document.activeElement;
    var inInput = !!active && active.tagName === 'INPUT';
    var a = App.Keys.actionFor(e, inInput);
    if (!a) return;
    if (e.repeat && tooFast(a)) { e.preventDefault(); return; }
    if (!top()) { // still starting: only "try again" and leaving make sense
      e.preventDefault();
      if (a === 'ok' && failed) start(); else if (a === 'back') exitApp();
      return;
    }
    e.preventDefault();
    act(a);
  }

  function act(a) {
    if (menu.isOpen) { menu.onAction(a); return; }
    if (bar.at >= 0 ? bar.onAction(a) : top().onAction(a)) return;
    if (bar.shown()) {
      if (a === 'up') bar.focus(2);
      if (a === 'chup' || a === 'chdown') bar.zapKey(a);
    }
    if (a === 'left' && !top().fullscreen) { menu.open(top().section); return; }
    if (a === 'back') { if (stack.length > 1) pop(); else exitApp(); }
  }

  // Touch screens and pointer remotes: a swipe or the wheel is the arrow that moves the same way.
  var SWIPE_MIN = 60, SWIPE_STEP = 150; // px: less is a tap; one more step for each
  function watchPointer() {
    var start = null, mouse = null;
    document.addEventListener('touchstart', function (e) {
      touched();
      start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    });
    // Without this some browsers count a swipe as a scroll of their own, and the next tap only "stops" it.
    document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('touchend', function (e) {
      if (!start || !top()) return;
      var dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
      var far = Math.max(Math.abs(dx), Math.abs(dy)), wasOpen = menu.isOpen;
      start = null;
      if (far < SWIPE_MIN) return;
      var a = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'right' : 'left') : (dy < 0 ? 'down' : 'up');
      for (var n = Math.max(1, Math.floor(far / SWIPE_STEP)); n > 0 && menu.isOpen === wasOpen; n--) act(a);
    });
    document.addEventListener('wheel', function (e) {
      var a = e.deltaY > 0 ? 'down' : 'up';
      if (e.deltaY && top() && !tooFast(a)) act(a);
    });
    // Rows sliding under a resting pointer also count as "entering" a tile: don't let that take the focus.
    document.addEventListener('mousemove', function (e) { touched(); mouse = { x: e.clientX, y: e.clientY }; }, true);
    document.addEventListener('mouseenter', function (e) {
      if (mouse && e.clientX === mouse.x && e.clientY === mouse.y) e.stopPropagation();
    }, true);
  }

  function tvCountry() {
    if (App.config.homeCountry) return App.config.homeCountry;
    var m = /-([A-Za-z]{2})$/.exec(navigator.language || '');
    return m ? m[1].toUpperCase() : '';
  }
  function localCountry() { return ctx.store.country() || tvCountry(); }

  function pinLocalCountry() {
    if (ctx.catalog.countryByCode[ctx.localCountry]) ctx.store.autoPin(ctx.localCountry);
  }

  function setCatalog(data) {
    ctx.catalog = new App.Catalog(data, ctx.store);
    ctx.catalog.local = ctx.localCountry;
  }

  // The channel list: the one remembered on the TV (or the packaged one) shows at once; when it is
  // older than maxAgeHours the TV builds a fresh one from iptv-org in a background worker and
  // remembers it. Reading a 2.6 MB list takes the TV about half a second, so a fresh list is put
  // on screen only when nobody is looking: while the app is hidden, or at the next launch.
  var Src = App.CatalogSource, building = null, waiting = null, newestDate = '';
  var starting = false, failed = false;

  function cache(key) { return Src.idbCache(window.indexedDB, key); }

  function workerKit() {
    if (!App.config.useWorker || typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return Promise.resolve(null);
    }
    return App.loadText('js/catalog-build.js').then(function (script) {
      return { Worker: Worker, Blob: Blob, URL: URL, script: script };
    }).catch(function () { return null; });
  }

  // → Promise<{ json, channels, updated }>, remembered on the TV. One build at a time.
  function buildFromIptv() {
    if (!building) {
      building = workerKit().then(function (kit) {
        return Src.build({
          api: App.config.iptvApi, minChannels: App.config.minChannels, worker: kit,
          load: function (url) { return App.loadJson(url, 120000); }
        });
      }).then(function (r) {
        newestDate = r.updated;
        return cache().put(r.json).then(function () { building = null; return r; });
      }, function (err) { building = null; throw err; });
    }
    return building;
  }

  function applyWaiting() {
    if (!waiting) return;
    var c = Src.parse(waiting);
    waiting = null;
    if (!c) return;
    setCatalog(c);
    if (stack.length === 1) top().onShow(); // refresh Home in place
  }

  function maybeRefresh() {
    if (!stack.length) { if (failed) start(); return; } // the first list never came: try again
    if (building || !Src.isStale({ updated: newestDate }, Date.now(), App.config.maxAgeHours * 3600e3)) return;
    buildFromIptv().then(function (r) {
      waiting = r.json;
      if (document.hidden) applyWaiting();
    }).catch(function (err) { console.warn('Channel list not refreshed:', err.message); });
  }

  function boot() {
    root = document.getElementById('app');
    var store = new App.Store(window.localStorage), probe = new App.Probe(), diag = new App.Diag(window.localStorage);
    ctx = {
      // The tuner checks a channel's URLs first (probe), remembers which one works (store) and
      // logs what it decided (diag; read it in the web inspector with App.ctx.diag.dump()).
      tuner: new App.Tuner(document.getElementById('video'), { probe: probe, memory: store, log: function (e) { diag.log(e); } }),
      store: store,
      probe: probe,
      diag: diag,
      // Check these channels' URLs in the background, so tuning to them starts on a live one.
      warm: function (channels) {
        channels.forEach(function (ch) {
          if (ch) probe.warm(ch.s.map(function (st) { return st.u; }), App.config.probeMs || 4000, ch.r);
        });
      },
      catalog: null,
      // Radio stations, one country at a time: nothing is asked for until Radio is opened.
      radio: new App.Radio({ load: App.loadJson, cache: cache, store: store, tvCountry: function (code) { return ctx.catalog.countryByCode[code]; } }),
      localCountry: '',
      tvCountry: tvCountry(),
      // Settings picked a country; picking the TV's own goes back to following the TV.
      setCountry: function (code) {
        ctx.store.setCountry(code === ctx.tvCountry ? '' : code);
        ctx.localCountry = ctx.catalog.local = localCountry();
        pinLocalCountry();
      },
      // onReturn(index): called when the player closes, so a guide list can keep the stream going.
      // place: the country that title names, if it does.
      play: function (list, i, onReturn, title, place) {
        // From Home rows / resume (no title): zap through the channel's own country, in its order, or your stations.
        // Favorites hold both kinds: CH+/CH- stay with the one that plays.
        var ch = list[i], from = list, same = function (x) { return !x.r === !ch.r; };
        if (!title) list = ch.r ? App.yourStations(ctx) : ctx.catalog.listFor('country', ch.c, null, ch.id);
        else if (!list.every(same)) list = list.filter(same);
        i = list.indexOf(ch);
        if (i < 0) { list = [ch].concat(list); i = 0; }
        var back = onReturn && function (end) { onReturn(from.indexOf(list[end])); };
        if (!ch.r) {
          bar.leave();                       // the player has the sound now; a TV channel ends the radio for good
          push(new S.Player(ctx, list, i, back));
          return;
        }
        // A station plays on the dial. The one that already plays is not started again.
        if (bar.on && bar.channel().id === ch.id) { bar.list = list; bar.index = i; } else bar.take(list, i, true);
        push(new S.Dial(ctx, { list: list, index: i, title: title, place: place, onReturn: back }));
      },
      // What bar plays, or played last, on the dial.
      openRadio: function () {
        var t = top();
        if (t instanceof S.Dial && t.current() && t.current().id === bar.channel().id) return;
        if (top().panel) top().panel.stopPreview();
        ctx.play(bar.list, bar.index, null, 'Radio');
      },
      show: push,
      // Another screen in this one's place, if it is still the one on top.
      swap: function (old, screen) {
        if (top() !== old) return;
        stack.pop();
        old.destroy();
        root.removeChild(old.el);
        push(screen);
      },
      openList: function (type, id, country, from) { push(new S.ChannelList(ctx, type, id, country, from)); },
      openCountries: function (onPick, category) { push(new S.Countries(ctx, onPick, category)); },
      openCategories: function (country) { push(new S.Categories(ctx, country)); },
      goSection: function (name) { goSection(name); },
      tick: tick,
      back: function () { if (stack.length > 1) pop(); },
      openSearch: function () { push(new S.Search(ctx)); },
      openThemes: function () { push(new S.Themes(ctx)); },
      openLegal: function () { push(new S.Legal()); },
      // Settings asked for a fresh list: build it and show it now.
      refreshList: function () { return buildFromIptv().then(function (r) { waiting = r.json; applyWaiting(); }); },
      toggleFav: function (ch) {
        var on = ctx.store.toggleFav(ch);
        UI.toast(on ? 'Added ' + ch.n + ' to Favorites' : 'Removed ' + ch.n + ' from Favorites');
      },
      togglePin: function (type, id) {
        var on = ctx.store.togglePin(type, id), name = ctx.catalog.titleFor(type, id);
        UI.toast(on ? 'Pinned ' + name + ' to Home' : 'Unpinned ' + name);
      }
    };
    ctx.localCountry = localCountry();
    App.Epg.h12 = store.setting('h12');
    tick();
    setInterval(tick, 10000);
    App.ctx = ctx; // handy for debugging with ares-inspect
    menu = new App.SideMenu(document.getElementById('menu'), goSection);
    bar = ctx.bar = new App.RadioBar(ctx, document.getElementById('radiobar'), document.getElementById('video-layer'), radioChanged);

    App.Platform.registerKeys(window);
    document.addEventListener('keydown', onKey);
    watchPointer();
    // Watching history and the diagnostics log are written a moment late (see Store): write them
    // now if the app is going away.
    function flush() { store.flush(); diag.flush(); }
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { flush(); applyWaiting(); }
      var t = top();
      bar.onVisibility(document.hidden);
      if (t && t.onVisibility) t.onVisibility(document.hidden);
      if (!document.hidden) maybeRefresh();
    });
    App.Platform.onResume(window, maybeRefresh);

    // An earlier test version kept the list in localStorage, crowding out favorites: drop it.
    try { window.localStorage.removeItem('livetv.catalog'); } catch (e) { /* nothing to drop */ }

    start();
  }

  // Remembered list first (no download); else the packaged one; else build it now.
  function start() {
    if (starting) return;
    starting = true; failed = false;
    var say = function (t, waitingForPerson) {
      document.querySelector('#splash .splash-text').textContent = t;   // shown only while waiting on the person
      document.getElementById('splash').className = waitingForPerson ? 'waiting' : '';
    };
    say('Loading channels…');
    cache().get().then(Src.parse).then(function (remembered) {
      if (remembered && remembered.v === App.CATALOG_FORMAT) return remembered;
      if (remembered) {   // built by an older version of the app: rebuild now, keep it if offline
        say('Updating the channel list…');
        return buildFromIptv().then(function (r) { return Src.parse(r.json); }, function () { return remembered; });
      }
      return App.loadJson(App.config.localCatalog, 20000).then(function (d) {
        return App.isValidCatalog(d) ? d : null;
      }, function () { return null; });
    }).then(function (data) {
      if (data) return data;
      say('Getting the channel list…');
      return buildFromIptv().then(function (r) { return Src.parse(r.json); });
    }).then(function (data) {
      starting = false;
      newestDate = data.updated;
      setCatalog(data);
      pinLocalCountry();
      var splash = document.getElementById('splash');
      splash.className = 'out';                      // fade away, then leave the page for good
      setTimeout(function () { splash.style.display = 'none'; }, 450);
      var home = newHome();
      push(home);
      var last = ctx.catalog.listFor('recent');
      var open = ctx.store.choice('startOn');
      if (open === 'last' && last.length) home.play(last, 0);
      else if (open === 'favorites' && ctx.catalog.listFor('favorites').length) ctx.openList('favorites');
      setTimeout(maybeRefresh, App.config.refreshDelayMs);
    }).catch(function (err) {
      starting = false; failed = true;
      console.warn('No channel list:', err.message);   // not on screen: it can hold the address
      say('Could not get the channel list. Check that the TV is online. Press OK to try again.', true);
    });
  }

  App.boot = boot;
})(window.App = window.App || {});
