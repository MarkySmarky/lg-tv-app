# How Live TV fits together

Three pictures and a map: where the channels come from, how the app is layered, and how a build gets onto a
TV. Everything TV-specific lives in `platforms/<brand>/`; the contract for that folder is in
[platforms/README.md](../platforms/README.md).

## 1. Channel data

```mermaid
flowchart LR
  iptv["iptv-org public API<br/>(channels, streams, logos)"] -->|"~3 MB download, about twice a day"| worker["background worker on the TV<br/>catalog-build.js"]
  worker -->|"channel list ~2.7 MB"| store["kept on the TV<br/>(its own storage)"]
  store --> app["Live TV app"]
  install["at install time:<br/>scripts/build-catalog.mjs"] -.->|"starting copy in the package"| app
  streams["stations' own servers"] -->|"video"| app
```

This project hosts no channel list. Each TV downloads iptv-org's ~18 MB of JSON itself (about 3 MB
compressed) when its list is older than 12 hours, and turns it into a compact list in a background
worker (dropping NSFW, closed and blocklisted channels and streams that need custom headers), so the
screen never freezes. It is kept in the TV's IndexedDB and put on screen when the app is out of sight
(or at the next launch), because reading it takes the TV about half a second. The package carries a starting copy made on the installer's computer, never
committed to the repo. Video always comes straight from the stations' servers.

Radio stations are a second, separate list (`radio-build.js`, `radio-source.js`). The TV asks Radio Browser for one country at a
time, up to 0.6 MB, only when Radio needs it, and keeps the last five countries in the same storage under their own keys. An old
list shows at once and is refreshed for the next time. Favorite and recent stations are also kept as copies in the store, so they
play without any list. Stations have the shape of a TV channel with `r: 1`, so the lists, search and the player work with both.
Nothing here runs when the app starts, so a radio problem never delays or changes TV.

The Radio screens (`screens/radio.js`) reuse the TV ones: `stationsCtx()` is the app's `ctx` with a country's stations as its
catalog, so countries and search need no second version. Stations have no full-screen player: they are on a dial
(`screens/dial.js`), which plays the station under its needle. It holds a country's stations, with its genres in a row above, or
the list a station was opened from.
OK on the dial, or opening a station anywhere (`ctx.play`), hands it to `ctx.bar` (`radio-bar.js`), which owns the sound while the person browses and draws the player on Home and the Radio page. There is one `<video>`, so while `ctx.bar.on` no screen may use the tuner: lists show no preview: they name the station and
offer to stop it (the red button, or a click). A TV's media pipeline plays one stream at a time, so radio and a muted
preview cannot run together (tried on an LG with webOS 5, `tools/radio-test/`). A TV channel in full screen takes the `<video>` and the radio stays stopped.

## 2. App layers

```mermaid
flowchart TB
  subgraph screens["Screens (app/js/screens)"]
    home["home"] --- list["list"] --- countries["countries"] --- search["search"] --- player["player"] --- radio["radio + dial"] --- settings["settings + themes"]
  end
  subgraph core["Shared core (app/js), identical on every TV, ES2016"]
    nav["nav + keys"] --- store["store"] --- catalog["catalog"] --- tuner["tuner + probe"] --- ui["ui + menu"]
  end
  screens --> core
  core -->|"only through"| contract{{"App.Platform<br/>id, keys, registerKeys, exit, onResume"}}
  contract --> lg["platforms/lg"]
  contract --> samsung["platforms/samsung"]
  contract --> android["platforms/android"]
  contract --> browser["platforms/browser<br/>(desktop, tests)"]
  contract -.-> next["platforms/your-tv"]
```

Every colour is a variable in `app/themes.css`, one block per theme. `theme.js` puts the chosen theme's class on `<html>`
before the first paint; nothing else in the app knows which theme is on, except Settings. The rules for anything on screen are in
[design-system.md](design-system.md).

The shared app never mentions a TV brand (a test checks this). Remote keys, exiting the app and "the
app came back to the front" are the brand's job, through `App.Platform`.

## 3. Build and install

```mermaid
flowchart LR
  app["app/"] --> build["scripts/build.mjs brand"]
  brand["platforms/brand/<br/>platform.js + files/"] --> build
  build --> dist["dist/brand/"]
  agent["you or your agent:<br/>npm run tv -- install brand --tv ip"] --> doctor["installer.mjs checks()<br/>who fixes what: agent or human"]
  doctor -->|"all ok"| install["installer.mjs install()"]
  dist --> install
  install -->|"LG: webOS tools in ~/.livetv/lg/tools"| tvlg["LG TV"]
  install -->|"Samsung: Tizen tools in a container"| tvs["Samsung TV"]
  install -->|"Android: build tools + adb in a container"| tva["Android device"]
```

`npm run tv -- find` discovers TVs on the network, `doctor` reports each prerequisite with its fix
and who does it (the agent, or the person at the TV), and `install` builds and installs. Re-running
`install` updates the app in place, so favorites stay.

## 4. Where things are

| Path | What it is |
|---|---|
| `app/` | The TV app, the same on every TV: classic scripts (ES modules and `fetch` don't work from `file://` on TVs), native HLS playback, a virtualised channel grid, fallback across each channel's stream sources. |
| `platforms/<brand>/` | Everything brand-specific: remote keys and exit (`platform.js`), the app manifest (`files/`), finding and installing on that TV (`installer.mjs`). Contract: [platforms/README.md](../platforms/README.md). |
| `scripts/screenshots.mjs`, `scripts/screenshots/` | Draw the README's pictures: the real app, driven like a remote, showing invented channels and stations, on the TV of a rendered living room. The room itself is made with [Blender](../scripts/screenshots/blender/README.md). |
| `tools/radio-test/` | Not part of the app: a test page to find out what radio plays on a real TV. [How to run it](../tools/radio-test/README.md). |
| `scripts/build.mjs`, `scripts/tv.mjs` | Build one brand's package; the `tv` command (find, doctor, install, remote). |
| `app/js/catalog-build.js`, `catalog-source.js` | The TV turns iptv-org's ~18 MB of JSON into a ~2.7 MB channel list, in a background worker, dropping NSFW, closed and blocklisted channels and streams that need custom HTTP headers. `scripts/build-catalog.mjs` runs the same code at install time and prints every drop. |
| `app/js/radio-build.js`, `radio-source.js` | Radio stations, one country at a time and only when Radio needs them: the TV asks [Radio Browser](https://www.radio-browser.info) for a country's 500 most played stations, keeps the ones a TV can play, merges duplicates and remembers the last five countries. |
| `.github/workflows/` | `ci`: tests and builds on every pull request. `daily`: renews LG's Developer Mode session (only where the owner set it up). `security-reports`: looks for new private vulnerability reports every day (only where the owner set it up). `android-apk`: on every merge, builds and signs the Android APK (without a channel list) and replaces it in the *Latest build* release. `lg-ipk`: the same for the LG package, which needs no signing. |
