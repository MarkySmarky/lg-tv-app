// Android installer, with a fake network and fake commands: no TV, no container needed.
// fixtures/eureka_info.json is shaped like Google TV's :8008/setup/eureka_info answer (ids, MACs, name blanked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { detect, checks, install } from './installer.mjs';
import { IMAGE } from './container.mjs';

const TV = '192.0.2.10', CODE = '482913';
const EUREKA = readFileSync(new URL('./fixtures/eureka_info.json', import.meta.url), 'utf8');
const LATEST = 'https://github.com/MarkySmarky/live-tv/releases/download/latest/LiveTV.apk';

function world({ docker = true, daemon = true, amd64 = true, adb = true, eureka = false, runCode = 0, stderr = '', opts = {},
  hostAdb = true, adbState = 'device', pairOk = true, installErr = '' } = {}) {
  const ran = [], logs = [], downloads = [];
  const run = async (cmd, args = [], o = {}) => {
    ran.push({ cmd, args, opts: o });
    if (cmd === 'adb') {
      if (!hostAdb) return { code: 127, stdout: '', stderr: '' };
      if (args[0] === 'pair') return pairOk ? { code: 0, stdout: 'Successfully paired', stderr: '' } : { code: 1, stdout: 'Failed: Wrong password or connection was dropped.', stderr: '' };
      if (args[2] === 'get-state') return adbState === 'device' ? { code: 0, stdout: 'device\n', stderr: '' } : { code: 1, stdout: '', stderr: `error: device ${adbState}` };
      if (args[2] === 'install' && installErr) return { code: 1, stdout: '', stderr: installErr };
      return { code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'docker' && args[0] === '--version') return { code: docker ? 0 : 127, stdout: '', stderr: '' };
    if (cmd === 'docker' && args[0] === 'info') return { code: daemon ? 0 : 1, stdout: '', stderr: '' };
    if (cmd === 'docker' && args.includes('uname')) return { code: amd64 ? 0 : 1, stdout: amd64 ? 'x86_64\n' : '', stderr: '' };
    return { code: runCode, stdout: '', stderr };
  };
  const net = {
    http: async (url) => (eureka && url === `http://${TV}:8008/setup/eureka_info` ? { status: 200, body: EUREKA } : { status: 0, body: '' }),
    tcpOpen: async (ip, port) => adb && ip === TV && port === (Number(opts.port) || 5555),
    download: async (url, file) => { downloads.push(url); writeFileSync(file, 'APK'); },
  };
  const stateDir = join(mkdtempSync(join(tmpdir(), 'livetv-android-')), 'android');
  const distDir = mkdtempSync(join(tmpdir(), 'livetv-dist-'));
  return { ran, logs, downloads, ctx: { tv: TV, distDir, stateDir, run, net, log: (s) => logs.push(s), opts } };
}
const failed = (list) => list.find((c) => !c.ok);
const dockerRun = (w) => w.ran.find((r) => r.args[0] === 'run' && r.args.includes(IMAGE));

test('detect: adb port open → an Android device', async () => {
  const w = world();
  assert.deepEqual(await detect(TV, w.ctx.net), { brand: 'android', ip: TV, model: '', name: '', notes: { adbPort: true } });
});

test('detect: Google TV cast info fills name and model', async () => {
  const w = world({ adb: false, eureka: true });
  const info = await detect(TV, w.ctx.net);
  assert.equal(info.brand, 'android');
  assert.equal(info.name, 'Living Room TV');
  assert.equal(info.model, 'Chromecast');
  assert.deepEqual(info.notes, { adbPort: false });
});

test('detect: neither → null', async () => {
  assert.equal(await detect(TV, world({ adb: false }).ctx.net), null);
});

test('checks: all good, in order', async () => {
  const list = await checks(world().ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  assert.deepEqual(list.map((c) => c.id), ['container-tool', 'container-running', 'amd64', 'tv-reachable', 'developer-options', 'keystore']);
  assert.match(list.at(-1).detail, /will be created on the first install/);
});

test('checks: container problems stop early, the agent fixes them', async () => {
  let f = failed(await checks(world({ docker: false }).ctx));
  assert.equal(f.id, 'container-tool'); assert.match(f.fix, /brew install colima docker/); assert.equal(f.who, 'agent');
  f = failed(await checks(world({ daemon: false }).ctx));
  assert.equal(f.id, 'container-running'); assert.match(f.fix, /colima start/);
  f = failed(await checks(world({ amd64: false }).ctx));
  assert.equal(f.id, 'amd64'); assert.match(f.fix, /rosetta/i);
});

test('checks: nothing answers → the person turns the TV on', async () => {
  const f = failed(await checks(world({ adb: false }).ctx));
  assert.equal(f.id, 'tv-reachable');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /Turn the TV on/);
});

test('checks: Google TV without adb port → the person turns on debugging (or pairs)', async () => {
  const f = failed(await checks(world({ adb: false, eureka: true }).ctx));
  assert.equal(f.id, 'developer-options');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /Build 7 times/);
  assert.match(f.fix, /My Fire TV/);
  assert.match(f.fix, /Pair device with pairing code/);
  assert.match(f.fix, /--pair-port/);
});

test('checks: pairing flags make developer-options pass', async () => {
  const w = world({ adb: false, eureka: true, opts: { port: '41234', pairPort: '37000', passphrase: CODE } });
  assert.equal(failed(await checks(w.ctx)), undefined);
});

test('checks: an existing keystore is reported as found', async () => {
  const w = world();
  (await import('node:fs')).mkdirSync(w.ctx.stateDir, { recursive: true });
  writeFileSync(join(w.ctx.stateDir, 'release.keystore'), 'k');
  assert.match((await checks(w.ctx)).at(-1).detail, /found/);
});

test('install: docker run with the four mounts, TV, PORT, VERSION_CODE; banner and icon made', async () => {
  const w = world();
  await install(w.ctx);
  const r = dockerRun(w);
  const a = r.args.join(' ');
  assert.match(a, /^run --rm --platform linux\/amd64 /);
  for (const m of [`${w.ctx.distDir}:/app:ro`, ':/java:ro', `${w.ctx.stateDir}:/state`, `${join(w.ctx.stateDir, 'adb')}:/root/.android`, ':/livetv/container.sh:ro']) assert.ok(a.includes(m), m);
  assert.ok(r.args.includes(`TV=${TV}`) && r.args.includes('PORT=5555'));
  assert.ok(r.args.some((x) => /^VERSION_CODE=\d+$/.test(x)));
  assert.ok(!r.args.includes('CODE') && !a.includes('PAIR_PORT'));
  const b = await sharp(join(w.ctx.distDir, 'banner.png')).metadata();
  assert.deepEqual([b.width, b.height], [320, 180]);
  assert.ok(existsSync(join(w.ctx.distDir, 'icon.png')));
  assert.equal(statSync(w.ctx.stateDir).mode & 0o777, 0o700);
  assert.equal(statSync(join(w.ctx.stateDir, 'adb')).mode & 0o777, 0o700);
});

test('install: pairing passes the code only through env', async () => {
  const w = world({ opts: { port: '41234', pairPort: '37000', passphrase: CODE } });
  await install(w.ctx);
  const r = dockerRun(w);
  assert.ok(r.args.includes('PAIR_PORT=37000') && r.args.includes('PORT=41234'));
  assert.equal(r.args[r.args.indexOf('CODE') - 1], '-e');
  assert.equal(r.opts.env.CODE, CODE);
  assert.ok(!JSON.stringify(w.ran.map((x) => x.args)).includes(CODE));
  assert.ok(!w.logs.join('\n').includes(CODE));
});

test('install: unauthorized → ask the person to Allow', async () => {
  const w = world({ runCode: 3, stderr: '==> Installing\nUNAUTHORIZED\n' });
  await assert.rejects(install(w.ctx), (e) => e.who === 'human' && /choose Allow on the 'Allow debugging\?' prompt/.test(e.message));
});

test('install: other failures → plain Error with the last stderr lines', async () => {
  const w = world({ runCode: 1, stderr: 'a\nb\nc\nd\n' });
  await assert.rejects(install(w.ctx), (e) => !e.who && /b \| c \| d/.test(e.message));
});

test('install: packageOnly → PACKAGE_ONLY, no TV', async () => {
  const w = world({ opts: { packageOnly: true } });
  await install(w.ctx);
  const r = dockerRun(w);
  assert.ok(r.args.includes('PACKAGE_ONLY=1'));
  assert.ok(!r.args.some((x) => x.startsWith('TV=')));
});

const adbCalls = (w) => w.ran.filter((r) => r.cmd === 'adb').map((r) => r.args.join(' '));

test('install --apk <file>: plain adb on this computer, no docker, no build', async () => {
  const f = join(mkdtempSync(join(tmpdir(), 'apk-')), 'x.apk');
  writeFileSync(f, 'MYAPK');
  const w = world({ opts: { apk: f } });
  await install(w.ctx);
  const apk = join(w.ctx.stateDir, 'LiveTV.apk');
  assert.equal(readFileSync(apk, 'utf8'), 'MYAPK');
  assert.equal(w.ran.some((r) => r.cmd === 'docker'), false);
  assert.deepEqual(adbCalls(w), [`connect ${TV}:5555`, `-s ${TV}:5555 get-state`, `-s ${TV}:5555 install -r ${apk}`,
    `-s ${TV}:5555 shell am start -n com.family.livetv/.MainActivity`]);
  assert.ok(!existsSync(join(w.ctx.distDir, 'banner.png')));
});

test('install --apk latest: downloads the CI build, then plain adb', async () => {
  const w = world({ opts: { apk: 'latest' } });
  await install(w.ctx);
  assert.deepEqual(w.downloads, [LATEST]);
  assert.ok(adbCalls(w).some((c) => c.includes('install -r')));
});

test('install --apk missing file: error names the path', async () => {
  const w = world({ opts: { apk: '/nope/missing.apk' } });
  await assert.rejects(install(w.ctx), /\/nope\/missing\.apk/);
});

test('install --apk with pairing: the code goes to adb on stdin, never in args or logs', async () => {
  const w = world({ opts: { apk: 'latest', port: '41234', pairPort: '37000', passphrase: CODE } });
  await install(w.ctx);
  const pair = w.ran.find((r) => r.cmd === 'adb' && r.args[0] === 'pair');
  assert.deepEqual(pair.args, ['pair', `${TV}:37000`]);
  assert.equal(pair.opts.input, CODE + '\n');
  assert.ok(!JSON.stringify(w.ran.map((r) => r.args)).includes(CODE));
  assert.ok(!w.logs.join('\n').includes(CODE));
  assert.ok(adbCalls(w).includes(`connect ${TV}:41234`));
});

test('install --apk: pairing refused → ask the person for a new code', async () => {
  const w = world({ pairOk: false, opts: { apk: 'latest', pairPort: '37000', passphrase: CODE } });
  await assert.rejects(install(w.ctx), (e) => e.who === 'human' && /^Pairing failed\./.test(e.message));
});

test('install --apk: unauthorized → ask the person to Allow', async () => {
  const w = world({ adbState: 'unauthorized', opts: { apk: 'latest' } });
  await assert.rejects(install(w.ctx), (e) => e.who === 'human' && /Allow/.test(e.message));
});

test('install --apk: an app signed with another key → explain, never uninstall', async () => {
  const w = world({ installErr: 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]', opts: { apk: 'latest' } });
  await assert.rejects(install(w.ctx), (e) => e.who === 'human' && /different signing key/.test(e.message));
  assert.equal(adbCalls(w).some((c) => c.includes('uninstall')), false);
});

test('checks --apk: plain adb instead of docker', async () => {
  const list = await checks(world({ opts: { apk: 'latest' } }).ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  assert.deepEqual(list.map((c) => c.id), ['adb', 'tv-reachable', 'developer-options']);
});

test('checks --apk without adb: the agent installs platform-tools (no docker needed)', async () => {
  const list = await checks(world({ hostAdb: false, docker: false, opts: { apk: 'latest' } }).ctx);
  const f = failed(list);
  assert.equal(f.id, 'adb');
  assert.equal(f.who, 'agent');
  assert.match(f.fix, /brew install android-platform-tools/);
});

test('install: pairing failed → ask the person for a new code', async () => {
  const w = world({ runCode: 4, stderr: 'Pairing failed: check the pairing code and port on the TV\nPAIRING_FAILED\n', opts: { pairPort: '37000', passphrase: CODE } });
  await assert.rejects(install(w.ctx), (e) => e.who === 'human' && /^Pairing failed\. On the TV, open Wireless debugging/.test(e.message));
});

test('checks: --pair-port without the code → ask for it, before any install', async () => {
  const w = world({ adb: false, eureka: true, opts: { pairPort: '37000' } });
  const f = failed(await checks(w.ctx));
  assert.equal(f.id, 'developer-options');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /--passphrase/);
});

test('detect keeps the contract signature (ip, net)', () => {
  assert.equal(detect.length, 2);
});

test('checks: packageOnly stops after the container checks and the keystore, never probes the TV', async () => {
  const w = world({ adb: false, opts: { packageOnly: true } });
  w.ctx.tv = '';
  const list = await checks(w.ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  assert.deepEqual(list.map((c) => c.id), ['container-tool', 'container-running', 'amd64', 'keystore']);
});
