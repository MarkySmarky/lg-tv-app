// Edit here to change where the app looks for channel data.
(function (App) {
  'use strict';
  App.config = {
    version: '1.0.0',      // shown in the menu and Settings; keep equal to the TV manifests (tested)
    // The list packaged with the app (made on the installer's computer; not kept in the repo).
    localCatalog: 'data/catalog.json',
    // The TV builds a fresh list from iptv-org's public API itself (js/catalog-source.js).
    iptvApi: 'https://iptv-org.github.io/api/',
    maxAgeHours: 12,       // refresh the list when it is older than this
    minChannels: 1000,     // a smaller result means iptv-org had a bad moment: keep the current list
    refreshDelayMs: 8000,  // let the app settle before downloading
    useWorker: true,       // build in a background worker so the screen never freezes
    // Radio stations: Radio Browser's list of its servers, and the ones to ask when that is down.
    radioApi: 'https://all.api.radio-browser.info/json/servers',
    radioServers: ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info'],
    radioMax: 500,         // the most played stations of a country
    radioMaxAgeHours: 24,
    // Two-letter code to put first in Countries; empty = guess from the TV's language setting.
    homeCountry: '',
    // Playback timings (ms): source start timeout, guide preview delay, stall badge delay, stuck limit.
    startTimeout: 12000,
    previewDelay: 250,   // short enough to feel instant, long enough that holding ▲▼ doesn't tune every row
    openDelay: 700,      // the radio dial just opened: a slow TV draws and loads its logos first, then the sound starts
    turnDelay: 500,      // the dial turned: longer than between two presses, so stations passed on the way aren't tuned
    stallDelay: 600,
    stuckMs: 10000,
    restAfter: 120000,  // now playing on radio: how long without a button before the screen rests
    liveOffset: 16    // seconds behind live: room for the TV to buffer ahead
  };
})(window.App = window.App || {});
