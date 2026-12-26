# Security

## Report a vulnerability

Please report it in private: [open a private report](https://github.com/MarkySmarky/live-tv/security/advisories/new).
Don't open a public issue. Say what you found, how to repeat it, and which TV or computer it affects.

You get a first answer within 7 days, and a fix or a plan within 30. When it's fixed, the report is published
as an advisory, with your name if you want it there.

## Which versions get fixes

Only the newest: `main`, and the Android APK and LG package built from it. Updating is the same command as installing, and keeps
your favorites.

## What to know

- **The app** has no account, server or tracking. It is plain JavaScript with no npm packages inside. It downloads
  the channel list, radio stations, logos and streams from other people's servers, so anything that lets one of
  those run code in the app is a vulnerability we want to hear about.
- **On your computer**, `npm run tv` keeps signing keys and certificates in `~/.livetv/`, and the LG TV's key in
  `~/.ssh/`. They never belong in logs, output or the repo.
- **LG's own tools** (`@webos-tools/cli`) contain packages with known vulnerabilities that only LG can update. So
  they aren't part of `npm install`: `npm run tv -- doctor lg` asks for them only when you install on an LG TV,
  and keeps them apart in `~/.livetv/lg/tools/`. To remove them, delete that folder.
  The ready-made LG package is made with them on GitHub, in a job that can't change anything in this repo.
- **Developer Mode** lets a computer install apps on the TV. Turn it on only on a network you trust.
- A channel that shows something wrong isn't a vulnerability: report it to
  [iptv-org](https://github.com/iptv-org/iptv/issues).
