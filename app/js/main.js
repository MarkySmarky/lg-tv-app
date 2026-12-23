// Starts the app. A file, not an inline <script>: Samsung TVs only run scripts from the app's files.
(function () {
  'use strict';
  // The page is 1920 wide and scaled to the screen's width, so a screen wider than 16:9 (a car's) would
  // cut off the bottom. Ask for a page as wide as the screen's shape instead: all 1080 lines fit.
  function fitScreen() {
    var shape = window.innerWidth / window.innerHeight;
    var width = shape > 1.78 ? Math.round(1080 * shape) : 1920;
    var meta = document.querySelector('meta[name=viewport]');
    // The sizes read back are rounded, so the same screen can give a width a few pixels off: without the margin it never settles.
    if (Math.abs(parseInt(meta.content.slice(6), 10) - width) > 4) meta.content = 'width=' + width + ', height=1080';
  }
  fitScreen();
  window.addEventListener('resize', fitScreen);  // Android hides its bars a moment after the start
  document.body.className = 'sky-' + App.Format.dayPart(new Date());  // the loading screen's light; Home keeps its own up to date
  App.boot();
})();
