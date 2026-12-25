# platforms/: one folder per TV brand

Everything that differs between TV makers lives here. The shared app in `app/` never mentions a
brand. `scripts/build.mjs <brand>` makes `dist/<brand>/` from `app/` plus this folder, and
`npm run tv` installs it. `test/platforms.test.mjs` checks every folder against the contract below,
automatically: a new folder is tested without editing any test.

```
platforms/<brand>/
  AGENTS.md          installing on this brand, for coding agents (CLAUDE.md beside it: `@AGENTS.md`)
  brand.json         what the brand is and how well it's supported
  platform.js        the in-app adapter (ES2017 classic script): sets App.Platform
  files/             copied into the package root: the TV's app manifest
  installer.mjs      find, check and install this brand's TVs (Node ES module)
  *.test.mjs         the brand's own tests (picked up by npm test)
  fixtures/          real answers recorded from a TV, for those tests
```

## brand.json

| Field | Type | Meaning |
|---|---|---|
| `name` | string | Shown in the README table, e.g. `"Samsung"`. |
| `os` | string | e.g. `"Tizen"`. |
| `minVersion` | string | Oldest OS version it should work on. |
| `testedModels` | string[] | Real TVs it was tested on, e.g. `["2018 model (Tizen 4.0)"]`. |
| `status` | string | `supported`, `experimental` or `dev` (below). |
| `engine`, `package` | string | Optional notes: browser engine, package format. |

- **supported**: tested on a real TV, `testedModels` not empty, has `installer.mjs` and `files/`,
  listed in the README's Supported TVs table and in AGENTS.md (a test checks).
- **experimental**: has `installer.mjs` and `files/`; may not be tested on a real TV yet.
- **dev**: not a TV (`browser`, used by `npm run serve`, Playwright and CI). No installer.

## The adapter: `App.Platform` (platform.js)

Runs on the TV, so: ES2017, a classic script (no modules), no network, no inline code.

| Member | Type | Meaning |
|---|---|---|
| `id` | string | The folder name. |
| `keys` | `{ keyCode: action }` | The brand's remote codes. Actions: `back`, `chup`, `chdown`, `fav` (all four required), `red`, `green`, `blue`. Arrows (37–40) and OK (13) are shared; don't map them. |
| `registerKeys(win)` | function | Ask the TV for buttons it only sends on request (Samsung). Must not throw on any `win`. |
| `exit(win)` | function | Leave the app. |
| `onResume(win, fn)` | function | Call `fn` when the TV brings the running app back to the front (LG `webOSRelaunch`). May do nothing. |

## The installer (installer.mjs)

Runs on the computer. Every side effect goes through `ctx.run` and `ctx.net`, so tests pass fakes and
nothing touches a real TV.

| Export | Signature | Meaning |
|---|---|---|
| `detect` | `(ip, net) → Promise<{ brand, ip, model, name, notes } \| null>` | Is there a TV of this brand at `ip`? |
| `checks` | `(ctx) → Promise<Check[]>` | Prerequisites in order; stop after the first failure that blocks the rest. |
| `install` | `(ctx) → Promise<void>` | Package, sign if needed, install **over** the existing app (never uninstall: that wipes favorites), launch. |
| `remote` | `(ctx, keys) → Promise<void>` | Optional: press remote buttons over the network. |

- `ctx = { tv, distDir, stateDir, run, net, log, opts }`. `stateDir` is `~/.livetv/<brand>/` for
  certificates, keys and tokens (files mode 600). `opts` holds flags such as `passphrase`.
- `run(cmd, args, { env, input })` → `{ code, stdout, stderr }`. `net`: `http(url)`, `ssdp()`,
  `tcpOpen(ip, port)`, `localAddressFor(ip)`, and optionally `download(url, file)` (follows redirects,
  throws unless 200).
- A **Check** is `{ id, ok, detail, fix, who }`. `who` is `"agent"` when the agent can run `fix`
  itself, `"human"` when the person at the TV must do it (write `fix` so it can be read out).
- Secrets (passwords, passphrases, tokens) never go in `log`, in a returned value, or in the repo.
- Throw an `Error` with `e.who = 'human'` when the person must act (the CLI exits 2).

## Growing the contract

Both contracts are closed: the contract test fails on any member or export not listed here. If your
TV needs more (a playback workaround, a different video API), first send a small pull request that
adds an **optional** hook: documented in this file, given a do-nothing default in the shared code,
with its own test. Then your brand's pull request uses it.
