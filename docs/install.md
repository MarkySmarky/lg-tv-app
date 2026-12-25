# Install by hand

Your coding agent does all of this for you: see [Install it](../README.md#install-it). This page is for doing it yourself, and for
the parts on the TV.

You need [Node.js](https://nodejs.org) 22+ and a computer on the
same network as the TV:

```sh
git clone https://github.com/MarkySmarky/live-tv.git && cd live-tv && npm install
npm run tv -- find                          # lists the TVs on your network
npm run tv -- doctor <lg|samsung|android> --tv <ip> # what's missing, and who fixes it
npm run tv -- install <lg|samsung|android> --tv <ip>
```

`doctor` walks you through the TV side. In short:

## LG (webOS)

1. Create a free account at <https://webostv.developer.lge.com>.
2. On the TV: LG Content Store → **Developer Mode** → install, open, sign in. Turn on **Dev Mode
   Status** (the TV restarts), open the app again and turn on **Key Server**.
3. Put LG's own tools on the computer, with the `npm install` command that `doctor lg` shows (once; they stay in
   `~/.livetv/lg/tools/`, apart from this project: [why](../SECURITY.md#what-to-know)).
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

## Samsung (Tizen)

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

## Android (experimental)

### Without a computer

One APK for Android TV, Google TV, Fire TV (Fire OS 6+) and Android car head units (Android 7+), rebuilt on
every merge: **https://github.com/MarkySmarky/live-tv/releases/download/latest/LiveTV.apk**

- **Car head unit or tablet:** open that link in its browser, open the downloaded file, and allow installs
  from the browser when Android asks.
- **Fire TV, Google TV, Android TV:** install the free *Downloader* app from the TV's app store, type the link
  into it, and install. Allow Downloader to install apps when the TV asks (Fire TV: Settings → My Fire TV →
  Developer options → Install unknown apps).

Updates: install the newer APK the same way; favorites stay. Stick to one source per device: Android only
updates an app with the same signing key, so the "Latest build" APK and an APK you build yourself can't
replace each other.

### From a computer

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
