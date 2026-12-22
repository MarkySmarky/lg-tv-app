// Install Live TV on an Android device (Android TV, Google TV, Fire TV, car head unit) with adb, with
// no Android SDK on this computer: a build runs in a container; a ready APK (--apk) needs only adb.
// Driven by `npm run tv` (scripts/tv-lib.mjs); the installer contract is in platforms/README.md.
import { copyFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { IMAGE, SCRIPT } from './container.mjs';

const ICON = new URL('../../assets/icon-400.png', import.meta.url).pathname;
const JAVA = new URL('./java', import.meta.url).pathname;
const LATEST = 'https://github.com/MarkySmarky/live-tv/releases/download/latest/LiveTV.apk';
const check = (id, ok, detail, fix = '', who = 'agent') => ({ id, ok, detail, fix, who });
const adbPort = (opts) => Number(opts && opts.port) || 5555;
const human = (msg) => Object.assign(new Error(msg), { who: 'human' });
const ALLOW = "On the TV, choose Allow on the 'Allow debugging?' prompt (tick Always allow), then run this again.";
const PAIR_AGAIN = 'Pairing failed. On the TV, open Wireless debugging → Pair device with pairing code again (codes expire), then run this again with the new IP:port, pairing port and code.';
const OTHER_KEY = 'The TV already has a Live TV signed with a different signing key (a build from another computer, or the ' +
  'other way round: a local build vs the "Latest build" APK). Android only accepts updates with the same key. Install the same ' +
  'kind as before, or ask the person whether to uninstall Live TV on the TV first (that deletes their favorites).';

export async function detect(ip, net) {
  const adb = await net.tcpOpen(ip, 5555);
  let cast = null;
  const r = await net.http(`http://${ip}:8008/setup/eureka_info`);
  if (r.status === 200) { try { cast = JSON.parse(r.body); } catch (e) { cast = null; } }
  if (!adb && !cast) return null;
  return {
    brand: 'android', ip,
    model: (cast && cast.device_info && cast.device_info.model_name) || '', name: (cast && cast.name) || '',
    notes: { adbPort: adb },
  };
}

export async function checks(ctx) {
  const { run, net, tv } = ctx;
  const opts = ctx.opts || {};
  const list = [];
  const add = (c) => { list.push(c); return c.ok; };

  // Installing a ready APK needs only adb (about 10 MB), not the build container (about 2 GB).
  if (opts.apk) {
    if (!add((await run('adb', ['version'])).code === 0
      ? check('adb', true, 'adb found')
      : check('adb', false, 'adb (Android platform-tools) is not installed.',
        'macOS: brew install android-platform-tools   (Linux: sudo apt install adb; Windows: winget install Google.PlatformTools)'))) return list;
    await tvChecks(false);
    return list;
  }

  if (!add((await run('docker', ['--version'])).code === 0
    ? check('container-tool', true, 'docker found')
    : check('container-tool', false, 'No container tool (the Android build tools and adb run in one).',
      'macOS: brew install colima docker && colima start --vm-type vz --vz-rosetta   (or install Docker Desktop and open it)'))) return list;
  if (!add((await run('docker', ['info'])).code === 0
    ? check('container-running', true, 'running')
    : check('container-running', false, 'The container tool is installed but not running.',
      'colima start --vm-type vz --vz-rosetta   (Docker Desktop: open the app)'))) return list;
  const arch = await run('docker', ['run', '--rm', '--platform', 'linux/amd64', 'alpine:3', 'uname', '-m']);
  if (!add(arch.code === 0 && /x86_64/.test(arch.stdout)
    ? check('amd64', true, 'can run Intel (amd64) images')
    : check('amd64', false, 'The container tool cannot run Intel (amd64) images; the Android build tools need that.',
      'colima stop && colima start --vm-type vz --vz-rosetta   (Docker Desktop: Settings → General → Use Rosetta)'))) return list;

  if (!opts.packageOnly) await tvChecks();
  else add(keystoreCheck());
  return list;

  async function tvChecks(withKeystore = true) {
  const info = await detect(tv, net);
  const adbOpen = info && adbPort(opts) === 5555 ? info.notes.adbPort : await net.tcpOpen(tv, adbPort(opts));
  if (!add(info || adbOpen || opts.pairPort
    ? check('tv-reachable', true, info ? `${info.name || 'Android device'}${info.model ? ` (${info.model})` : ''} at ${tv}` : `pairing with ${tv}`)
    : check('tv-reachable', false, `No Android device answers at ${tv}.`,
      'Turn the TV on and make sure it is on the same network as this computer. (npm run tv -- find lists the TVs it can see.)', 'human'))) return list;

  if (opts.pairPort && !opts.passphrase) {
    add(check('developer-options', false, 'A pairing port was given without the pairing code.',
      'On the TV, in Wireless debugging → Pair device with pairing code, read out the code; then the agent runs the install again ' +
      'with --passphrase <code>.', 'human'));
    return list;
  }
  if (!add(adbOpen || opts.pairPort
    ? check('developer-options', true, 'network debugging is on')
    : check('developer-options', false, 'Network debugging is off on the TV.',
      'On the TV: Settings → Device Preferences → About, then press OK on Build 7 times. Back in Device Preferences, open ' +
      'Developer options and turn on Network debugging (or USB debugging). Fire TV: Settings → My Fire TV → Developer options → ' +
      'ADB debugging. Google TV with only Wireless debugging: open Wireless debugging, choose "Pair device with pairing code", ' +
      `and read out the IP address and port, the pairing port and the code; then the agent runs: npm run tv -- install android --tv ${tv} ` +
      '--port <port> --pair-port <pairing port> --passphrase <code>', 'human'))) return list;

  if (withKeystore) add(keystoreCheck());
  }

  function keystoreCheck() {
    return check('keystore', true, existsSync(join(ctx.stateDir, 'release.keystore'))
      ? 'signing key found (updates keep the favorites)'
      : 'a signing key will be created on the first install');
  }
}

export async function install(ctx) {
  const { stateDir, distDir, run, log, tv } = ctx;
  const opts = ctx.opts || {};
  const adbDir = join(stateDir, 'adb');
  for (const d of [stateDir, adbDir]) { mkdirSync(d, { recursive: true, mode: 0o700 }); chmodSync(d, 0o700); }

  if (opts.apk) return installApk(ctx, adbDir);
  const mounts = ['-v', `${stateDir}:/state`, '-v', `${adbDir}:/root/.android`, '-v', `${SCRIPT}:/livetv/container.sh:ro`];
  await sharp(ICON).resize(320, 180, { fit: 'contain', background: '#000000' }).png().toFile(join(distDir, 'banner.png'));
  await sharp(ICON).resize(192, 192).png().toFile(join(distDir, 'icon.png'));
  mounts.unshift('-v', `${distDir}:/app:ro`, '-v', `${JAVA}:/java:ro`);
  const env = ['-e', `VERSION_CODE=${Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000)}`];
  const secret = {};
  if (opts.packageOnly) env.push('-e', 'PACKAGE_ONLY=1');
  else {
    env.push('-e', `TV=${tv}`, '-e', `PORT=${adbPort(opts)}`);
    // The pairing code reaches docker by name only (-e CODE); its value travels in run's env.
    if (opts.pairPort) { env.push('-e', `PAIR_PORT=${opts.pairPort}`, '-e', 'CODE'); secret.CODE = opts.passphrase || ''; }
  }
  log('Running the Android tools in a container (the first run downloads about 2 GB)…');
  const r = await run('docker', ['run', '--rm', '--platform', 'linux/amd64', ...mounts, ...env, IMAGE, 'bash', '/livetv/container.sh'], { env: secret });
  if (r.code === 3 || /UNAUTHORIZED/.test(r.stderr)) throw human(ALLOW);
  if (r.code === 4 || /PAIRING_FAILED/.test(r.stderr)) throw human(PAIR_AGAIN);
  if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(r.stderr + r.stdout)) throw human(OTHER_KEY);
  if (r.code !== 0) throw new Error('Android install failed: ' + (r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | '));
}

// A ready APK (--apk latest|<file>) goes on with this computer's own adb: no container, no build.
async function installApk(ctx, adbDir) {
  const { stateDir, run, log, tv, net } = ctx;
  const opts = ctx.opts || {};
  const apk = join(stateDir, 'LiveTV.apk');
  if (opts.apk === 'latest') { log('Downloading the latest Live TV APK…'); await net.download(LATEST, apk); }
  else if (!existsSync(opts.apk)) throw new Error(`APK not found: ${opts.apk}`);
  else copyFileSync(opts.apk, apk);

  const env = { ADB_VENDOR_KEYS: adbDir }; // keep using the key the TV already allowed for this computer, if any
  const serial = `${tv}:${adbPort(opts)}`;
  if (opts.pairPort) {
    log(`Pairing with ${tv}…`);
    // adb asks for the code on stdin when it is left out of the arguments: it never shows in a process list.
    const p = await run('adb', ['pair', `${tv}:${opts.pairPort}`], { env, input: (opts.passphrase || '') + '\n' });
    if (p.code !== 0 || !/Successfully paired/i.test(p.stdout)) throw human(PAIR_AGAIN);
  }
  log(`Installing on ${serial}…`);
  await run('adb', ['connect', serial], { env });
  let state = '';
  for (let i = 0; i < 5; i++) {
    const r = await run('adb', ['-s', serial, 'get-state'], { env });
    state = (r.stdout + r.stderr).trim();
    if (state === 'device' || /unauthorized/.test(state)) break;
    await new Promise((res) => setTimeout(res, 1000));
  }
  if (/unauthorized/.test(state)) throw human(ALLOW);
  if (state !== 'device') throw new Error(`adb could not connect to ${serial} (${state || 'no answer'}). Is network debugging still on?`);
  const r = await run('adb', ['-s', serial, 'install', '-r', apk], { env });
  if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(r.stderr + r.stdout)) throw human(OTHER_KEY);
  if (r.code !== 0) throw new Error('Android install failed: ' + (r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | '));
  await run('adb', ['-s', serial, 'shell', 'am', 'start', '-n', 'com.family.livetv/.MainActivity'], { env });
}
