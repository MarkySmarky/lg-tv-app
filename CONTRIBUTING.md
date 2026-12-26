# Contributing to Live TV

Thanks for helping! The most wanted contributions are **support for more TVs**, fixes for specific
TV models, and translations.

- **Changed it for your own TV?** [Make it yours, and give back](docs/adapting.md) shows how to send one change without the rest.
- **Adding a TV brand:** follow the step-by-step guide in [platforms/AGENTS.md](platforms/AGENTS.md#adding-a-tv-brand).
  It is written for coding agents but works the same for people. The contract each brand folder must
  pass is in [platforms/README.md](platforms/README.md), and the big picture is in
  [docs/architecture.md](docs/architecture.md).
- **Changing how something looks:** the colours, sizes and motion to use are in [docs/design-system.md](docs/design-system.md). `npm test` checks them.
- **Changed what a screen or button does?** Redraw the README's pictures: `npm run screenshots`.
- **Before a pull request:** `npm run lint && npm test && npm run e2e && npm run perf`. GitHub runs the same checks on every pull
  request, plus a build of every brand.
- **Tested on a real TV:** say which model and OS version in the pull request. Automatic tests
  imitate TVs, but only a real TV proves it.
- **Broken or missing channel?** The channel list comes from iptv-org: report it at
  <https://github.com/iptv-org/iptv/issues>. Every install picks up their fix the next day. Radio stations come
  from [Radio Browser](https://www.radio-browser.info), where anyone can add or correct one.

- **People notice the change?** Add a line to [CHANGELOG.md](CHANGELOG.md), under *Unreleased*.
- **Be kind:** the [code of conduct](CODE_OF_CONDUCT.md) covers what your agent posts too.
- **Found a vulnerability?** Report it in private, not as an issue: [SECURITY.md](SECURITY.md).

## For maintainers: make the checks required

On GitHub: **Settings → Rules → Rulesets → New branch ruleset**, target `main`, enable
**Require status checks to pass**, and add the `test`, `e2e` and `performance` checks (from the `ci` workflow). Pull requests
then can't be merged until they are green.

## For maintainers: release a version

1. In a pull request: raise the version in `app/js/config.js`, `platforms/lg/files/appinfo.json` and
   `platforms/samsung/files/config.xml` (`npm test` checks that they match), and in [CHANGELOG.md](CHANGELOG.md) move what is
   under *Unreleased* to a new `## <version>`.
2. Merge it, then on GitHub: **Actions → release → Run workflow** (or `gh workflow run release`).

The Android APK and the LG package in the *Latest build* release are separate: they are rebuilt on every merge.
