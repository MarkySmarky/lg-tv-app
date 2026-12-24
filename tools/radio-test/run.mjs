#!/usr/bin/env node
// Put the radio test on a TV. It is its own app, next to Live TV: Live TV and its favorites are not touched.
//   node tools/radio-test/run.mjs find
//   node tools/radio-test/run.mjs doctor  <lg|samsung> --tv <ip>
//   node tools/radio-test/run.mjs install <lg|samsung> --tv <ip>
//   node tools/radio-test/run.mjs serve                 look at it in a computer's browser
// The checks, signing and installing are Live TV's own (scripts/tv-lib.mjs, platforms/<brand>/installer.mjs).
import { copyFileSync, cpSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadInstaller, realDeps, runVerb } from '../../scripts/tv-lib.mjs';
import { APP_ID as LIVE_TV_ID } from '../../platforms/samsung/container.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = resolve(HERE, '../..');
const TVS = ['lg', 'samsung'];
export const SAMSUNG_ID = 'RadioTest1.RadioTest';

export function buildRadio(brand, out = join(REPO, 'dist', 'radio-test', brand)) {
  rmSync(out, { recursive: true, force: true });
  cpSync(join(HERE, 'page'), out, { recursive: true });
  copyFileSync(join(REPO, 'platforms', brand, 'platform.js'), join(out, 'platform.js'));
  if (TVS.includes(brand)) cpSync(join(HERE, brand), out, { recursive: true });
  return out;
}

export async function loadRadioInstaller(brand) {
  if (!TVS.includes(brand)) throw new Error('The radio test runs on lg or samsung');
  const inst = await loadInstaller(brand);
  if (brand === 'lg') return inst;                        // reads the app id from the built appinfo.json
  // Samsung's installer names Live TV as the app to open afterwards: name the radio test instead.
  const install = (ctx) => inst.install({ ...ctx, run: (cmd, args, o) =>
    ctx.run(cmd, args.map((a) => (a === `APP_ID=${LIVE_TV_ID}` ? `APP_ID=${SAMSUNG_ID}` : a)), o) });
  return { ...inst, install };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === 'serve') {
    spawn(process.execPath, [join(REPO, 'scripts/serve.mjs'), '8090', buildRadio('browser')], { stdio: 'inherit' });
  } else {
    const deps = realDeps();
    process.exitCode = await runVerb(args, {
      ...deps,
      brands: () => TVS,
      loadInstaller: loadRadioInstaller,
      refreshCatalog: async () => {},                     // no channel list in the test
      build: (b) => buildRadio(b),
      stdout: { write: (s) => process.stdout.write(s.replace('Refreshing the channel list…\n', '').replace('Done: Live TV is', 'Done: Radio test is')) },
    });
  }
}
