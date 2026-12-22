// scripts/tv.mjs — the command agents use: find, doctor, install, remote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runVerb, parseArgs } from '../scripts/tv-lib.mjs';

// Fake installer + deps; nothing touches the network or runs a command.
function setup({ checks = [], detect = null } = {}) {
  const out = [], calls = [];
  const installer = {
    detect: async (ip) => (detect && ip === detect.ip ? detect : null),
    checks: async () => checks,
    install: async (ctx) => { calls.push(['install', ctx.tv]); },
  };
  const deps = {
    stdout: { write: (s) => out.push(s) },
    log: () => {},
    run: async () => ({ code: 0, stdout: '', stderr: '' }),
    net: { ssdp: async () => [{ ip: '10.0.0.5' }] },
    stateRoot: '/tmp/livetv-state-test',
    brands: () => ['browser', 'fake'],
    loadInstaller: async (b) => {
      if (b === 'browser') throw new Error('browser is a dev target, not a TV');
      if (b !== 'fake') throw new Error(`Unknown brand "${b}". Known: fake`);
      return installer;
    },
    refreshCatalog: async () => calls.push(['catalog']),
    build: (b) => { calls.push(['build', b]); return '/dist/' + b; },
  };
  const json = () => { assert.equal(out.length, 1, 'exactly one write to stdout'); return JSON.parse(out[0]); };
  return { deps, out, calls, json };
}

const ok = (id) => ({ id, ok: true, detail: '', fix: '', who: 'agent' });

test('--json prints exactly one JSON object', async () => {
  const s = setup({ checks: [ok('a')] });
  assert.equal(await runVerb(['doctor', 'fake', '--tv', '10.0.0.5', '--json'], s.deps), 0);
  assert.equal(s.json().ok, true);
});

test('a dev brand is refused', async () => {
  const s = setup();
  assert.equal(await runVerb(['doctor', 'browser', '--tv', '1.2.3.4', '--json'], s.deps), 1);
  assert.match(s.json().error, /dev target/);
});

test('an unknown brand is refused with the known list', async () => {
  const s = setup();
  assert.equal(await runVerb(['doctor', 'nope', '--tv', '1.2.3.4', '--json'], s.deps), 1);
  assert.match(s.json().error, /Unknown brand "nope". Known: fake/);
});

test('a failing human check: exit 2, the check in the output, nothing installed', async () => {
  const human = { id: 'devmode', ok: false, detail: 'Developer Mode is off', fix: 'Turn it on', who: 'human' };
  const s = setup({ checks: [ok('a'), human] });
  assert.equal(await runVerb(['install', 'fake', '--tv', '10.0.0.5', '--json'], s.deps), 2);
  const r = s.json();
  assert.equal(r.ok, false);
  assert.deepEqual(r.checks[1], human);
  assert.deepEqual(s.calls, []);
});

test('a failing agent check: exit 1', async () => {
  const s = setup({ checks: [{ id: 'docker', ok: false, detail: 'no docker', fix: 'brew install colima docker', who: 'agent' }] });
  assert.equal(await runVerb(['doctor', 'fake', '--tv', '10.0.0.5', '--json'], s.deps), 1);
});

test('install with all checks passing: catalog, build, install, exit 0', async () => {
  const s = setup({ checks: [ok('a')] });
  assert.equal(await runVerb(['install', 'fake', '--tv', '10.0.0.5', '--json'], s.deps), 0);
  assert.deepEqual(s.calls, [['catalog'], ['build', 'fake'], ['install', '10.0.0.5']]);
  assert.equal(s.json().ok, true);
});

test('install --apk skips the catalog refresh and the build', async () => {
  const s = setup({ checks: [ok('a')] });
  assert.equal(await runVerb(['install', 'fake', '--tv', '10.0.0.5', '--apk', 'latest', '--json'], s.deps), 0);
  assert.deepEqual(s.calls.map((c) => c[0]), ['install']);
});

test('install --skip-catalog does not refresh the channel list', async () => {
  const s = setup({ checks: [ok('a')] });
  await runVerb(['install', 'fake', '--tv', '10.0.0.5', '--skip-catalog', '--json'], s.deps);
  assert.deepEqual(s.calls.map((c) => c[0]), ['build', 'install']);
});

test('find lists what each brand detects on the network', async () => {
  const s = setup({ detect: { brand: 'fake', ip: '10.0.0.5', model: 'X1', name: 'Living room' } });
  assert.equal(await runVerb(['find', '--json'], s.deps), 0);
  assert.deepEqual(s.json().tvs, [{ brand: 'fake', ip: '10.0.0.5', model: 'X1', name: 'Living room' }]);
});

test('an unknown verb prints usage and exits 1', async () => {
  const s = setup();
  assert.equal(await runVerb(['dance', '--json'], s.deps), 1);
  assert.match(s.json().error, /usage/i);
});

test('an error that needs the person (e.g. Allow on the TV) exits 2', async () => {
  const s = setup();
  const inst = await s.deps.loadInstaller('fake');
  inst.remote = async () => { const e = new Error('Choose Allow on the TV'); e.who = 'human'; throw e; };
  assert.equal(await runVerb(['remote', 'fake', '--tv', '10.0.0.5', 'KEY_1', '--json'], s.deps), 2);
  assert.equal(s.json().who, 'human');
});

test('parseArgs reads the Android flags, and they default to empty', () => {
  const a = parseArgs(['install', 'android', '--tv', '192.0.2.10', '--port', '41234', '--pair-port', '37000', '--passphrase', '123456', '--apk', 'latest']);
  assert.equal(a.brand, 'android');
  assert.equal(a.opts.apk, 'latest');
  assert.equal(a.opts.port, '41234');
  assert.equal(a.opts.pairPort, '37000');
  assert.equal(a.opts.passphrase, '123456');
  const b = parseArgs(['install', 'android', '--tv', '192.0.2.10']).opts;
  assert.deepEqual([b.apk, b.port, b.pairPort], ['', '', '']);
});

test('parseArgs reads --package-only', () => {
  assert.equal(parseArgs(['install', 'android', '--package-only']).opts.packageOnly, true);
  assert.equal(parseArgs(['install', 'android']).opts.packageOnly, false);
});

test('install --package-only needs no --tv', async () => {
  const s = setup({ checks: [ok('x')] });
  assert.equal(await runVerb(['install', 'fake', '--package-only', '--skip-catalog', '--json'], s.deps), 0);
  assert.deepEqual(s.calls.map((c) => c[0]), ['build', 'install']);
});

test('install --package-only with --apk is rejected', async () => {
  const s = setup({ checks: [ok('x')] });
  assert.equal(await runVerb(['install', 'fake', '--package-only', '--apk', 'x.apk', '--json'], s.deps), 1);
  assert.match(s.json().error, /--package-only builds the APK; --apk installs one: use one of them/);
});
