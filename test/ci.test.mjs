// Source checks on the workflow that publishes the Android APK (it can only really run on GitHub).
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
  assert.match(t, /set ANDROID_KEYSTORE_B64\/ANDROID_KEYSTORE_PWD \(see AGENTS\.md\)/);
});

test('android-apk workflow packages with PACKAGE_ONLY and uploads to the latest release', () => {
  const t = wf();
  assert.match(t, /PACKAGE_ONLY=1/);
  assert.match(t, /VERSION_CODE="\$\(\( \$\(date \+%s\) \/ 60 - 29453760 \)\)/);
  assert.match(t, /gh release upload latest LiveTV\.apk --clobber/);
  assert.match(t, /gh release create latest --prerelease/);
  assert.match(t, /permissions:\s*\n\s+contents: write/);
});
