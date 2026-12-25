// LG installer, with a fake network and fake commands: no TV needed.
// fixtures/: shaped like what a real 2020 LG answered to an SSDP search, and its device description (model, ids blanked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detect, checks, install } from './installer.mjs';

const TV = '192.0.2.20';
const fixture = (f) => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
const device = (over = {}) => ({ name: 'tv', deviceinfo: { ip: TV, port: '9922', user: 'prisoner' }, details: { privatekey: 'tv_webos', passphrase: 'ABC123' }, ...over });

function world({ tools = true, version = '3.2.6', devices = [device()], ports = { 3000: true, 9922: true }, key = true, connects = true, ssdp = true } = {}) {
  const ran = [], logs = [];
  const home = mkdtempSync(join(tmpdir(), 'livetv-lg-home-'));
  mkdirSync(join(home, '.ssh'));
  if (key) writeFileSync(join(home, '.ssh', 'tv_webos'), 'KEY');
  const run = async (cmd, args = []) => {
    ran.push({ cmd, args });
    const tool = cmd.split('/').pop();
    if (!tools) return { code: 127, stdout: '', stderr: 'not found' };
    if (tool === 'ares-setup-device' && args[0] === '--version') return { code: 0, stdout: `Version: ${version}\n`, stderr: '' };
    if (tool === 'ares-setup-device' && args[0] === '-F') return { code: 0, stdout: JSON.stringify(devices), stderr: '' };
    if (tool === 'ares-device') return { code: connects ? 0 : 1, stdout: '', stderr: connects ? '' : 'connect ECONNREFUSED' };
    if (tool === 'ares-package') { writeFileSync(join(args[args.indexOf('-o') + 1], 'com.family.livetv_1.0.0_all.ipk'), 'ipk'); }
    return { code: 0, stdout: '', stderr: '' };
  };
  const net = {
    ssdp: async () => (ssdp ? [{ ip: TV, headers: fixture('ssdp.txt') }] : []),
    http: async (url) => {
      if (url === `http://${TV}:1280/`) return { status: 200, body: fixture('description.xml') };
      if (url === `http://${TV}:9991/webos_rsa`) return { status: 200, body: '-----BEGIN RSA PRIVATE KEY-----\nX\n-----END RSA PRIVATE KEY-----\n' };
      return { status: 0, body: '' };
    },
    tcpOpen: async (ip, port) => ip === TV && !!ports[port],
  };
  const distDir = join(mkdtempSync(join(tmpdir(), 'livetv-lg-dist-')), 'lg');
  mkdirSync(distDir);
  writeFileSync(join(distDir, 'appinfo.json'), JSON.stringify({ id: 'com.family.livetv' }));
  return { ran, logs, home, ctx: { tv: TV, distDir, stateDir: join(home, '.livetv', 'lg'), run, net, log: (s) => logs.push(s), opts: {}, home } };
}
const failed = (list) => list.find((c) => !c.ok);
const tool = (r) => r.cmd.split('/').pop();

test('detect: an LG answers SSDP as webOS; its description gives model and name', async () => {
  const w = world();
  const info = await detect(TV, w.ctx.net);
  assert.equal(info.brand, 'lg');
  assert.equal(info.model, '00XX0000XXX');
  assert.equal(info.name, '[LG] webOS TV');
});

test('detect: without SSDP, the open webOS ports still say LG; nothing at all → null', async () => {
  assert.equal((await detect(TV, world({ ssdp: false }).ctx.net)).brand, 'lg');
  assert.equal(await detect(TV, world({ ssdp: false, ports: {} }).ctx.net), null);
});

test('checks: all good', async () => {
  const list = await checks(world().ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  assert.deepEqual(list.map((c) => c.id), ['webos-tools', 'tv-reachable', 'developer-mode', 'device', 'key', 'connection']);
});

test('checks: webOS tools missing → the agent installs them outside the repo, at one exact version', async () => {
  const w = world({ tools: false });
  const f = failed(await checks(w.ctx));
  assert.equal(f.id, 'webos-tools');
  assert.equal(f.who, 'agent');
  assert.equal(f.fix, `npm install --prefix "${join(w.ctx.stateDir, 'tools')}" --save-exact @webos-tools/cli@3.2.6`);
});

test('checks: another version of the webOS tools → the agent installs the one this repo asks for', async () => {
  const f = failed(await checks(world({ version: '3.2.5' }).ctx));
  assert.equal(f.id, 'webos-tools');
  assert.match(f.detail, /3\.2\.5/);
  assert.match(f.fix, /@webos-tools\/cli@3\.2\.6$/);
});

test('every webOS tool runs from the state folder, never from this repo', async () => {
  const w = world();
  w.ctx.opts.passphrase = 'Q7X2PL';
  await checks(w.ctx);
  await install(w.ctx);
  assert.ok(w.ran.length > 5);
  for (const r of w.ran) assert.ok(r.cmd.startsWith(join(w.ctx.stateDir, 'tools', 'node_modules', '.bin') + '/'), r.cmd);
});

test('checks: Developer Mode off (port 9922 closed) → the person turns it on', async () => {
  const f = failed(await checks(world({ ports: { 3000: true } }).ctx));
  assert.equal(f.id, 'developer-mode');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /Developer Mode/);
  assert.match(f.fix, /Key Server/);
});

test('checks: TV not registered with the webOS tools → the exact command for the agent', async () => {
  const f = failed(await checks(world({ devices: [] }).ctx));
  assert.equal(f.id, 'device');
  assert.equal(f.who, 'agent');
  assert.ok(f.fix.startsWith('npx --prefix '), f.fix);
  assert.match(f.fix, /ares-setup-device -a tv -i "host=192\.0\.2\.20"/);
});

test('checks: registered with an old address → the agent updates it', async () => {
  const f = failed(await checks(world({ devices: [device({ deviceinfo: { ip: '192.0.2.99', port: '9922', user: 'prisoner' } })] }).ctx));
  assert.equal(f.id, 'device');
  assert.match(f.fix, /ares-setup-device -m tv -i "host=192\.0\.2\.20"/);
});

test('checks: no key → ask the person for the passphrase shown on the TV', async () => {
  const f = failed(await checks(world({ key: false }).ctx));
  assert.equal(f.id, 'key');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /passphrase/i);
  assert.match(f.fix, /--passphrase/);
});

test('checks: with --passphrase, the key is fetched from the TV and saved privately; the passphrase is never logged', async () => {
  const w = world({ key: false });
  w.ctx.opts.passphrase = 'Q7X2PL';
  const list = await checks(w.ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  const keyFile = join(w.home, '.ssh', 'tv_webos');
  assert.ok(existsSync(keyFile));
  assert.equal(statSync(keyFile).mode & 0o777, 0o600);
  assert.ok(w.ran.some((r) => tool(r) === 'ares-setup-device' && r.args.includes('passphrase=Q7X2PL')));
  assert.ok(!JSON.stringify(w.logs).includes('Q7X2PL'));
  assert.ok(!JSON.stringify(list).includes('Q7X2PL'));
});

test('checks: a new --passphrase replaces an old key (Developer Mode was turned off and on again)', async () => {
  const w = world({ key: true });
  w.ctx.opts.passphrase = 'N3WPAS';
  const list = await checks(w.ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  assert.match(readFileSync(join(w.home, '.ssh', 'tv_webos'), 'utf8'), /PRIVATE KEY/);
  assert.ok(w.ran.some((r) => tool(r) === 'ares-setup-device' && r.args.includes('passphrase=N3WPAS')));
});

test('checks: tools cannot connect → the Developer Mode session probably ran out', async () => {
  const f = failed(await checks(world({ connects: false }).ctx));
  assert.equal(f.id, 'connection');
  assert.equal(f.who, 'human');
});

test('install: package, install over the existing app, launch; never removes it', async () => {
  const w = world();
  await install(w.ctx);
  assert.deepEqual(w.ran.map(tool), ['ares-package', 'ares-install', 'ares-launch']);
  const inst = w.ran.find((r) => tool(r) === 'ares-install');
  assert.deepEqual(inst.args.slice(0, 2), ['-d', 'tv']);
  assert.match(inst.args[2], /com\.family\.livetv_1\.0\.0_all\.ipk$/);
  assert.ok(!inst.args.includes('--remove') && !inst.args.includes('-r'));
  assert.deepEqual(w.ran[2].args, ['-d', 'tv', 'com.family.livetv']);
});

test('install: no --tv → the registered "tv" device', async () => {
  const w = world();
  w.ctx.tv = '';
  const list = await checks(w.ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
});
