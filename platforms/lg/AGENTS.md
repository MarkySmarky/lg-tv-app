# LG (webOS)

The steps for every TV are in the root [AGENTS.md](../../AGENTS.md); this is what differs here.

## Installing

- LG's own tools are not in `npm install`. Doctor gives the command that puts them in `~/.livetv/lg/tools/`; run them with
  `npx --prefix ~/.livetv/lg/tools ares-…`. Never add them to `package.json`: they bring known vulnerabilities.
- The person needs a free LG developer account and the Developer Mode app on the TV. When doctor asks for the passphrase,
  they read it off that app; run `install lg --tv <ip> --passphrase <code>`.
- LG ends Developer Mode sessions unless they are extended. After every LG install, set up the nightly renewal: the
  "Keep Developer Mode alive" in [docs/install.md](../../docs/install.md#with-commands).
- webOS 4 (2018-2019) is experimental: tell the person so, and ask them afterwards whether channels play and moving around is
  smooth. The radio and channel list need the TV to trust today's certificates; an old one may not.
- `LiveTV.ipk` in the *Latest build* release (`.github/workflows/lg-ipk.yml`) is for people without an agent. Here, `install lg`
  builds from source, with the person's own changes.

## A second LG TV

- Never re-point the existing `tv` device to it (the first TV stops getting updates): register it as `tv2` and install with
  `DEVICE=tv2`.
- The `DEVMODE_TOKEN` secret then holds every TV's token, one per line. Read them all again before setting it, and keep the
  tokens out of logs and output (ares-novacom prints an `[Info]` line before the token: drop it).

App id, never to change: `com.family.livetv`.
