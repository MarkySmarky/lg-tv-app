# Design system

The rules for anything drawn on screen. `npm test` reads the lists and tables on this page and fails when the
app uses something that isn't here, or when something here is no longer used. A new value is allowed only by
adding it to this page, in the same pull request, where a reviewer sees it.

The lists are what the app uses today. Some values are close to each other; pick an existing one.

What was decided for good, and the test that guards each decision, is in [AGENTS.md](../AGENTS.md#decisions-that-stay).

## Colours

Every colour is a variable in `app/themes.css`. Each theme sets the same variables, and changes nothing but colours (Signal's own Home is a screen, `app/js/screens/stage.js`, not theme CSS): no picture,
filter or animation. `app/styles.css`, pages, scripts
and `platforms/` use the variables and never write a colour themselves.

| Group | Variables | For |
|---|---|---|
| Text | `--text`, `--t1`, `--t2`, `--t3`, `--t4`, `--t5`, `--t6` | From strong to faint. All are readable on the page, a pane and a card. |
| Small print | `--t7`, `--t8`, `--t9` | Row numbers, the letter strip, menu icons. Too faint for a sentence. |
| Text over Home's light | `--soft`, `--dim`, `--clock` | Names, captions and headings on Home; the clock. |
| Page | `--base`, `--night`, `--corner` | The flat page colour, the gradient on it, and the colour that covers the preview's corners. |
| Surfaces | `--pane`, `--card`, `--lift`, `--button`, `--track`, `--strip` | A tile or button, a solid card, a plate without a logo, a player button, the empty part of a progress bar, the hint bar and closed menu. |
| Lines and shadows | `--ink`, `--shadow`, `--edge` | `rgba(var(--ink), 0.1)` for thin lines and light fills, `rgba(var(--shadow), 0.5)` for shadows. `--edge` is the thin edge of a panel. |
| Focus | `--focus`, `--on-focus`, `--on-focus-2`, `--on-focus-accent` | The ring or fill of the focused item, and the text on that fill: main, second line, value. |
| Accent | `--accent`, `--on-accent`, `--brand`, `--edit`, `--blue` | Progress, favorites and badges, the text on them, the app's name, a Home row being moved. |
| Menu | `--menu-bg`, `--menu-focus`, `--menu-line` | The open side menu, its focused line and its edge. |
| Over a picture | `--over`, `--over-video`, `--veil`, `--on-veil`, `--track-over`, `--live`, `--live-text` | Badges, the buffering note, the favorite star, and a live programme's bar. |
| Player | `--pit`, `--pit-off`, `--pit-edge` | The backdrop while a channel starts, or is off the air. |
| Logos | `--plate`, `--plate-lit`, `--plate-row`, `--plate-bar`, `--plate-focus`, `--plate-line`, `--logo-line` | What is behind a logo. The same in every theme, because logos are drawn for a light background. |
| Fixed meaning | `--failed`, `--on-failed`, `--yellow` | An off-air badge and the remote's yellow button. The same in every theme. `--blue` and `--live` are too. |
| Light | `--light`, `--deep`, `--sun` | The light behind Home and the loading screen: its colour, its darker colour, and where it comes from (`--sun` is a position, so it is in `app/styles.css`). |
| Frame | `--ring-from`, `--ring-to` | The icon's line round the picture on The Screen, Signal's Home. The same in every theme. |
| App icon | `--icon-top`, `--icon-bottom`, `--icon-glow`, `--icon-glow-2`, `--icon-from`, `--icon-to`, `--icon-screen` | The app's icon on the loading screen, in the menu and on Signal's Home: its tile, the glow in the corner, its line, and the screen inside. The radio's bars wear the line's two colours. The icon in the TV's own list is a picture and stays as it is. |
| Loading | `--shine` | The glass shine that crosses the icon. |

Text must have a contrast of 4.5 on what it sits on, small print 3. `npm test` works this out for the usual pairs in
every theme. Daylight is light and Black has no gradients, so look at both.

**Colour exceptions:**

| File | Where | Value | Why |
|---|---|---|---|
| `app/styles.css` | `.home .row.editing h2::after` | `black` | A mask: only the shape of the picture counts, its colour is never seen. |
| `app/styles.css` | `.app-icon::after` | `black` | A mask too: the shape of the icon's line, never its colour. |
| `platforms/lg/files/appinfo.json` | `bgColor` | `#0c0d0f` | The TV shows it while the app opens, before any stylesheet. It is Sunset's page colour. |

### Scripts don't set colours

A script adds or removes a class; the stylesheet does the rest. Scripts may set sizes and positions, but no colour,
font, corner, filter or transition, and there are no colours in `style` attributes. Two variables may be set from a script:

**Set at run time:** `--glow` `--tint`

### A channel's own colour

Both hold the colour of a channel's logo, as three numbers (red, green, blue). They are agreed for the next Home and not used yet.

- `--glow` is the light behind Home, `--tint` a slight touch on a channel's card. Never text, lines, focus or accent.
  (`npm test` allows them only in a `background`, and not on a focused item.)
- Text on them must be readable whatever the logo's colour: add states to `e2e/design.spec.mjs` with a pale and a vivid one.
- The light stays off in Black, and when Background light is off.
- The light changes only after the focus has rested on a channel, never while a button is held.
- It fades by opacity only, and doesn't fade at all with Animations off.

## Type

**Font sizes:** `16px` `18px` `19px` `20px` `21px` `22px` `23px` `24px` `25px` `26px` `27px` `28px` `30px` `32px` `34px`
`36px` `38px` `40px` `44px` `48px` `52px` `54px` `60px` `96px` `104px` `0.4em`

**Font weights:** `300` `500` `600` `700` `800`

Set `font-size` and `font-weight`, not the `font` shorthand. People read this from the couch: the sizes under 20px are for
badges, key names and captions. `0.4em` is AM/PM beside the clock.

## Corners

**Border radii:** `2px` `3px` `4px` `6px` `8px` `10px` `12px` `14px` `16px` `17px` `18px` `20px` `22px` `24px` `28px` `30px`
`38px` `40px` `50%`

Each corner counts on its own, so `0 0 24px 24px` is fine. `50%` is for circles.

## Motion

Only `transform` and `opacity` may change in a transition, in `@keyframes` or in a script's `animate()`. A TV is slow at
everything else. What follows the focus uses `var(--move)`. Settings can turn motion off, so nothing may depend on an
animation finishing. That setting stops everything in the stylesheet; a script that calls `animate()` must check it first.

**Motion exceptions:**

| File | Where | Value | Why |
|---|---|---|---|
| `app/styles.css` | `.menu` | `width` | The side menu opens over the page: one element, one short move, and nothing beside it is laid out again. |

Blur is never allowed, and neither is `backdrop-filter`. A blurred shadow is slow too: keep it off anything new that moves
(not tested). Other filters only here:

**Filter exceptions:**

| File | Where | Value | Why |
|---|---|---|---|
| `app/styles.css` | `.player .plate .logo` | `drop-shadow(0 0 1.5px var(--logo-line))` | Keeps a white logo visible on its light plate. The player's screens hold still. |
| `app/styles.css` | `.player .plate.big.grey` | `grayscale(1)` | The logo of a channel that is off the air, on a screen that holds still. |

## Focus

Most remotes have no pointer, so the focused item must be obvious from across the room. Use one of these:

- **Ring**, for pictures and circles: `box-shadow: 0 0 0 6px var(--focus)`, with a small `scale()`.
- **Fill**, for rows, buttons and settings: `background: var(--focus)`, with `--on-focus` for the text and `--on-focus-2`
  for the second line. Every text inside needs its focused colour, or it disappears in some theme.

Don't show focus by text colour alone, and don't use the focus colours for anything that isn't focused (a toast is the one exception).

## Adding something new

1. Use variables for every colour. If none fits, add one to every theme in `app/themes.css` and to the table above.
2. Take the font size, weight and corners from the lists.
3. Give it a focused state: a ring or a fill.
4. Animate only `transform` and `opacity`, and check it with Animations off.
5. Look at it in all seven themes, Black and Daylight above all.
6. Run `npm test` (the rules on this page) and `npm run e2e` (`e2e/design.spec.mjs` opens every screen in every theme).
   If you added a screen or a style it doesn't show yet, add a state there.
7. If a rule really has to give, add a line to the exceptions table with the reason, in the same pull request.
