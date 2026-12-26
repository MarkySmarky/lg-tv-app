# The app

The same on every TV. How it is layered: [docs/architecture.md](../docs/architecture.md).

## Rules

- App code (`app/`, `platforms/*/platform.js`) runs on old TV browsers: **ES2016 only** (LG webOS 4 is Chromium 53: no `async`), classic
  `<script>` files (no modules, no bundler), no inline scripts. `npm test` checks all of this.
- Anything drawn on screen follows [docs/design-system.md](../docs/design-system.md): colours live **only** in `app/themes.css`, and font
  sizes, weights, corners, motion and filters come from its lists. A new variable goes in every theme, a theme's CSS changes
  nothing but colours (Signal also has its own Home, `screens/stage.js`), and text must stay readable in all seven. Two gates check it: `npm test` (the rules) and `npm run e2e`
  (`e2e/design.spec.mjs`: every screen in every theme). A failure says what to do; don't loosen the check to get past it.
- `npm run lint` finds unused and undefined names. An `App.Something` it can't check: a new file also needs its
  `<script>` line in `index.html`, in the order it is used.

## Radio

- One `<video>` element plays everything, and a TV plays one stream at a time (tried on an LG, webOS 5:
  [tools/radio-test/](../tools/radio-test/README.md)). While `ctx.bar.on`, no screen may use the tuner: ask `ctx.bar` first.
- The list: `app/js/radio-build.js` (what is kept) and `radio-source.js` (fetch and cache, one country at a time).
  Screens: `screens/radio.js` and `screens/dial.js`. The player that plays on: `radio-bar.js`.
- A station has the shape of a TV channel with `r: 1`, so reuse the TV screens before writing a radio copy.
- Tests: `test/radio.test.mjs`, `e2e/radio*.spec.mjs`. They answer for Radio Browser themselves; never call it from a test.
