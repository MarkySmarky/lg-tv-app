// Pure navigation math for the remote's arrow keys. Returns -1 / null when the move
// would leave the component (so the screen can hand focus to a header, etc.).
(function (App) {
  'use strict';

  function gridMove(i, n, cols, dir) {
    if (n <= 0) return -1;
    var r = Math.floor(i / cols), c = i % cols, lastRow = Math.floor((n - 1) / cols);
    if (dir === 'left') return c === 0 ? -1 : i - 1;
    if (dir === 'right') return (c === cols - 1 || i === n - 1) ? -1 : i + 1;
    if (dir === 'up') return r === 0 ? -1 : i - cols;
    if (dir === 'down') return r === lastRow ? -1 : Math.min(i + cols, n - 1);
    return -1;
  }

  // pos: {r, c}; lengths: items per row; mem: last column used in each row.
  function rowsMove(pos, lengths, mem, dir) {
    var len = lengths[pos.r];
    if (dir === 'left') return pos.c > 0 ? { r: pos.r, c: pos.c - 1 } : null;
    if (dir === 'right') return pos.c < len - 1 ? { r: pos.r, c: pos.c + 1 } : null;
    var step = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    if (!step) return null;
    for (var r = pos.r + step; r >= 0 && r < lengths.length; r += step) {
      if (lengths[r] > 0) return { r: r, c: Math.min(mem[r] || 0, lengths[r] - 1) };
    }
    return null;
  }

  // First letter, accents removed, for A–Z jumps.
  function letterOf(name) { return String(name || '').normalize('NFD').charAt(0).toUpperCase(); }
  // CH+/CH- on an alphabetical list: start of the next / previous letter group (stays put at the ends).
  function letterJump(names, i, dir) {
    var cur = letterOf(names[i]), j;
    if (dir === 'next') {
      for (j = i + 1; j < names.length; j++) if (letterOf(names[j]) !== cur) return j;
      return i;
    }
    var start = i;
    while (start > 0 && letterOf(names[start - 1]) === cur) start--;
    if (start === 0) return 0;
    var prev = letterOf(names[start - 1]);
    for (j = start - 1; j > 0 && letterOf(names[j - 1]) === prev; j--);
    return j;
  }
  // Home rows: keys in the saved order first, the rest after in their default order.
  function arrangeRows(keys, order) {
    var saved = order.filter(function (k) { return keys.indexOf(k) !== -1; });
    return saved.concat(keys.filter(function (k) { return saved.indexOf(k) === -1; }));
  }

  // Swap key with its nearest neighbour among those shown (hidden or empty ones don't count, nor
  // ones that aren't in keys). For Home's rows, and for the favorites (up = left, down = right).
  function moveKey(keys, key, dir, shown) {
    shown = shown.filter(function (k) { return keys.indexOf(k) !== -1; });
    var out = keys.slice(), other = shown[shown.indexOf(key) + (dir === 'up' ? -1 : 1)];
    if (!other || shown.indexOf(key) === -1) return out;
    var i = out.indexOf(key), j = out.indexOf(other);
    out[i] = other; out[j] = key;
    return out;
  }

  App.Nav = { arrangeRows: arrangeRows, moveKey: moveKey, gridMove: gridMove, rowsMove: rowsMove, letterJump: letterJump, letterOf: letterOf };
})(window.App = window.App || {});
