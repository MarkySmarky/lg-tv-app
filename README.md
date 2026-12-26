<p align="center">
  <img src="docs/screenshots/hero.webp" alt="A TV on the wall of a living room in the evening, showing the Home screen of Live TV. Beside it: Live TV, live TV and radio from around the world, on your own smart TV (LG, Samsung, Android TV, Fire TV). Your coding agent installs it." width="100%">
</p>

<p align="center">
  <a href="https://github.com/MarkySmarky/live-tv/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/MarkySmarky/live-tv/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/MarkySmarky/live-tv/actions/workflows/security.yml"><img alt="Security checks" src="https://github.com/MarkySmarky/live-tv/actions/workflows/security.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

About 10,000 live TV channels, and radio from around the world, in an app made for the remote. It is free, with no account,
no ads and no tracking. It isn't in an app store: your coding agent builds it from this repo and puts it on your own TV,
with whatever you like changed on the way. For LG and Android there is also a ready-made package.

https://github.com/user-attachments/assets/6b60d1f2-a1cd-4c53-8a03-a161b3c5ddcd

## Install it

Open your coding agent (Claude Code, Codex, Cursor, …) on a computer on the same network as the TV, and say:

```text
Clone https://github.com/MarkySmarky/live-tv and install it on my TV. Follow its AGENTS.md.
```

The agent finds the TV, checks what is missing, builds the app and installs it. It tells you, one step at a time, the few things
only you can do on the TV, such as turning on Developer Mode.

| Maker | Platform | Tested on | What you need |
|---|---|---|---|
| LG | webOS 5+; webOS 4 (2018-2019) is experimental | a 2020 model; webOS 4 not yet on a real TV | A free LG developer account |
| Samsung | Tizen 4.0+ | a 2018 model | Docker or Colima on the computer |
| Android TV, Google TV, Fire TV, car head units (experimental) | Android 7+, Fire OS 6+ | not yet on a real device | `adb` for the ready-made app; Docker or Colima to build your own |

The computer also needs [Node.js](https://nodejs.org) 22+. Rather do it yourself? [Install by hand](docs/install.md).

**No agent and no commands?** Install the ready-made package, rebuilt on every merge: on [LG](docs/install.md#with-an-app-no-commands)
with a free app on a computer, on [Android](docs/install.md#without-a-computer) with no computer at all. Neither needs Node.js.

Another TV? Your agent can [add its brand](platforms/AGENTS.md#adding-a-tv-brand), if the TV can install apps from a computer.

## Make it yours

Theme, country, Home's rows and much more are in the app's Settings. For the rest, ask your agent:

```text
Leave out the shopping channels, and install it on my TV again.
```

[Make it yours, and give back](docs/adapting.md) tells it where things are, how to keep your changes when you update, and how
to send one back here for everyone.

## What it does

**Your new TV.** It's the screen you already have on the wall, and the remote you already hold. Everything you see on it is new.

<p align="center">
  <img src="docs/screenshots/living-room.webp" alt="A living room in the evening, with Live TV on the TV on the wall: hot-air balloons over a misty valley, and a bar of channels below them. Above it: Your new TV." width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/moments.webp" alt="The same TV at four moments. Seen from the sofa, with the remote on its arm: a list of channels, with a sailing race playing beside it. In the evening: Home, with favorites, recent channels and the radio playing. On a sunny morning: a country's radio stations on a dial, in the light Daylight theme. At night: a concert in full screen, in the Black theme." width="100%">
</p>

- **Channels by country and category,** with your own country first, search, favorites and what you watched lately.
- **Instant preview:** rest on a channel and it plays beside the list. OK makes it full screen without tuning again.
- **Copes with unreliable streams:** it tries a channel's other sources, recovers from stalls, and says clearly when a channel
  is off-air.
- **Radio on a dial:** a country's stations, by genre too. A station plays on while you browse.
- **A Home you arrange:** order your favorites, pin countries and categories, move or hide rows.
- **Seven themes,** from pure black for OLED screens to Daylight for bright rooms.
- **Always current:** the TV downloads the channel list from [iptv-org](https://github.com/iptv-org/iptv) itself, about twice a
  day, and radio stations from [Radio Browser](https://www.radio-browser.info). This project hosts no list.
- **Runs on old TVs:** plain JavaScript with no framework, checked for TV browsers from 2018.

## Using it

<p align="center">
  <img src="docs/screenshots/remote.png" alt="The remote and what its buttons do. Arrows move, preview a channel and tune the radio, and Left at the edge opens the menu. OK opens or plays. Back goes back. Red stops the radio, Yellow favorites or pins, Blue edits Home rows or goes back to the last channel. CH+ and CH- change channel or station. Numbers jump to a channel." width="100%">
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

## For developers and their agents

```sh
npm install
npm run serve       # the app at http://localhost:8080 (use a 1920x1080 window)
npm run lint        # unused and undefined names
npm test            # unit, contract, installer and docs tests
npm run e2e         # drives the app in Chromium, with the keyboard as the remote
npm run perf        # speed and size limits
npm run screenshots # redraw the pictures on this page from the app
```

| Read | For |
|---|---|
| [AGENTS.md](AGENTS.md) | The rules, the decisions that stay, and which checks a change needs |
| [docs/architecture.md](docs/architecture.md) | How it fits together, in diagrams, and where things are |
| [docs/design-system.md](docs/design-system.md) | Colours, sizes and motion |
| [platforms/README.md](platforms/README.md) | What a TV brand must provide |

To debug on a TV: **LG** `npx --prefix ~/.livetv/lg/tools ares-inspect -d tv -a com.family.livetv --open`. **Android** `adb logcat`
shows the app's console.

## Contributing

Issues and pull requests are welcome, especially support for new TVs, translations and fixes for specific TV models. See
[CONTRIBUTING.md](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md) and the [changelog](CHANGELOG.md). Found a
vulnerability? Report it in private: [SECURITY.md](SECURITY.md).

**Broken or missing channel?** Report it to [iptv-org/iptv](https://github.com/iptv-org/iptv/issues), and every TV picks up the
fix the next day. Radio stations can be added or corrected at [Radio Browser](https://www.radio-browser.info).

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
