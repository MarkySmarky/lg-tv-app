# Changelog

What changed for the people who watch, and for those who build the app. Versions are `major.minor.patch`: **major** when
updating needs something from you, **minor** for something new, **patch** for fixes. How to update:
[docs/adapting.md](docs/adapting.md#keep-your-changes-and-still-get-updates).

## Unreleased

**On the TV**
- Search finds a channel by its other names too, such as its name in Hebrew or Arabic.
- Search finds shows on now or in the next hours, on the Israeli channels that have a TV guide.
- Home and Radio: the title and the button hints start on the same line as the cards, as the clock ends where they end.
- Flags fill their circles and cards again, on Home, Radio, Countries and in search. They stood too far to the right.
- Radio: bars dance on the dial's scale whenever a station is heard, and the player on Home has bigger ones too.
- Android: the big play sign behind the screens, and in the preview before a channel plays, is gone.
- LG: a ready-made package, `LiveTV.ipk`, to install with an app instead of commands: [how](docs/install.md#with-an-app-no-commands).
- LG TVs from 2018 and 2019 (webOS 4) can try the app. Experimental: it isn't tested on a real one yet.

## 1.0.0

The first numbered version.

**On the TV**
- About 10,000 live channels by country and category, with search, favorites, previews and other sources when one fails.
- Radio: a country's stations on a dial, and a station that plays on while you browse.
- Seven themes, a Home you arrange yourself, and settings for how the app starts, looks and plays.
- LG (webOS 5+) and Samsung (Tizen 4.0+). Android TV, Google TV, Fire TV and Android car head units are experimental.

**For people who build it**
- `npm run tv` finds the TV, says what is missing and who fixes it, and installs or updates the app.
- **LG, if you installed before this version:** LG's own tools are no longer part of `npm install`. The next install stops
  once and shows the command that fetches them. The TV's registration and key stay.
- Node.js 22 or newer.
- The README starts with the one sentence to give your agent. Installing by hand has [its own page](docs/install.md).
- Guides for coding agents in each folder, and [how to make the app yours](docs/adapting.md).
