// Install Live TV on an LG (webOS) TV, with the webOS tools from `npm install` (no global install).
// Driven by `npm run tv` (scripts/tv-lib.mjs); the installer contract is in platforms/README.md.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const REPO = new URL('../../', import.meta.url).pathname;
const bin = (tool) => join(REPO, 'node_modules', '.bin', tool);
const check = (id, ok, detail, fix = '', who = 'agent') => ({ id, ok, detail, fix, who });
const tag = (xml, name) => ((xml.match(new RegExp(`<${name}>([^<]*)</${name}>`)) || [])[1] || '');

export async function detect(ip, net) {
  const answers = (await net.ssdp()).filter((h) => h.ip === ip && /webos/i.test(h.headers));
  for (const a of answers) {
    const loc = (a.headers.match(/^location:\s*(\S+)/im) || [])[1];
    if (!loc) continue;
    const d = await net.http(loc);
    if (d.status === 200 && /webos-second-screen/.test(d.body)) {
      return { brand: 'lg', ip, model: tag(d.body, 'modelNumber'), name: tag(d.body, 'friendlyName'), notes: {} };
    }
  }
  if (answers.length || (await net.tcpOpen(ip, 3000) && await net.tcpOpen(ip, 9922))) {
    return { brand: 'lg', ip, model: '', name: 'LG webOS TV', notes: {} };
  }
  return null;
}

const DEVICE = () => process.env.DEVICE || 'tv';

async function registered(run, name) {
  const r = await run(bin('ares-setup-device'), ['-F']);
  try { return JSON.parse(r.stdout).find((d) => d.name === name) || null; } catch (e) { return null; }
}

export async function checks(ctx) {
  const { run, net } = ctx;
  const home = ctx.home || homedir();
  const dev = DEVICE();
  const list = [];
  const add = (c) => { list.push(c); return c.ok; };

  if (!add((await run(bin('ares-setup-device'), ['--version'])).code === 0
    ? check('webos-tools', true, 'webOS tools installed')
    : check('webos-tools', false, 'The webOS tools are not installed in this project.', 'npm install'))) return list;

  let entry = await registered(run, dev);
  const ip = ctx.tv || (entry && entry.deviceinfo.ip) || '';
  if (!ip) {
    add(check('tv-reachable', false, 'No TV address given and no TV registered yet.', 'Find the TV with `npm run tv -- find`, then pass --tv <ip>.'));
    return list;
  }
  if (!add(await net.tcpOpen(ip, 3000)
    ? check('tv-reachable', true, `an LG TV answers at ${ip}`)
    : check('tv-reachable', false, `No LG TV answers at ${ip}.`,
      'Turn the TV on and make sure it is on the same network as this computer. (npm run tv -- find lists the TVs it can see.)', 'human'))) return list;

  if (!add(await net.tcpOpen(ip, 9922)
    ? check('developer-mode', true, 'on')
    : check('developer-mode', false, 'Developer Mode is off on the TV.',
      'You need a free LG developer account (https://webostv.developer.lge.com). On the TV: open the LG Content Store, ' +
      'install the "Developer Mode" app, open it and sign in, turn on Dev Mode Status (the TV restarts), ' +
      'then open the app again and turn on Key Server.', 'human'))) return list;

  if (!entry || entry.deviceinfo.ip !== ip) {
    const how = entry ? `-m ${dev} -i "host=${ip}"` : `-a ${dev} -i "host=${ip}" -i "port=9922" -i "username=prisoner" -i "default=true"`;
    add(check('device', false, entry ? `The webOS tools know this TV at ${entry.deviceinfo.ip}, not ${ip}.` : 'The TV is not registered with the webOS tools yet.',
      `npx ares-setup-device ${how}`));
    return list;
  }
  add(check('device', true, `registered as "${dev}"`));

  const keyName = (entry.details && entry.details.privatekey) || `${dev}_webos`;
  const keyFile = join(home, '.ssh', keyName);
  // A passphrase given means a fresh key: Developer Mode makes a new one each time it is turned on.
  if (ctx.opts && ctx.opts.passphrase) {
    const k = await net.http(`http://${ip}:9991/webos_rsa`);
    if (k.status === 200 && /PRIVATE KEY/.test(k.body)) {
      mkdirSync(dirname(keyFile), { recursive: true, mode: 0o700 });
      writeFileSync(keyFile, k.body, { mode: 0o600 });
      chmodSync(keyFile, 0o600);
      await run(bin('ares-setup-device'), ['-m', dev, '-i', `privatekey=${keyName}`, '-i', `passphrase=${ctx.opts.passphrase}`]);
    }
  }
  if (!add(existsSync(keyFile)
    ? check('key', true, 'this computer has the TV\'s Developer Mode key')
    : check('key', false, 'This computer does not have the TV\'s Developer Mode key yet.',
      'On the TV: open the Developer Mode app and make sure Key Server is on. Tell the agent the passphrase it shows ' +
      `(6 letters/digits); the agent then runs: npm run tv -- install lg --tv ${ip} --passphrase <passphrase>`, 'human'))) return list;

  const c = await run(bin('ares-device'), ['-i', '-d', dev]);
  add(c.code === 0
    ? check('connection', true, 'connected')
    : check('connection', false, 'The webOS tools cannot connect to the TV.',
      'On the TV: open the Developer Mode app and check that Dev Mode Status is on and the session has time left ' +
      '(press Extend if it is low). If it was off, the passphrase changes: read the new one and run install with --passphrase.', 'human'));
  return list;
}

export async function install(ctx) {
  const { run, distDir, log } = ctx;
  const dev = DEVICE();
  const appId = JSON.parse(readFileSync(join(distDir, 'appinfo.json'), 'utf8')).id;
  const out = join(dirname(distDir), 'lg-package');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const step = async (tool, args) => {
    const r = await run(bin(tool), args);
    if (r.code !== 0) throw new Error(`${tool} failed: ` + (r.stderr || r.stdout).trim().split('\n').slice(-2).join(' | '));
  };
  log('Packaging…');
  await step('ares-package', [distDir, '-o', out, '--no-minify']);
  const ipk = readdirSync(out).find((f) => f.endsWith('.ipk'));
  log('Installing (over the existing app; favorites stay)…');
  await step('ares-install', ['-d', dev, join(out, ipk)]);
  await step('ares-launch', ['-d', dev, appId]);
}
