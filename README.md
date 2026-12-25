<p align="center">
  <img src="docs/screenshots/hero.png" alt="Live TV: live TV channels and radio stations from around the world, as a real app on your smart TV (LG webOS, Samsung Tizen)" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="LG webOS 5+" src="https://img.shields.io/badge/LG-webOS%205%2B-a50034.svg">
  <img alt="Samsung Tizen 4+" src="https://img.shields.io/badge/Samsung-Tizen%204%2B-1428a0.svg">
  <img alt="Android 7+ (experimental)" src="https://img.shields.io/badge/Android-7%2B%20(experimental)-3ddc84.svg">
  <a href="https://github.com/iptv-org/iptv"><img alt="Channels: iptv-org" src="https://img.shields.io/badge/channels-iptv--org-ffb020.svg"></a>
  <a href="https://www.radio-browser.info"><img alt="Radio: Radio Browser" src="https://img.shields.io/badge/radio-Radio%20Browser-2a9d8f.svg"></a>
  <img alt="No build step" src="https://img.shields.io/badge/build%20step-none-success.svg">
</p>

Live TV is a free app for live TV **and radio** that you install on your own TV (LG, Samsung, Android TV, Google
TV, Fire TV) or Android car head unit, so you don't have to use the TV's web browser. Channels come from the
community-maintained [iptv-org](https://github.com/iptv-org/iptv) list and radio stations from
[Radio Browser](https://www.radio-browser.info). Pick a country, rest on a channel to preview it, press OK for
full screen and use CH+/CH- to zap, or tune a station on the radio dial and keep browsing while it plays. It has
no account, no ads and no tracking. It is plain JavaScript that runs on TV engines as old as 2018.

## Features

- **About 10,000 channels**, grouped by country and category (News, Kids, Movies, Music…).
- **Remote-first:** arrows, OK, Back, CH+/CH- and the coloured buttons. The LG Magic Remote pointer works too; on a Fire TV remote, ⏩/⏪ change channel and Menu favorites.
- **Radio, in its own section:** a country's stations on a dial you tune with **◀ ▶**, by genre too, your own
  stations first. **OK** plays the station right there, and the screen rests after two minutes without a button so
  that a still picture doesn't burn into it. Favorites hold channels and stations together.
- **Radio while you browse:** press Back and the station plays on. Its player sits at the top of Home and the Radio
  page: **▲** reaches it, OK stops or plays, and CH+ and CH− change station. A TV can play only one thing at a time,
  so TV previews then show which station is playing, and the red button stops it. Opening a TV channel in full
  screen stops it too, until you start it again.
- **Instant preview:** rest on a channel in a list and it starts playing, with sound, beside the list.
- **Copes with unreliable streams:** it tries each channel's other sources, recovers from stalls without
  re-tuning, and says clearly when a channel is off-air, with *Next channel*, *Try again* and *Back*.
- **Countries and categories together:** in a country's list, press **▶** for its *Categories*, to see just its News or
  Kids; in a category's list, press **▶** for *Countries*, to see just one country.
- **Remote, pointer or touch:** arrows, LG's pointer and wheel, or swipes and taps on a car screen all move the same way.
- **A calm Home:** your *Favorites*, what you watched lately (*Recent*), and *Browse* for the countries and
  categories you pinned. One screen, each channel once, starting on the channel you watched last.
- **Favorites and pins:** the Yellow button stars a channel, or pins a country or category to Home.
- **Your own Home:** press Blue on Home to put your favorites in order, or to move or hide a row. Settings →
  *Reset home rows* brings everything back.
- **Your country first:** your country leads Countries and each category; the TV's language setting
  picks it, and Settings → *Your country* changes it. Until you
  have favorites or watched something, Home starts with its channels.
- **Seven themes:** Sunset, Signal (the app icon's charcoal and ember, with its own Home: live picture and what's on now), Ocean, Aurora, Velvet, Black (for OLED screens and dark rooms) and Daylight (for bright rooms).
  Settings → *Theme* shows them side by side, and OK applies one at once, everywhere in the app.
- **Make it yours:** Settings covers watching (preview sound, channel bar, CH+ direction), what the app opens
  on, Home's rows and background light, hiding channels that didn't play, watching history, and the clock,
  animations and button hints. Each line says what it does.
- **Search** across all channels, and the stations of one country: press **▶** to change between TV and radio.
- **Always current, straight from the source:** the TV downloads the channel list from iptv-org's
  public API itself, in the background, about twice a day. This project hosts no channel list.
  The package also carries a copy made at install time, so the first launch is instant.
- **No build step and no framework:** vanilla ES2017, checked automatically so it keeps working on old TVs.

## Supported TVs

| Maker | Platform | Tested on | Install method |
|---|---|---|---|
| LG | webOS 5+ (Chromium 68) | a 2020 model | Developer Mode + `npm run tv` |
| Samsung | Tizen 4.0+ | a 2018 model | Developer Mode + `npm run tv` (container) |

**Android TV, Google TV, Fire TV and Android car head units** (experimental, not yet tested on a real
device): see [Install on Android](#install-on-android).

Have another TV? Most smart TVs that can install apps from a computer can run it, and the TV-specific
code is small: see [Adding a TV brand](#adding-a-tv-brand). Out of scope: Roku (not a web platform)
and TVs whose apps load from a web address (Hisense VIDAA, Philips/Titan OS).

## Install on Android

One APK for Android TV, Google TV, Fire TV (Fire OS 6+) and Android car head units (Android 7+), rebuilt on
every merge: **https://github.com/MarkySmarky/live-tv/releases/download/latest/LiveTV.apk**

- **Car head unit or tablet:** open that link in its browser, open the downloaded file, and allow installs
  from the browser when Android asks.
- **Fire TV, Google TV, Android TV:** install the free *Downloader* app from the TV's app store, type the link
  into it, and install. Allow Downloader to install apps when the TV asks (Fire TV: Settings → My Fire TV →
  Developer options → Install unknown apps).
- **From a computer:** `npm run tv -- install android --tv <ip> --apk latest` (needs only `adb`:
  `brew install android-platform-tools`), or ask your coding agent.

Updates: install the newer APK the same way; favorites stay. Stick to one source per device: Android only
updates an app with the same signing key, so the "Latest build" APK and an APK you build yourself can't
replace each other.

## Install it on your TV

**Easiest: ask your coding agent.** Clone this repo, open your agent in it (Claude Code, Codex,
Cursor, …) and say *"install Live TV on my TV"*. It follows [AGENTS.md](AGENTS.md): it finds the TV,
checks everything, does what it can itself, and tells you the few things to do on the TV.

By hand, it's the same commands. You need [Node.js](https://nodejs.org) 22+ and a computer on the
same network as the TV:

```sh
git clone https://github.com/MarkySmarky/live-tv.git && cd live-tv && npm install
npm run tv -- find                          # lists the TVs on your network
npm run tv -- doctor <lg|samsung|android> --tv <ip> # what's missing, and who fixes it
npm run tv -- install <lg|samsung|android> --tv <ip>
```

`doctor` walks you through the TV side. In short:

**Want it different?** Ask your agent to change it. [Make it yours](docs/adapting.md) says where things are, how to keep
your changes when you update, and how to send one back.

### LG (webOS)

1. Create a free account at <https://webostv.developer.lge.com>.
2. On the TV: LG Content Store → **Developer Mode** → install, open, sign in. Turn on **Dev Mode
   Status** (the TV restarts), open the app again and turn on **Key Server**.
3. Put LG's own tools on the computer, with the `npm install` command that `doctor lg` shows (once; they stay in
   `~/.livetv/lg/tools/`, apart from this project: [why](SECURITY.md#what-to-know)).
4. `npm run tv -- install lg --tv <ip> --passphrase <code>` with the passphrase the Developer Mode
   app shows. Later updates: `npm run deploy`.
5. **Keep Developer Mode alive.** LG removes developer apps when the Developer Mode session runs out.
   The included workflow renews it every night from GitHub. The `DEVMODE_TOKEN` secret holds one
   session token per TV, one per line:
   ```sh
   npx --prefix ~/.livetv/lg/tools ares-novacom -d tv --run "cat /var/luna/preferences/devmode_enabled"   # prints the session token
   gh secret set DEVMODE_TOKEN                                                 # paste all tokens, one per line
   gh workflow run daily
   ```
   **More than one LG TV:** register each under its own name, so updating one never points the tools
   away from another: `npx --prefix ~/.livetv/lg/tools ares-setup-device -a tv2 -i "host=<ip>" -i "port=9922" -i "username=prisoner"`,
   then `DEVICE=tv2 npm run tv -- install lg --tv <ip> --passphrase <code>`. Read its token with
   `-d tv2` and set the secret again with every TV's token (the secret can't be read back, so collect
   all tokens each time).

### Samsung (Tizen)

Samsung's tools run inside a container, so you don't install Samsung's developer studio. You need
Docker Desktop or [Colima](https://github.com/abiosoft/colima) (`brew install colima docker`;
`doctor` tells you exactly what to run). Samsung's Developer Mode doesn't expire.

1. On the TV: open **Apps** and type **1 2 3 4 5** on the remote. Switch Developer Mode **On**, enter
   this computer's address as **Host PC IP** (`doctor` shows it), then restart the TV.
   - No number buttons? `npm run tv -- remote samsung --tv <ip> KEY_1 KEY_2 KEY_3 KEY_4 KEY_5`
     presses them over the network (the TV asks once to allow it). A USB keyboard works too.
   - If the TV's menus are in a right-to-left language, Left and Right are swapped in the address boxes.
2. `npm run tv -- install samsung --tv <ip>`. The first run downloads Samsung's tools (about 1 GB)
   and creates a signing certificate in `~/.livetv/samsung/`. **Keep that folder:** Samsung only
   accepts updates signed by the same certificate.

Developer Mode only accepts the computer at the Host PC IP. If your router gives the computer a new
address, `doctor` says so; update it on the TV, or reserve the address in the router.

### Android (Android TV, Google TV, Fire TV, car head units)

The quickest way needs no computer: see [Install on Android](#install-on-android). From a computer:

1. Turn on debugging. Android TV / Google TV: Settings → Device Preferences → About → press OK on
   **Build** 7 times, then Developer options → **Network debugging** (or USB debugging). Fire TV:
   Settings → My Fire TV → Developer options → **ADB debugging**. Head unit: Settings → About → tap
   **Build number** 7 times, then Developer options → Wireless/ADB debugging.
   - Only *Wireless debugging* (newer Google TV)? Open it, choose **Pair device with pairing code**, and
     add `--port <port> --pair-port <pairing port> --passphrase <code>` to the command below.
2. `npm run tv -- install android --tv <ip> --apk latest` pushes the ready APK with `adb`
   (`brew install android-platform-tools`). The TV asks once to allow this computer: choose **Allow**
   (tick *Always allow*) and run the command again.
3. Or build it yourself: the same command without `--apk latest`. That needs Docker or Colima (about
   2 GB the first time) and signs the app with a key of your own in `~/.livetv/android/`. **Keep that
   folder**, and stick to one kind per device: Android only updates an app signed with the same key.

## Using it

<p align="center">
  <img src="docs/screenshots/remote.png" alt="The remote: arrows move and tune the radio, OK opens or plays, Left opens the side menu, Red stops the radio, Yellow favorites, Blue edits Home rows or returns to the last channel, CH+/CH- change channel or station, numbers jump to a channel, Back goes back" width="880">
</p>

<details>
<summary>The same, as a table</summary>

| Remote | What it does |
|---|---|
| Arrows + **OK** | Move and open. Resting on a channel in a list plays it in the preview box. |
| **◀ Left** at the edge | Open the side menu (Home, Search, Favorites, Countries, Categories, Radio, Settings). |
| **▶ Right** in a channel list | In a country, its categories; in a category, its countries. |
| **OK** on a previewed channel | Full screen, without re-tuning. |
| **◀ ▶** on the radio dial | Tune through the stations. **▲** reaches the genres. |
| **OK** on the radio dial | Play or stop the station under the needle. |
| **Red** | On a TV preview that says the radio is playing: stop the radio. |
| **Yellow** | Favorite a channel or station, or pin a country or category to Home. Your own country is pinned for you the first time; **Yellow** on its circle in Browse unpins it, and it stays unpinned. |
| **Blue** on Home | Edit the focused row: **▲/▼** move it, **◀/▶** move the focused favorite, **Yellow** hides the row, **OK** or **Back** finishes. Settings → *Reset home rows* brings hidden rows back. |
| **CH+ / CH-** while watching | Next or previous channel. |
| **▲** above the first row of Home or Radio | Reach the radio player, while a station plays. |
| **Arrows** or **OK** while watching | Show the channel bar: logos along the bottom, with what's on now and next where there's a guide. **◀/▶** pick, **OK** plays. |
| **Number buttons** while watching | Go to that channel number (1 then 1 = channel 11). |
| **Blue** while watching | Back to the channel you watched before. |
| **CH+ / CH-** in a list | Page up or down. On Countries, jump to the next or previous letter. |
| **CH+ / CH-** on the radio dial or player | Change station (on a long dial, jump ten). |
| **Back** | Go back. Press it twice on Home to exit. |

</details>

## Development

```sh
npm install
npm test            # unit, contract, installer and docs tests (and an ES2017 check of the app)
npm run lint        # unused and undefined names
npm run e2e         # Playwright: drives the app in Chromium, using the keyboard as the remote
npm run perf        # speed and size limits, on a slowed-down Chromium
npm run serve       # preview at http://localhost:8080 (use a 1920x1080 window)
npm run screenshots # redraw the README's pictures from the app, with invented channels and stations
npm run build -- <brand>   # dist/<brand>/: the app packaged for one TV brand
npm run catalog     # build app/data/catalog.json from iptv-org (not committed) and print what was filtered out and why
npm run tv -- find | doctor | install | remote   # see "Install it on your TV"
```

To debug on the TV: **LG** `npx --prefix ~/.livetv/lg/tools ares-inspect -d tv -a com.family.livetv --open`. **Android** `adb logcat` shows the app's console.


### How it fits together

```mermaid
flowchart LR
  app["app/ (shared, ES2017)"] --> build["scripts/build.mjs"]
  brand["platforms/brand/<br/>adapter + manifest"] --> build
  build --> dist["dist/brand/"] --> tv["npm run tv -- install"] --> TV["the TV"]
```

More diagrams (channel data, app layers, install flow): [docs/architecture.md](docs/architecture.md).

| Path | What it is |
|---|---|
| `app/` | The TV app, the same on every TV: classic scripts (ES modules and `fetch` don't work from `file://` on TVs), native HLS playback, a virtualised channel grid, fallback across each channel's stream sources. |
| `platforms/<brand>/` | Everything brand-specific: remote keys and exit (`platform.js`), the app manifest (`files/`), finding and installing on that TV (`installer.mjs`). Contract: [platforms/README.md](platforms/README.md). |
| `scripts/screenshots.mjs`, `scripts/screenshots/` | Draw the README's pictures: the real app, driven like a remote, showing invented channels and stations. |
| `tools/radio-test/` | Not part of the app: a test page to find out what radio plays on a real TV. [How to run it](tools/radio-test/README.md). |
| `scripts/build.mjs`, `scripts/tv.mjs` | Build one brand's package; the `tv` command (find, doctor, install, remote). |
| `app/js/catalog-build.js`, `catalog-source.js` | The TV turns iptv-org's ~18 MB of JSON into a ~2.6 MB channel list, in a background worker, dropping NSFW, closed and blocklisted channels and streams that need custom HTTP headers. `scripts/build-catalog.mjs` runs the same code at install time and prints every drop. |
| `app/js/radio-build.js`, `radio-source.js` | Radio stations, one country at a time and only when Radio needs them: the TV asks [Radio Browser](https://www.radio-browser.info) for a country's 500 most played stations, keeps the ones a TV can play, merges duplicates and remembers the last five countries. |
| `.github/workflows/` | `ci`: tests and builds on every pull request. `daily`: renews LG's Developer Mode session (only where the owner set it up). `android-apk`: on every merge, builds and signs the Android APK (without a channel list) and replaces it in the *Latest build* release. |

### Adding a TV brand

Copy the closest folder in `platforms/`, fill it in, and run `npm test` until the contract test is
green for your folder; then test on a real TV and open a pull request. The step-by-step guide (for
people and coding agents) is in [platforms/AGENTS.md](platforms/AGENTS.md#adding-a-tv-brand).

## Security

Found a vulnerability? Report it in private: see [SECURITY.md](SECURITY.md).

## Contributing

Issues and pull requests are welcome, especially support for new TVs, translations and fixes for
specific TV models. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). What changed in each version is in
the [changelog](CHANGELOG.md).

**Broken or missing channel?** The channel list comes from iptv-org. Report it to
[iptv-org/iptv](https://github.com/iptv-org/iptv/issues), and every Live TV install picks up the fix
the next day. **Radio stations** come from Radio Browser, where anyone can
[add or correct a station](https://www.radio-browser.info).

## Disclaimer

Live TV is a player. It doesn't host, store, relay or publish any video, and it doesn't keep or
publish a channel list: each TV downloads the list of publicly available streams directly from the
[iptv-org](https://github.com/iptv-org/iptv) project's public API and plays them from the stations'
own servers. Radio stations come the same way from [Radio Browser](https://www.radio-browser.info). The availability, legality and content of those streams are the responsibility of the
stations that publish them. A stream removed from iptv-org (for example after a takedown request to
[iptv-org](https://github.com/iptv-org/iptv#legal)) disappears from every TV at its next refresh.
Some streams only work in their own country. This project is not affiliated with LG Electronics,
Samsung Electronics, Google, Amazon or iptv-org. Channel names and logos belong to their owners. Use it where
watching these streams is allowed. The app says this too: Settings → *Legal and privacy*.

## License

[MIT](LICENSE) for this project's code. The channel data the TV downloads comes from
[iptv-org](https://github.com/iptv-org), released under the
[Unlicense](https://github.com/iptv-org/iptv/blob/master/LICENSE). The radio station data comes from
[Radio Browser](https://api.radio-browser.info), which says it is in the public domain.
