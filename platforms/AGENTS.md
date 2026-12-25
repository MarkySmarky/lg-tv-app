# TV brands

TV-brand code lives **only** here, one folder per brand; `app/` never mentions a brand (tested). The contract every folder must
pass is in [README.md](README.md). Installing on a TV: read that brand's own AGENTS.md.

## Adding a TV brand

Only TVs that can install an app from a computer (LG, Samsung, Android TV / Fire TV through a wrapper
app, …). Out of scope: Roku (not a web platform) and TVs whose apps load from a web address
(Hisense VIDAA, Philips/Titan OS).

1. Copy the closest folder: `cp -R platforms/samsung platforms/<brand>` (or `lg`).
2. `brand.json`: name, os, minVersion; `status: "experimental"` until tested on a real TV.
3. `platform.js`: set `id` to the folder name; map the remote's Back, CH+/CH- and colour keys (red stops the radio);
   `registerKeys`, `exit`, `onResume` for that TV.
4. `files/`: the TV's app manifest. Never reuse another brand's app id format blindly.
5. `installer.mjs`: `detect`, `checks`, `install` (and `remote` if the TV has a network remote).
   Record a real answer from the TV into `fixtures/` and test against it with fake `run`/`net`.
6. `npm test` until the `platforms/<brand>` group is green. The contract is in
   [platforms/README.md](README.md); if you need a new hook, that's its own small PR first.
7. Test on a real TV with `npm run tv -- install <brand> --tv <ip>`, TV and radio both; then set `status: "supported"`,
   add the model to `testedModels` and a row to the README's Supported TVs table, and list it in the root AGENTS.md.
8. Write the brand's own `AGENTS.md` (what the person must do, what must be kept) and a `CLAUDE.md` with `@AGENTS.md`.
9. Open a pull request with the TV model and OS version you tested on.
