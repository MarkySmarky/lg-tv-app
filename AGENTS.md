# AGENTS.md

Live TV is a free live-TV app for smart TVs (channels from iptv-org). One shared web app in `app/`,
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
5. Ask the person to open a country and play a channel.

Brand notes:
- **LG** (`platforms/lg/`): the person needs a free LG developer account and the Developer Mode app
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

## Rules for changing the code

- App code (`app/`, `platforms/*/platform.js`) runs on old TV browsers: **ES2017 only**, classic
  `<script>` files (no modules, no bundler), no inline scripts. `npm test` checks all of this.
- Anything drawn on screen follows [docs/design-system.md](docs/design-system.md): colours live **only** in `app/themes.css`, and font
  sizes, weights, corners, motion and filters come from its lists. A new variable goes in every theme, a theme changes nothing but
  colours, and text must stay readable in all six. Two gates check it: `npm test` (the rules) and `npm run e2e`
  (`e2e/design.spec.mjs`: every screen in every theme). A failure says what to do; don't loosen the check to get past it.
- TV-brand code lives **only** in `platforms/<brand>/`. `app/` never mentions a brand (tested).
- **Never change an existing app id** (LG `com.family.livetv`; Samsung `LiveTVapp1.LiveTV`): a new
  id installs a second app with empty favorites.
- Secrets (certificate passwords, passphrases, tokens) never in logs, output or the repo.
- **No channel list in the repo and nothing published**: TVs download it from iptv-org themselves.
  Don't commit `app/data/`, and don't add a job that hosts a list.
- No personal details (names, emails, home addresses/IPs, exact TV serials) in code, docs or tests;
  record fixtures with ids, MACs and addresses blanked.
- Tests first: write the failing test, watch it fail, then the code.

## Commands

```sh
npm test                     # unit, contract, installer and docs tests
npm run e2e                  # Playwright: the app in Chromium, keyboard as the remote
npm run perf                 # speed and size limits with a full-size invented list (e2e/performance.spec.mjs)
npm run serve                # preview at http://localhost:8080 (1920x1080)
npm run build -- <brand>     # dist/<brand>/
npm run catalog              # build app/data/catalog.json from iptv-org (never commit it)
npm run tv -- find | doctor | install | remote
```

## Adding a TV brand

Only TVs that can install an app from a computer (LG, Samsung, Android TV / Fire TV through a wrapper
app, …). Out of scope: Roku (not a web platform) and TVs whose apps load from a web address
(Hisense VIDAA, Philips/Titan OS).

1. Copy the closest folder: `cp -R platforms/samsung platforms/<brand>` (or `lg`).
2. `brand.json`: name, os, minVersion; `status: "experimental"` until tested on a real TV.
3. `platform.js`: set `id` to the folder name; map the remote's Back, CH+/CH- and colour keys;
   `registerKeys`, `exit`, `onResume` for that TV.
4. `files/`: the TV's app manifest. Never reuse another brand's app id format blindly.
5. `installer.mjs`: `detect`, `checks`, `install` (and `remote` if the TV has a network remote).
   Record a real answer from the TV into `fixtures/` and test against it with fake `run`/`net`.
6. `npm test` until the `platforms/<brand>` group is green. The contract is in
   [platforms/README.md](platforms/README.md); if you need a new hook, that's its own small PR first.
7. Test on a real TV with `npm run tv -- install <brand> --tv <ip>`; then set `status: "supported"`,
   add the model to `testedModels` and a row to the README's Supported TVs table, and list it here.
8. Open a pull request with the TV model and OS version you tested on.

Supported now: `platforms/lg/` (webOS 5+), `platforms/samsung/` (Tizen 4.0+). Experimental: `platforms/android/`. Desktop preview and
tests: `platforms/browser/`.
