// What keeps the project safe to clone, build and run: its dependencies, its workflows and how to report a problem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const at = (p) => new URL('../' + p, import.meta.url);
const read = (p) => readFileSync(at(p), 'utf8');
const workflows = readdirSync(at('.github/workflows')).filter((f) => /\.ya?ml$/.test(f));

test('npm install brings only what every build needs: LG\'s tools are not in it', () => {
  // They pin old packages with known vulnerabilities that this repo can't override. platforms/lg/installer.mjs
  // has the agent install them in ~/.livetv/lg/, only for an LG TV.
  assert.ok(!read('package-lock.json').includes('@webos-tools/'), 'package-lock.json');
  assert.ok(!read('package.json').includes('@webos-tools/'), 'package.json');
});

test('every action in a workflow is pinned to a commit, with its version beside it', () => {
  for (const f of workflows) {
    for (const [line] of read('.github/workflows/' + f).matchAll(/^.*\buses:.*$/gm)) {
      assert.match(line, /uses: [\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, `${f}: ${line.trim()}`);
    }
  }
});

test('every workflow may only read, unless one job says otherwise', () => {
  for (const f of workflows) {
    assert.match(read('.github/workflows/' + f), /^permissions:\n  contents: read\n(?! )/m, f);
  }
});

test('no checkout leaves its GitHub token on disk for later steps', () => {
  for (const f of workflows) {
    const t = read('.github/workflows/' + f);
    assert.equal((t.match(/persist-credentials: false/g) || []).length, (t.match(/uses: actions\/checkout@/g) || []).length, f);
  }
});

test('code scanning and the dependency audit run on pull requests, on main and every week', () => {
  const t = read('.github/workflows/security.yml');
  for (const re of [/^  pull_request:$/m, /^  push:\n    branches: \[main\]$/m, /^  schedule:$/m]) assert.match(t, re);
  assert.match(t, /language: \[javascript-typescript, java-kotlin, actions\]/);
  assert.match(t, /run: npm audit$/m);
});

test('Dependabot watches the npm packages and the actions', () => {
  const t = read('.github/dependabot.yml');
  assert.match(t, /package-ecosystem: npm/);
  assert.match(t, /package-ecosystem: github-actions/);
});

test('SECURITY.md says how to report a vulnerability in private, and CONTRIBUTING.md links it', () => {
  assert.ok(existsSync(at('SECURITY.md')));
  assert.match(read('SECURITY.md'), /security\/advisories\/new/);
  assert.ok(read('CONTRIBUTING.md').includes('(SECURITY.md)'));
});
