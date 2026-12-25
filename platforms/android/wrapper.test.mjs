// Source check: node can't run Java, so pin the strings the wrapper must contain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const java = readFileSync(new URL('./java/com/family/livetv/MainActivity.java', import.meta.url), 'utf8');
const platform = readFileSync(new URL('./platform.js', import.meta.url), 'utf8');

test('wrapper configures the WebView and bridge', () => {
  for (const s of ['file:///android_asset/index.html', 'setMediaPlaybackRequiresUserGesture(false)',
    'setDomStorageEnabled(true)', 'setAllowFileAccessFromFileURLs(true)', 'setAllowUniversalAccessFromFileURLs(true)',
    'MIXED_CONTENT_ALWAYS_ALLOW', 'addJavascriptInterface(',
    // the app is drawn at 1920x1080; without these the WebView ignores its viewport and shows a corner
    'setUseWideViewPort(true)', 'setLoadWithOverviewMode(true)', '"LiveTV"', 'package com.family.livetv;']) {
    assert.ok(java.includes(s), `missing ${s}`);
  }
});

test('an empty <video> shows nothing: without a poster from the wrapper, the WebView draws a big play sign', () => {
  assert.match(java, /public Bitmap getDefaultVideoPoster\(\) \{\s*return Bitmap\.createBitmap\(1, 1, Bitmap\.Config\.ARGB_8888\);/);
});

test('wrapper forwards every Android key code platform.js maps', () => {
  const codes = [...platform.matchAll(/\b(1\d{3})\s*:/g)].map(m => Number(m[1]) - 1000);
  assert.ok(codes.length >= 10);
  const set = java.match(/FORWARD\s*=\s*\{([^}]*)\}/);
  assert.ok(set, 'FORWARD array missing');
  const have = set[1].split(',').map(s => Number(s.trim())).filter(n => !Number.isNaN(n));
  for (const c of codes) assert.ok(have.includes(c), `code ${c} not forwarded`);
  assert.equal(have.length, codes.length, 'wrapper forwards codes platform.js does not map');
});

test('forwarded keys say when they are held down', () => {
  assert.match(java, /defineProperty\(e,'repeat',\{value:" \+ \(e\.getRepeatCount\(\) > 0\) \+ "\}\)/);
});

test('container script parses, never uninstalls, and the image is pinned', async () => {
  const { execFileSync } = await import('node:child_process');
  const { IMAGE, SCRIPT, APP_ID } = await import('./container.mjs');
  execFileSync('bash', ['-n', SCRIPT]);
  assert.ok(!readFileSync(SCRIPT, 'utf8').includes('adb uninstall'));
  assert.match(IMAGE, /@sha256:[0-9a-f]{64}$/);
  assert.equal(APP_ID, 'com.family.livetv');
});

test('container script refuses to make a new key when keystore.pwd is lost', async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync, readdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { SCRIPT } = await import('./container.mjs');
  const st = mkdtempSync(join(tmpdir(), 'livetv-ks-'));
  writeFileSync(join(st, 'release.keystore'), 'old key');
  const r = spawnSync('bash', [SCRIPT], { env: { PATH: process.env.PATH, STATE_DIR: st, VERSION_CODE: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /restore keystore\.pwd/);
  assert.deepEqual(readdirSync(st), ['release.keystore']);
});

test('container script packs the channel-list snapshot of a local install (only the CI APK stays clean)', () => {
  const sh = readFileSync(new URL('./container.sh', import.meta.url), 'utf8');
  assert.doesNotMatch(sh, /\/app\/data/);
  const wf = readFileSync(new URL('../../.github/workflows/android-apk.yml', import.meta.url), 'utf8');
  assert.match(wf, /dist\/android\/data/);
});
