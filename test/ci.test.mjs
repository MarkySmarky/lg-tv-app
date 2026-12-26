// Source checks on the workflows (they can only really run on GitHub): the merge gate and the Android APK.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const FILE = new URL('../.github/workflows/android-apk.yml', import.meta.url);
const wf = () => readFileSync(FILE, 'utf8');

test('android-apk workflow exists and triggers on push to main + manual', () => {
  assert.ok(existsSync(FILE));
  assert.match(wf(), /^on:\s*\n\s+push:\s*\n\s+branches: \[main\]\s*\n\s+workflow_dispatch:/m);
});

test('android-apk workflow never builds or publishes a channel list', () => {
  assert.doesNotMatch(wf(), /npm run catalog|catalog\.json/);
  assert.match(wf(), /dist\/android\/data/); // asserted absent
});

test('android-apk workflow uses only the two keystore secrets and never echoes them', () => {
  const t = wf();
  const names = [...t.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(names)].sort(), ['ANDROID_KEYSTORE_B64', 'ANDROID_KEYSTORE_PWD']);
  assert.doesNotMatch(t, /echo[^\n]*\$\{?(KEYSTORE_B64|KEYSTORE_PWD|ANDROID_KEYSTORE)/);
  assert.match(t, /set ANDROID_KEYSTORE_B64\/ANDROID_KEYSTORE_PWD \(see platforms\/android\/AGENTS\.md\)/);
});

test('android-apk workflow packages with PACKAGE_ONLY and uploads to the latest release', () => {
  const t = wf();
  assert.match(t, /PACKAGE_ONLY=1/);
  assert.match(t, /VERSION_CODE="\$\(\( \$\(date \+%s\) \/ 60 - 29453760 \)\)/);
  assert.match(t, /gh release upload latest LiveTV\.apk --clobber/);
  assert.match(t, /gh release create latest --prerelease/);
  assert.match(t, /permissions:\s*\n\s+contents: write/);
});

// The LG package: the same release, no secrets, and LG's tools (with their known vulnerabilities) never see the GitHub token.
const lg = () => readFileSync(new URL('../.github/workflows/lg-ipk.yml', import.meta.url), 'utf8');

test('lg-ipk workflow builds on push to main + manual, without a channel list', () => {
  assert.match(lg(), /^on:\s*\n\s+push:\s*\n\s+branches: \[main\]\s*\n\s+workflow_dispatch:/m);
  assert.doesNotMatch(lg(), /npm run catalog|catalog\.json/);
  assert.match(lg(), /if \[ -e dist\/lg\/data \]/);
});

test('lg-ipk workflow packages with the same webOS tools version as the installer', () => {
  const version = readFileSync(new URL('../platforms/lg/installer.mjs', import.meta.url), 'utf8').match(/TOOLS = '([\d.]+)'/)[1];
  assert.ok(lg().includes(`@webos-tools/cli@${version}`), version);
});

test('lg-ipk workflow gives the GitHub token only to a job that runs none of LG\'s tools', () => {
  const [, build, publish] = lg().split(/^  (?=(?:build|publish):$)/m);
  assert.match(build, /ares-package/);
  assert.doesNotMatch(build, /github\.token|secrets\.|contents: write/);
  assert.match(publish, /contents: write/);
  assert.doesNotMatch(publish, /ares-|npm /);
  assert.match(publish, /gh release upload latest LiveTV\.ipk --clobber/);
  assert.doesNotMatch(lg(), /secrets\./);
});

test('the merge gate runs every scenario and the performance checks on each pull request', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(ci, /^on:\s*\n\s+pull_request:\s*\n\s+push:/m);          // no path or branch filter
  const jobs = ci.split(/^  (?=[a-z0-9]+:$)/m);
  for (const [name, cmd] of [['test', 'npm test'], ['e2e', 'npm run e2e'], ['performance', 'npm run perf']]) {  // main requires these names
    const job = jobs.find((j) => j.startsWith(name + ':'));
    assert.ok(job, `no ${name} job`);
    assert.match(job, new RegExp(`run: ${cmd}$`, 'm'));
    assert.doesNotMatch(job, /^    (if|needs):/m);                         // a skipped job counts as passed
  }
  assert.doesNotMatch(ci, /continue-on-error|\|\| true/);
});

test('the linter runs in the test job, which main requires', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(ci.split(/^  e2e:$/m)[0], /run: npm run lint$/m);
});

test('a leftover test.only fails CI instead of skipping the other scenarios', async () => {
  const before = process.env.CI;
  process.env.CI = 'true';
  try {
    const { default: config } = await import('../playwright.config.mjs?in-ci');
    assert.equal(config.forbidOnly, true);
  } finally {
    if (before === undefined) delete process.env.CI; else process.env.CI = before;
  }
});
