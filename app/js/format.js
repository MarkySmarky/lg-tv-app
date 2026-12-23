// Small text helpers shared by the screens.
(function (App) {
  'use strict';
  var ICONS = {
    news: '📰', sports: '⚽', kids: '🧸', movies: '🎬', music: '🎵', documentary: '🌿', animation: '🎨',
    auto: '🚗', business: '💼', classic: '📼', comedy: '😂', cooking: '🍳', culture: '🎭', education: '🎓',
    entertainment: '⭐', family: '👪', general: '📺', interactive: '🎮', legislative: '🏛', lifestyle: '🌸',
    outdoor: '🏕', public: '📡', relax: '🧘', religious: '🕊', science: '🔬', series: '🎞', shop: '🛍',
    travel: '✈️', weather: '⛅'
  };
  function greeting(hour) {
    if (hour >= 5 && hour <= 11) return 'Good morning';
    if (hour >= 12 && hour <= 17) return 'Good afternoon';
    return 'Good evening';
  }
  // The Home light follows the sun, in eight moods. Sunrise and sunset come from the date alone.
  // shortcut: assumes about 35° latitude, and south only where summer time shows it; use a real location if TVs far from that look wrong.
  function dayPart(d) {
    var y = d.getFullYear(), jan = -new Date(y, 0, 1).getTimezoneOffset(), jul = -new Date(y, 6, 1).getTimezoneOffset();
    var noon = 12 + (-d.getTimezoneOffset() - Math.min(jan, jul)) / 60;
    var season = Math.cos(2 * Math.PI * ((d - new Date(y, 0, 1)) / 864e5 - 171) / 365) * (jan > jul ? -1 : 1);
    var half = 6 + 1.2 * season, h = d.getHours() + d.getMinutes() / 60;
    var up = h - (noon - half), left = noon + half - h;
    if (up < -2) return 'night';
    if (up < -0.75) return 'earlybird';
    if (up < 0.75) return 'dawn';
    if (h < noon - 1) return 'morning';
    if (h < noon + 1.5) return 'midday';
    if (left > 1.25) return 'afternoon';
    if (left > -0.5) return 'sunset';
    return h < 22 ? 'evening' : 'night';
  }
  function categoryIcon(id) { return ICONS[id] || '📺'; }
  // "1 channel", "3 channels", "9,993 channels".
  function channels(n) { return n.toLocaleString('en') + (n === 1 ? ' channel' : ' channels'); }

  // Why a channel can't be watched, in words. reason: geo | gone | down (from the tuner).
  function offAir(reason, ch, countryName) {
    var n = ch.n;
    if (reason === 'geo') {
      return { msg: n + " isn't available in your country",
        note: 'Its broadcaster only allows viewers in ' + (countryName || 'some countries') + '.' };
    }
    if (reason === 'gone') {
      var partTime = ch.s.some(function (s) { return s.n; });
      return { msg: n + ' is off-air right now',
        note: partTime ? "It doesn't broadcast around the clock. Try again later."
          : 'Its streams have stopped. Channels come and go; it may be back later.' };
    }
    return { msg: n + " isn't responding right now",
      note: (ch.s.length > 1 ? 'We tried all ' + ch.s.length + ' sources.' : 'We tried its only source.') +
        ' It may be a passing problem; try again in a minute.' };
  }
  var SHORT = { geo: 'Not available in your country', gone: 'Off-air right now' };
  function offAirShort(reason) { return SHORT[reason] || 'Not responding right now'; }

  // 21:05, or 9:05 PM when h12.
  function clock(d, h12) {
    var m = ('0' + d.getMinutes()).slice(-2), h = d.getHours();
    return h12 ? ((h + 11) % 12 + 1) + ':' + m + (h < 12 ? ' AM' : ' PM') : ('0' + h).slice(-2) + ':' + m;
  }

  App.Format = { clock: clock, greeting: greeting, dayPart: dayPart, categoryIcon: categoryIcon, channels: channels,
    offAir: offAir, offAirShort: offAirShort };
})(window.App = window.App || {});
