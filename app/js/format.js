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
  // The Home sky follows the hour, in eight moods from the early bird to the night owl.
  function dayPart(hour) {
    if (hour === 4) return 'earlybird';
    if (hour >= 5 && hour <= 6) return 'dawn';
    if (hour >= 7 && hour <= 10) return 'morning';
    if (hour >= 11 && hour <= 13) return 'midday';
    if (hour >= 14 && hour <= 16) return 'afternoon';
    if (hour >= 17 && hour <= 18) return 'sunset';
    if (hour >= 19 && hour <= 21) return 'evening';
    return 'night';
  }
  function quality(height) {
    if (!height) return '';
    if (height >= 2160) return '4K';
    if (height >= 1080) return 'HD 1080p';
    if (height >= 720) return 'HD 720p';
    return 'SD';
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

  App.Format = { clock: clock, greeting: greeting, dayPart: dayPart, quality: quality, categoryIcon: categoryIcon, channels: channels,
    offAir: offAir, offAirShort: offAirShort };
})(window.App = window.App || {});
