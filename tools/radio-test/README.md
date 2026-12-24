# Radio test

A small app that shows what radio does on a real TV, before radio is planned for Live TV. It is **not part of Live TV**: it
installs next to it under its own name, **Radio test** (blue icon), and does not touch Live TV or its favorites.

It answers four questions:

1. Which formats play: MP3, AAC, AAC+ and HLS.
2. Does the screen saver come on during radio, and does the radio go on under it?
3. What happens to the radio when you leave the app and come back?
4. Can the TV show a muted video while the radio plays? (LG says that webOS TV does not officially support
   [two media players at once](https://webostv.developer.lge.com/faq/can-i-use-two-video-tags-at-the-same-time).)

## Put it on the TV

Use the computer you installed Live TV from, on the same network as the TV. In the `live-tv` folder:

```sh
npm install
node tools/radio-test/run.mjs find       # shows each TV's address
```

**LG**

1. On the TV, open the **Developer Mode** app. Check that Dev Mode Status is on and that the session has time left.
2. `node tools/radio-test/run.mjs install lg --tv <ip>`
3. If it asks for a passphrase: turn on **Key Server** in the Developer Mode app, read the code, and run the same command
   with `--passphrase <code>` at the end.

A second LG TV needs `DEVICE=tv2` in front of the command, as for Live TV.

**Samsung**

1. On the computer, start Docker or Colima (`colima start --vm-type vz --vz-rosetta`).
2. `node tools/radio-test/run.mjs install samsung --tv <ip>`

If something is missing, the command says what to do. The TV-side set-up is the same as for Live TV:
[Install it on your TV](../../README.md#install-it-on-your-tv). Radio test opens by itself when it is installed. Later, open it
from the TV's apps.

## Run the tests

Use Up, Down, OK and Back. Turn the sound up first. Do the formats first: the other tests play the first format that worked.

| Step | Time | What to do |
|---|---|---|
| **Test all formats** | about 3 minutes | After each format, say whether you hear music. |
| **Radio with silent video** | 1 minute | When asked, say whether you see a moving picture and hear the radio, both at once. |
| **Leave and come back** | 1 minute | When asked, press Home and open another app. Listen for 20 seconds, then open Radio test again. |
| **Screen saver, video player** | up to 30 minutes | Put the remote down for at least 15 minutes. When the screen saver comes on, listen, then press OK and answer. |
| **Screen saver, audio player** | up to 30 minutes | The same. The two may differ: LG says the screen saver stays off while a *video* plays full screen. |

Leave the TV's own screen saver and power settings as they are, and note them if you changed them before. When you are done, take a
photo of the list: it holds every result. Closing the app keeps them.

**What the results mean**

- **Plays, video player**: Live TV's own player can play it.
- **Plays, audio player only**: radio would need a second player in Live TV.
- **Silent**: the TV says that it plays, but nobody hears it.
- **Does not play**: the station answered, and the TV could not play it.
- **No answer**: the station or the network is down. This says nothing about the TV, so try again later.

## Results

| | LG | Samsung |
|---|---|---|
| TV model and year | NANO80, webOS 5 (24 December 2026) | |
| Second line on the test's screen (engine) | LG, browser engine 68 | |
| MP3 | Plays, started in 10.6 s | |
| MP3, http address | Plays, started in 10.4 s | |
| AAC | Plays, started in 3.0 s | |
| AAC+ (HE-AAC) | Plays, started in 2.8 s | |
| AAC+ v2 | Plays, started in 2.6 s | |
| HLS, AAC | Plays, started in 5.0 s | |
| HLS, MP3 | Plays, started in 4.4 s | |
| Screen saver, video player: came on after, radio went on? | Not known: stopped after 1:19 | |
| Screen saver, audio player: came on after, radio went on? | Not tested | |
| Radio with silent video | Not tested | |
| Leave: radio heard while away? | Not recorded | |
| Come back: goes on by itself, after Play, or needs a new start? | The TV had closed the app (likely, seen once) | |

## Afterwards

Remove **Radio test** from the TV like any other app. Take care to pick the blue icon: removing Live TV deletes its favorites.

## Good to know

- `node tools/radio-test/run.mjs serve` shows the page at <http://localhost:8090> on a computer. What plays there, or in the TV's
  own web browser, says little about an installed app: only the installed test counts.
- The sound comes from [Radio Mast's reference streams](https://www.radiomast.io/reference-streams), made for testing players.
  The addresses are at the top of `page/radio.js`. The picture for "Radio with silent video" is one of
  [Shaka Player's demo streams](https://github.com/shaka-project/shaka-player).
- The app plays radio only while a test runs, and sends nothing anywhere. Results stay on the TV.
