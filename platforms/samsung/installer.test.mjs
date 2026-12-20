// Samsung installer, with a fake network and fake commands: no TV, no container needed.
// fixtures/api-v2.json is shaped like what a real 2018 Samsung answered on :8001/api/v2/ (model, ids blanked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detect, checks, install, remote } from './installer.mjs';
import { IMAGE } from './container.mjs';

const TV = '192.0.2.10', ME = '192.0.2.70';
const api = (over = {}) => {
  const j = JSON.parse(readFileSync(new URL('./fixtures/api-v2.json', import.meta.url), 'utf8'));
  Object.assign(j.device, over);
  return { status: 200, body: JSON.stringify(j) };
};

// fake world: which commands succeed, what the TV answers; records every command and log line.
function world({ docker = true, daemon = true, amd64 = true, tv = api({ developerMode: '1', developerIP: ME }), runCode = 0 } = {}) {
  const ran = [], logs = [];
  const run = async (cmd, args = [], opts = {}) => {
    ran.push({ cmd, args, opts });
    if (cmd === 'docker' && args[0] === '--version') return { code: docker ? 0 : 127, stdout: '', stderr: '' };
    if (cmd === 'docker' && args[0] === 'info') return { code: daemon ? 0 : 1, stdout: '', stderr: '' };
    if (cmd === 'docker' && args.includes('uname')) return { code: amd64 ? 0 : 1, stdout: amd64 ? 'x86_64\n' : '', stderr: '' };
    return { code: runCode, stdout: '', stderr: runCode ? 'sdb: device not found' : '' };
  };
  const net = {
    http: async (url) => (url === `http://${TV}:8001/api/v2/` && tv ? tv : { status: 0, body: '' }),
    localAddressFor: async () => ME,
  };
  const stateDir = join(mkdtempSync(join(tmpdir(), 'livetv-samsung-')), 'samsung');
  const distDir = mkdtempSync(join(tmpdir(), 'livetv-dist-'));
  return { ran, logs, ctx: { tv: TV, distDir, stateDir, run, net, log: (s) => logs.push(s), opts: {} } };
}
const failed = (list) => list.find((c) => !c.ok);

test('detect: a Samsung answers with its model, name and Developer Mode state', async () => {
  const info = await detect(TV, { http: async () => api({ developerMode: '1', developerIP: ME }) });
  assert.equal(info.brand, 'samsung');
  assert.equal(info.ip, TV);
  assert.equal(info.model, 'UE00XX0000');
  assert.equal(info.name, '[TV] Samsung');
  assert.deepEqual(info.notes, { developerMode: true, developerIP: ME });
});

test('detect: anything else is not a Samsung', async () => {
  assert.equal(await detect(TV, { http: async () => ({ status: 0, body: '' }) }), null);
  assert.equal(await detect(TV, { http: async () => ({ status: 200, body: '<html>router</html>' }) }), null);
  assert.equal(await detect(TV, { http: async () => ({ status: 200, body: '{"device":{"type":"Speaker"}}' }) }), null);
});

test('checks: all good', async () => {
  const w = world();
  const list = await checks(w.ctx);
  assert.equal(failed(list), undefined, JSON.stringify(list));
  assert.deepEqual(list.map((c) => c.id), ['container-tool', 'container-running', 'amd64', 'tv-reachable', 'developer-mode', 'host-pc-ip', 'certificate']);
});

test('checks: no container tool → the agent installs Colima', async () => {
  const f = failed(await checks(world({ docker: false }).ctx));
  assert.equal(f.id, 'container-tool');
  assert.equal(f.who, 'agent');
  assert.match(f.fix, /brew install colima docker/);
});

test('checks: container tool not running → the agent starts it', async () => {
  const f = failed(await checks(world({ daemon: false }).ctx));
  assert.equal(f.id, 'container-running');
  assert.equal(f.who, 'agent');
  assert.match(f.fix, /colima start/);
});

test('checks: TV off or elsewhere → ask the person', async () => {
  const f = failed(await checks(world({ tv: null }).ctx));
  assert.equal(f.id, 'tv-reachable');
  assert.equal(f.who, 'human');
});

test('checks: Developer Mode off → the person turns it on, with this computer\'s address', async () => {
  const f = failed(await checks(world({ tv: api() }).ctx));
  assert.equal(f.id, 'developer-mode');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /1 2 3 4 5/);
  assert.match(f.fix, new RegExp(ME.replace(/\./g, '\\.')));
  assert.match(f.fix, /npm run tv -- remote samsung/);
});

test('checks: the TV trusts another computer → say both addresses', async () => {
  const f = failed(await checks(world({ tv: api({ developerMode: '1', developerIP: '192.0.2.99' }) }).ctx));
  assert.equal(f.id, 'host-pc-ip');
  assert.equal(f.who, 'human');
  assert.match(f.fix, /192\.0\.2\.99/);
  assert.match(f.fix, /192\.0\.2\.70/);
});

test('install: first time creates the certificate password (private), runs the pinned image, never uninstalls', async () => {
  const w = world();
  await install(w.ctx);
  const pwd = join(w.ctx.stateDir, 'author.pwd');
  assert.ok(existsSync(pwd));
  assert.equal(statSync(pwd).mode & 0o777, 0o600);
  assert.equal(statSync(w.ctx.stateDir).mode & 0o777, 0o700);
  const secret = readFileSync(pwd, 'utf8').trim();
  assert.match(secret, /^[0-9a-f]{32}$/);
  const docker = w.ran.find((r) => r.cmd === 'docker' && r.args[0] === 'run');
  assert.ok(docker.args.includes(IMAGE));
  assert.ok(docker.args.join(' ').includes('--platform linux/amd64'));
  assert.ok(docker.args.includes(`${w.ctx.distDir}:/app:ro`));
  assert.ok(docker.args.includes(`${w.ctx.stateDir}:/state`));
  const everything = JSON.stringify(w.ran) + JSON.stringify(w.logs);
  assert.ok(!everything.includes(secret), 'the password never appears in commands or logs');
  assert.ok(!/uninstall/.test(everything), 'never uninstalls (would wipe favorites)');
  assert.ok(existsSync(join(w.ctx.distDir, 'tizen-icon.png')), 'Samsung icon added to the package');
});

test('install: an existing certificate is reused, its password untouched', async () => {
  const w = world();
  mkdirSync(w.ctx.stateDir, { recursive: true, mode: 0o700 });
  writeFileSync(join(w.ctx.stateDir, 'author.p12'), 'p12');
  writeFileSync(join(w.ctx.stateDir, 'author.pwd'), 'keepme\n', { mode: 0o600 });
  await install(w.ctx);
  assert.equal(readFileSync(join(w.ctx.stateDir, 'author.pwd'), 'utf8'), 'keepme\n');
});

test('install: a certificate without its password is an error, not a new certificate', async () => {
  const w = world();
  mkdirSync(w.ctx.stateDir, { recursive: true });
  writeFileSync(join(w.ctx.stateDir, 'author.p12'), 'p12');
  await assert.rejects(install(w.ctx), /author\.pwd/);
});

test('install: a failing container run is reported', async () => {
  const w = world({ runCode: 1 });
  await assert.rejects(install(w.ctx), /device not found/);
});

// ---------- network remote ----------
function fakeSession(first) {
  const sent = [];
  return {
    sent,
    connect: async (opts) => ({ opts, next: async () => first, send: (o) => sent.push(o), close: () => {} }),
  };
}

test('remote: presses keys and keeps the TV\'s token, privately', async () => {
  const w = world();
  const s = fakeSession({ event: 'ms.channel.connect', data: { token: '12345678' } });
  w.ctx.net.samsungRemote = s.connect;
  w.ctx.opts.gap = 0;
  await remote(w.ctx, ['KEY_1', 'KEY_ENTER']);
  assert.deepEqual(s.sent.map((m) => m.params.DataOfCmd), ['KEY_1', 'KEY_ENTER']);
  assert.equal(s.sent[0].method, 'ms.remote.control');
  const tok = join(w.ctx.stateDir, 'token');
  assert.equal(readFileSync(tok, 'utf8').trim(), '12345678');
  assert.equal(statSync(tok).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify(w.logs).includes('12345678'));
});

test('remote: refuses names that are not remote keys', async () => {
  const w = world();
  w.ctx.net.samsungRemote = fakeSession({ event: 'ms.channel.connect', data: {} }).connect;
  await assert.rejects(remote(w.ctx, ['rm -rf']), /KEY_/);
});

test('remote: the TV refused → ask the person to allow it on the TV', async () => {
  const w = world();
  w.ctx.net.samsungRemote = fakeSession({ event: 'ms.channel.unauthorized' }).connect;
  await assert.rejects(remote(w.ctx, ['KEY_1']), (e) => e.who === 'human' && /Allow/.test(e.message));
});
