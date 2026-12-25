# Make it yours, and give back

For people (and their coding agents) who build Live TV for their own TV. The app isn't in any app store: your copy of this
repo is where your TV's app comes from.

## Before changing code

Much is already in the app's **Settings**: theme, your country, what the app opens on, Home's rows, the clock, preview sound.
Ask for a code change only for what isn't there.

| To change | Where |
|---|---|
| Your country, how often the list refreshes, playback timings | `app/js/config.js` |
| A theme's colours | `app/themes.css` (`npm test` checks that text stays readable) |
| Which channels are kept or dropped | `app/js/catalog-build.js`; radio: `app/js/radio-build.js` |
| A screen | `app/js/screens/` |
| What a remote button does | `platforms/<brand>/platform.js` |

Rules and checks for each: [AGENTS.md](../AGENTS.md). See it without a TV: `npm run serve`.

## Keep your changes and still get updates

1. Fork the repo on GitHub and clone your fork. Then add this one:
   `git remote add upstream https://github.com/MarkySmarky/live-tv.git`
2. Keep your own changes on a branch, `mine`: `git switch -c mine`. Leave `main` as it is here.
3. To update: `git fetch upstream`, and read what is new: `git diff HEAD...upstream/main -- CHANGELOG.md`. Then
   `git merge upstream/main`, `npm install`, `npm test`, and the same
   `npm run tv -- install …` as the first time. Favorites stay.

- **Keep the app ids.** With another id the TV installs a second app, with empty favorites.
- **Keep `~/.livetv/`.** It holds the keys that let you update the app on Samsung and Android.
- **Android:** `--apk latest` installs this repo's build, without your changes. Leave it out to build your own.
- Never commit addresses, tokens, passphrases or your channel list: a fork is public.

## Send a change back

Did it fix something, or would other people want it? Please send it, small and on its own:

1. Start from this repo, not from `mine`: `git fetch upstream && git switch -c fix-something upstream/main`
2. Bring over only that change: `git cherry-pick <commit>`. Leave out what is only your taste, like your country.
3. Run the checks for what you changed (the table in [AGENTS.md](../AGENTS.md#before-you-say-its-done)).
4. `git push -u origin fix-something` and open a pull request. Say which TV and OS version you tried it on, or that you
   didn't try it on one.

**Agents:** ask your person before you open a pull request or an issue: it is public, under their name. Check it for their
personal details first.

Not sure it fits? Open an issue first. What was decided for good is in
[AGENTS.md](../AGENTS.md#decisions-that-stay).
