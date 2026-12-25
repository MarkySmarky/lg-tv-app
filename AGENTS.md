# AGENTS.md

Live TV is a free live-TV app for smart TVs (channels from iptv-org, radio stations from Radio Browser). One shared web app in `app/`,
one folder per TV brand in `platforms/`, and a command, `npm run tv`, that installs it on a TV.
How it fits together, in pictures: [docs/architecture.md](docs/architecture.md).

## Installing Live TV on someone's TV

Your person wants Live TV on their TV. You run the commands; they do what only a person at the TV
can do. Every command takes `--json` (exactly one JSON object on stdout) and exits `0` done, `2`
waiting on the person, `1` anything else.

1. `npm install`
2. `npm run tv -- find --json` lists TVs on this network (brand, ip, model). If there is more than
   one, ask which. If there is none: the TV must be on and on the same network as this computer.
3. `npm run tv -- doctor <brand> --tv <ip> --json`. Each check is `{ id, ok, detail, fix, who }`.
   - `who: "agent"`: run the `fix` yourself (installing tools, registering the TV), then run doctor again.
   - `who: "human"`: tell the person the `fix` in plain words, **one step at a time**, wait for them
     to say it's done, then run doctor again.
4. `npm run tv -- install <brand> --tv <ip> --json`. It runs the checks again, builds, installs and
   launches. Running it again later updates the app and keeps their favorites.
5. Ask the person to open a country and play a channel, then to open **Radio** and play a station.

Brand notes:
- **LG** (`platforms/lg/`): LG's own tools are not in `npm install`; doctor gives the command that puts them in
  `~/.livetv/lg/tools/` (run them with `npx --prefix ~/.livetv/lg/tools ares-…`). Never add them to `package.json`: they bring
  known vulnerabilities. The person needs a free LG developer account and the Developer Mode app
  on the TV. When doctor asks for the passphrase, the person reads it off the Developer Mode app;
  run `install lg --tv <ip> --passphrase <code>`. LG ends Developer Mode sessions unless they are
  extended; the README's "Keep Developer Mode alive" sets up the nightly renewal. Set it up after
  every LG install. **A second LG TV:** never re-point the existing `tv` device to it (the first TV
  stops getting updates); register it as `tv2` and install with `DEVICE=tv2`. The `DEVMODE_TOKEN`
  secret then holds every TV's token, one per line; read them all again before setting it, and keep
  the tokens out of logs and output (ares-novacom prints an `[Info]` line before the token: drop it).
- **Samsung** (`platforms/samsung/`): Samsung's tools run in a container, so you need Docker or
  Colima (doctor gives the command). The person turns on Developer Mode with **Apps → 1 2 3 4 5**.
  If their remote has no number buttons, you can press them: `npm run tv -- remote samsung --tv <ip>
  KEY_1 KEY_2 KEY_3 KEY_4 KEY_5` (the TV asks once to allow "Live TV"). The **Host PC IP** they enter
  must be this computer's address (doctor says which); on a right-to-left menu language, Left and
  Right are swapped in those boxes. The signing certificate in `~/.livetv/samsung/` must be kept:
  Samsung only accepts updates signed by the same certificate.

- **Android** (`platforms/android/`, experimental; Android TV, Google TV, Fire TV, Android car head units; not Android
  Automotive or Android Auto). Prefer `install android --tv <ip> --apk latest`: it pushes the CI build (GitHub release
  `latest`) with this computer's `adb` only (doctor gives the install command; no Docker). Without `--apk`, the APK is built from
  source in a container (Docker/Colima) and gets this computer's own signing key. The person turns on
  debugging: TV/Google TV Settings → Device Preferences → About → press OK on Build 7 times, then Developer options → Network
  debugging; Fire TV Developer options → ADB debugging; head unit Settings → About → tap Build number 7 times, then Developer
  options → Wireless/ADB debugging. With only Wireless debugging (no port 5555) they read out IP:port, pairing port and code:
  `install android --tv <ip> --port <p> --pair-port <pp> --passphrase <code>`. The TV's "Allow debugging?" prompt makes the
  install exit 2: the person chooses Allow (tick Always allow), then run again. `--apk <file>` pushes a file you have. A device
  keeps the kind it was first given (CI build or local build: different keys); mixing them exits 2 and explains. Keep `~/.livetv/android/release.keystore` and
  `keystore.pwd`: with a new key the device refuses updates. One-time CI setup: `npm run tv -- install android --package-only`
  (builds `~/.livetv/android/LiveTV.apk`, creates the key if missing), then
  `base64 -i ~/.livetv/android/release.keystore | gh secret set ANDROID_KEYSTORE_B64` and
  `gh secret set ANDROID_KEYSTORE_PWD < ~/.livetv/android/keystore.pwd`. Never cat or echo them.

Never uninstall the app from a TV to "fix" an install: that deletes the person's favorites.

## Radio, for agents changing the code

- One `<video>` element plays everything, and a TV plays one stream at a time (tried on an LG, webOS 5:
  [tools/radio-test/](tools/radio-test/README.md)). While `ctx.bar.on`, no screen may use the tuner: ask `ctx.bar` first.
- The list: `app/js/radio-build.js` (what is kept) and `radio-source.js` (fetch and cache, one country at a time).
  Screens: `screens/radio.js` and `screens/dial.js`. The player that plays on: `radio-bar.js`.
- A station has the shape of a TV channel with `r: 1`, so reuse the TV screens before writing a radio copy.
- Tests: `test/radio.test.mjs`, `e2e/radio*.spec.mjs`. They answer for Radio Browser themselves; never call it from a test.

## Rules for changing the code

- App code (`app/`, `platforms/*/platform.js`) runs on old TV browsers: **ES2017 only**, classic
  `<script>` files (no modules, no bundler), no inline scripts. `npm test` checks all of this.
- Anything drawn on screen follows [docs/design-system.md](docs/design-system.md): colours live **only** in `app/themes.css`, and font
  sizes, weights, corners, motion and filters come from its lists. A new variable goes in every theme, a theme's CSS changes
  nothing but colours (Signal also has its own Home, `screens/stage.js`), and text must stay readable in all seven. Two gates check it: `npm test` (the rules) and `npm run e2e`
  (`e2e/design.spec.mjs`: every screen in every theme). A failure says what to do; don't loosen the check to get past it.
- TV-brand code lives **only** in `platforms/<brand>/`. `app/` never mentions a brand (tested).
- **Never change an existing app id** (LG `com.family.livetv`; Samsung `LiveTVapp1.LiveTV`): a new
  id installs a second app with empty favorites.
- Secrets (certificate passwords, passphrases, tokens) never in logs, output or the repo.
- **Pictures in the README** are drawn by `npm run screenshots`, never taken by hand: change what a screen or a button
  does, then redraw and commit them. Only invented channels and stations, never a real broadcaster's name or logo.
- **No channel list in the repo and nothing published**: TVs download it from iptv-org, and radio stations from Radio Browser, themselves.
  Don't commit `app/data/`, and don't add a job that hosts a list.
- No personal details (names, emails, home addresses/IPs, exact TV serials) in code, docs or tests;
  record fixtures with ids, MACs and addresses blanked.
- Tests first: write the failing test, watch it fail, then the code.
- **Speed and size limits** (`e2e/performance.spec.mjs`): make the change fit. Ask the person before raising one, and give the
  reason in the pull request.
- **Commits** use the identity in this repo's git config (a GitHub no-reply address), never a work address. A new clone starts
  with the computer's own identity: check `git config user.email` before the first commit. Merge only when the person says so.
- **Several sessions at once:** each works in its own git worktree and never edits, commits or stashes in another's. They share
  `.git/config` and port 8765: don't change the first, and run e2e or perf only when the port is free (never stop a process you
  didn't start).

## Decisions that stay

The person decided these. Don't undo one, or change its test to get past it, without asking them first. A new decision gets a row
here and a test that guards it (`npm test` checks that every test named here exists).

| Decision | Guarded by |
|---|---|
| Seven themes: Sunset (the default), Signal, Ocean, Aurora, Velvet, Black, Daylight. TVs remember these ids: never rename one. | `test/theme.test.mjs`: "seven themes, the same ones in theme.js, the store and themes.css" |
| A theme covers everything on screen, and new screens and styles work in all seven. | `e2e/design.spec.mjs`: "every screen and every coloured style works in all seven themes" |
| The app's icon wears the theme's colours wherever the app shows it. The one in the TV's own list stays as it is. | `e2e/themes.spec.mjs`: "the app's icon wears the theme's colours, the same on the loading screen, in the menu and on Signal's Home" |
| Colours live only in `themes.css`, and every theme sets the same ones. | `test/theme.test.mjs`: "colours are written only in themes.css", `test/theme.test.mjs`: "every theme sets the same variables" |
| OK applies a theme at once and it lasts. The next start shows it from the first paint. | `e2e/themes.spec.mjs`: "OK applies a theme at once, the focus stays, and it is there after a restart", `e2e/themes.spec.mjs`: "the saved theme is set before the page draws anything" |
| Daylight stays dark around a picture. | `e2e/themes.spec.mjs`: "Daylight is light everywhere but around a picture" |
| Signal has its own Home: the focused channel plays in the icon's frame, with what is on now and next. The Theme screen says that it changes the layout. | `e2e/stage.spec.mjs`: "what is on now and next shows for the focused channel, without opening it", `e2e/themes.spec.mjs`: "a theme that also changes the Home layout says so: in words, in its picture and in the hints" |
| Black and Signal have no background light. | `e2e/themes.spec.mjs`: "Black and Signal have no background light, and the setting says so" |
| A channel's own colour is only a background, never text, a line or the focus. | `test/design.test.mjs`: "a channel's own colour is only ever a background: never text, a line, the focus or another variable" |
| Only `transform` and `opacity` animate, and nothing is blurred: slow TVs must stay smooth. | `test/design.test.mjs`: "motion: transitions and keyframes change only transform and opacity", `test/design.test.mjs`: "no blur, and filters only where the document allows them" |
| Every theme is as fast as the first. | `e2e/performance.spec.mjs`: "themes" |
| The app works on a 2018 TV, and draws its icons. | `test/compat.test.mjs`: "styles use only what the oldest TV engine has", `test/compat.test.mjs`: "no symbol characters on screen: icons are drawn" |
| The app never says on screen where the channel list comes from. The README does. | `test/compat.test.mjs`: "the app never says on screen where the channel list comes from" |
| Radio is apart from TV: its stations load only when Radio needs them, and a radio problem never delays or changes TV. | `e2e/radio.spec.mjs`: "TV starts and plays without asking for radio, and while radio hangs", `test/radio.test.mjs`: "five countries are remembered; the TV list is never touched" |
| CH+ and CH− stay in one kind: from a list with both, TV channels go to TV channels and stations to stations. | `e2e/radio-screens.spec.mjs`: "CH+ and CH- stay in one kind: from a list with both, TV goes to TV and radio to radio" |
| Radio has its own history: Recent on Home is TV only. | `e2e/radio-screens.spec.mjs`: "played and favorite stations come first, the focus stays, and Recent on Home stays TV only" |
| A station plays on while the person browses, with its player on Home. TV previews then have no video (a TV cannot play both): they say which station plays, and the red button stops it. A TV channel in full screen stops it too, and only the person starts it again. | `e2e/radio-bar.spec.mjs`: "a station plays on without a break, on the Radio page, on Home and through the menu", `e2e/radio-bar.spec.mjs`: "TV lists don't preview while the radio plays; a TV channel in full screen stops it for good", `e2e/radio-bar.spec.mjs`: "a TV preview says that the radio plays; red stops it and the preview starts at once" |
| A station is played on the dial itself: there is no full-screen station page. OK plays and stops, and Back leaves it playing. | `e2e/radio-screens.spec.mjs`: "a station is played on the dial itself: OK plays and stops it, Back leaves it playing" |
| The dial is light in Daylight, and goes dark after two minutes without a button (a still picture can burn into a screen). | `e2e/radio-screens.spec.mjs`: "Daylight: the dial is light, as there is no picture; the resting screen is dark", `e2e/radio-screens.spec.mjs`: "the screen rests when nobody touches the remote; the first button only wakes it" |
| A country's stations are a dial: the station's name stands above it, and the scale has no numbers or names (the source has no real frequencies). | `e2e/radio-screens.spec.mjs`: "a country is a dial: Left and Right tune, CH+ and CH- jump, and the scale has no numbers or names" |
| The previews show the country as its flag beside the name, not in words, unless the page's title already shows that flag. | `e2e/radio-screens.spec.mjs`: "the flag stands beside the name in the previews, and the country's name only without it" |
| A page's title shows a country as its flag, not in words (its name only when the flag can't be had). | `e2e/radio-screens.spec.mjs`: "page titles show a country as its flag, and its name only when the flag cannot be had" |
| A flag in the page's title isn't repeated on the page. | `e2e/radio-screens.spec.mjs`: "a page with a flag in its title does not repeat that flag below it" |
| In full screen, the time stands on the top right of the channel bar, with and without a guide. | `e2e/app.spec.mjs`: "the time stands on the top right of the channel bar, with and without a guide" |
| App ids never change. | `test/build.test.mjs`: "the app ids never change" |
| Every pull request runs all three checks, and none can be skipped. | `test/ci.test.mjs`: "the merge gate runs every scenario and the performance checks on each pull request" |

## Commands

```sh
npm test                     # unit, contract, installer and docs tests
npm run e2e                  # Playwright: the app in Chromium, keyboard as the remote
npm run perf                 # speed and size limits with a full-size invented list (e2e/performance.spec.mjs)
npm run serve                # preview at http://localhost:8080 (1920x1080)
npm run build -- <brand>     # dist/<brand>/
npm run screenshots          # redraw docs/screenshots/ (scripts/screenshots.mjs)
npm run catalog              # build app/data/catalog.json from iptv-org (never commit it)
npm run tv -- find | doctor | install | remote
```

## Adding a TV brand

Only TVs that can install an app from a computer (LG, Samsung, Android TV / Fire TV through a wrapper
app, …). Out of scope: Roku (not a web platform) and TVs whose apps load from a web address
(Hisense VIDAA, Philips/Titan OS).

1. Copy the closest folder: `cp -R platforms/samsung platforms/<brand>` (or `lg`).
2. `brand.json`: name, os, minVersion; `status: "experimental"` until tested on a real TV.
3. `platform.js`: set `id` to the folder name; map the remote's Back, CH+/CH- and colour keys (red stops the radio);
   `registerKeys`, `exit`, `onResume` for that TV.
4. `files/`: the TV's app manifest. Never reuse another brand's app id format blindly.
5. `installer.mjs`: `detect`, `checks`, `install` (and `remote` if the TV has a network remote).
   Record a real answer from the TV into `fixtures/` and test against it with fake `run`/`net`.
6. `npm test` until the `platforms/<brand>` group is green. The contract is in
   [platforms/README.md](platforms/README.md); if you need a new hook, that's its own small PR first.
7. Test on a real TV with `npm run tv -- install <brand> --tv <ip>`, TV and radio both; then set `status: "supported"`,
   add the model to `testedModels` and a row to the README's Supported TVs table, and list it here.
8. Open a pull request with the TV model and OS version you tested on.

Supported now: `platforms/lg/` (webOS 5+), `platforms/samsung/` (Tizen 4.0+). Experimental: `platforms/android/`. Desktop preview and
tests: `platforms/browser/`.
