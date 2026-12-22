// The `tv` command, for people and their coding agents:
//   npm run tv -- find                         TVs on this network
//   npm run tv -- doctor  <brand> --tv <ip>    is everything ready? (each check says who fixes it)
//   npm run tv -- install <brand> --tv <ip>    install or update Live TV on that TV
//   npm run tv -- remote  <brand> --tv <ip> <key…>   press remote buttons over the network
// Add --json for exactly one JSON object on stdout (progress goes to stderr).
// Exit codes: 0 done · 2 waiting on the person at the TV (a "human" check failed) · 1 anything else.
// Each brand's work is in platforms/<brand>/installer.mjs; the contract is in platforms/README.md.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import dgram from 'node:dgram';
import net from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brands as listBrands, readBrand, build as buildBrand } from './build.mjs';

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));
const USAGE = 'usage: tv find | doctor <brand> --tv <ip> | install <brand> --tv <ip> [--skip-catalog] [--package-only] [--passphrase <code>] [--apk latest|<file>] [--port <n>] [--pair-port <n>] | remote <brand> --tv <ip> <key…>   [--json]';

export function parseArgs(argv) {
  const opts = { json: false, skipCatalog: false, tv: '', passphrase: '', apk: '', packageOnly: false, port: '', pairPort: '' };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--skip-catalog') opts.skipCatalog = true;
    else if (a === '--tv') opts.tv = argv[++i] || '';
    else if (a === '--passphrase') opts.passphrase = argv[++i] || '';
    else if (a === '--package-only') opts.packageOnly = true;
    else if (a === '--apk') opts.apk = argv[++i] || '';
    else if (a === '--port') opts.port = argv[++i] || '';
    else if (a === '--pair-port') opts.pairPort = argv[++i] || '';
    else rest.push(a);
  }
  return { verb: rest[0] || '', brand: rest[1] || '', args: rest.slice(2), opts };
}

// Exit code for a list of checks: the first failure decides who acts next.
function codeFor(checks) {
  const failed = checks.find((c) => !c.ok);
  if (!failed) return 0;
  return failed.who === 'human' ? 2 : 1;
}

function printChecks(log, checks) {
  for (const c of checks) {
    log(`${c.ok ? '✓' : '✗'} ${c.id}${c.detail ? ': ' + c.detail : ''}`);
    if (!c.ok && c.fix) log(`  → ${c.who === 'human' ? 'Ask the person at the TV: ' : 'Fix: '}${c.fix}`);
  }
}

export async function runVerb(argv, deps) {
  const { verb, brand, args, opts } = parseArgs(argv);
  const say = (s) => (opts.json ? deps.log(s) : deps.stdout.write(s + '\n'));
  const finish = (code, result) => {
    if (opts.json) deps.stdout.write(JSON.stringify(result) + '\n');
    else if (result.error) deps.stdout.write('Error: ' + result.error + '\n');
    return code;
  };
  try {
    if (verb === 'find') {
      const tvs = [];
      const hosts = opts.tv ? [{ ip: opts.tv }] : await deps.net.ssdp(3000);
      const ips = [...new Set(hosts.map((h) => h.ip))];
      for (const b of deps.brands()) {
        let inst;
        try { inst = await deps.loadInstaller(b); } catch (e) { continue; } // dev targets
        const found = await Promise.all(ips.map((ip) => inst.detect(ip, deps.net).catch(() => null)));
        for (const info of found.filter(Boolean)) {
          tvs.push(info);
          say(`${info.brand}  ${info.ip}  ${info.model || ''}  ${info.name || ''}`);
        }
      }
      if (!tvs.length) say('No TVs found. Is the TV on, and on the same network as this computer?');
      return finish(0, { ok: true, tvs });
    }
    if (!['doctor', 'install', 'remote'].includes(verb) || !brand) throw new Error(USAGE);
    if (opts.packageOnly && opts.apk) throw new Error('--package-only builds the APK; --apk installs one: use one of them');
    const inst = await deps.loadInstaller(brand);
    if (!opts.tv && brand !== 'lg' && !opts.packageOnly) throw new Error(`--tv <ip> is required (find it with: npm run tv -- find)`);
    const ctx = {
      tv: opts.tv, distDir: join(REPO, 'dist', brand), stateDir: join(deps.stateRoot, brand),
      run: deps.run, net: deps.net, log: deps.log, opts,
    };
    if (verb === 'remote') {
      if (!inst.remote) throw new Error(`${brand} has no network remote`);
      await inst.remote(ctx, args);
      return finish(0, { ok: true, brand, tv: opts.tv, pressed: args });
    }
    const checks = await inst.checks(ctx);
    if (!opts.json) printChecks(say, checks);
    const code = codeFor(checks);
    if (verb === 'doctor' || code !== 0) return finish(code, { ok: code === 0, brand, tv: opts.tv, checks });
    if (!opts.apk) { // --apk: a ready-made package, nothing to build
      if (!opts.skipCatalog) { say('Refreshing the channel list…'); await deps.refreshCatalog(); }
      say('Building…');
      ctx.distDir = deps.build(brand);
    }
    say('Installing…');
    await inst.install(ctx);
    say('Done: Live TV is on the TV.');
    return finish(0, { ok: true, brand, tv: opts.tv, installed: true });
  } catch (e) {
    // who: 'human' — the person at the TV has to act (e.g. Allow on a TV prompt): exit 2, like a check.
    if (e.who === 'human') return finish(2, { ok: false, error: e.message, who: 'human' });
    return finish(1, { ok: false, error: e.message });
  }
}

// ---------- the real world ----------

export async function loadInstaller(brand) {
  const known = listBrands();
  if (!known.includes(brand)) throw new Error(`Unknown brand "${brand}". Known: ${known.join(', ')}`);
  if (readBrand(brand).status === 'dev') throw new Error(`${brand} is a dev target, not a TV`);
  return import(pathToFileURL(join(REPO, 'platforms', brand, 'installer.mjs')).href);
}

// run(cmd, args, { env, input, cwd }) → { code, stdout, stderr }. Secrets go in env or input, never args.
export function run(cmd, args = [], { env, input, cwd } = {}) {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd: cwd || REPO, env: { ...process.env, ...env } });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', (e) => done({ code: 127, stdout, stderr: stderr + e.message }));
    p.on('close', (code) => done({ code, stdout, stderr }));
    if (input !== undefined) p.stdin.end(input); else p.stdin.end();
  });
}

function sweep(timeout) {
  return new Promise((done) => {
    const sock = dgram.createSocket('udp4'), found = [];
    const msg = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n');
    sock.on('message', (m, r) => found.push({ ip: r.address, headers: m.toString() }));
    sock.on('error', () => {});
    sock.bind(() => { sock.send(msg, 1900, '239.255.255.250'); });
    setTimeout(() => { sock.close(); done(found); }, timeout);
  });
}

const realNet = {
  // GET a URL; never throws: { status: 0 } when unreachable.
  async http(url, { timeout = 3000 } = {}) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
      return { status: r.status, body: await r.text() };
    } catch (e) {
      return { status: 0, body: '', error: e.message };
    }
  },
  // Save a URL to a file (fetch follows redirects, e.g. GitHub release downloads); throws unless 200.
  async download(url, file) {
    const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (r.status !== 200) throw new Error(`Download failed (${r.status}): ${url}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  },
  tcpOpen(ip, port, timeout = 1500) {
    return new Promise((done) => {
      const s = net.connect({ host: ip, port, timeout });
      const end = (v) => { s.destroy(); done(v); };
      s.on('connect', () => end(true)).on('timeout', () => end(false)).on('error', () => end(false));
    });
  },
  // SSDP M-SEARCH: every device that answers, with its headers. One sweep per run, shared by
  // `find` and every brand's detect().
  ssdp(timeout = 3000) {
    if (!realNet._ssdp) realNet._ssdp = sweep(timeout);
    return realNet._ssdp;
  },

  // This computer's address on the network that reaches `ip` (what a TV sees as "the computer").
  localAddressFor(ip) {
    return new Promise((done) => {
      const sock = dgram.createSocket('udp4');
      sock.on('error', () => { sock.close(); done(''); });
      sock.connect(9, ip, () => { const a = sock.address().address; sock.close(); done(a); });
    });
  },
};

export function realDeps() {
  return {
    stdout: process.stdout,
    log: (s) => process.stderr.write(s + '\n'),
    run, net: realNet,
    stateRoot: process.env.LIVETV_STATE || join(homedir(), '.livetv'),
    brands: listBrands,
    loadInstaller,
    refreshCatalog: async () => {
      const r = await run(process.execPath, ['scripts/build-catalog.mjs', 'app/data/catalog.json']);
      if (r.code !== 0) throw new Error('Could not refresh the channel list: ' + r.stderr.trim().split('\n').pop());
      await run(process.execPath, ['scripts/fetch-logos.mjs']); // best effort: missing logos show names
    },
    build: (b) => buildBrand(b),
  };
}
