// The docs must match the code: every supported TV is listed, the guides name the real commands,
// and the contract docs name every member. (A contributor who adds a brand updates the docs too.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { brands, readBrand } from '../scripts/build.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const README = read('README.md');
const AGENTS = read('AGENTS.md');

for (const id of brands()) {
  const b = readBrand(id);
  if (b.status === 'supported') {
    test(`${b.name} is in the README's Supported TVs table and in AGENTS.md`, () => {
      assert.match(README, new RegExp(`^\\| ${b.name} \\|`, 'm'));
      assert.ok(AGENTS.includes(`platforms/${id}/`));
    });
  }
  if (b.status === 'dev') {
    test(`${b.name} (not a TV) is not in the Supported TVs table`, () => {
      assert.doesNotMatch(README, new RegExp(`^\\| ${b.name} \\|`, 'm'));
    });
  }
}

test('README and AGENTS.md link the architecture diagrams', () => {
  assert.ok(README.includes('docs/architecture.md'));
  assert.ok(AGENTS.includes('docs/architecture.md'));
  assert.ok(existsSync(new URL('../docs/architecture.md', import.meta.url)));
  assert.equal((read('docs/architecture.md').match(/```mermaid/g) || []).length, 3);
});

test('platforms/README.md names every adapter member and installer export', () => {
  const doc = read('platforms/README.md');
  for (const m of ['id', 'keys', 'registerKeys', 'exit', 'onResume', 'detect', 'checks', 'install', 'remote']) {
    assert.ok(doc.includes('`' + m), m);
  }
});

test('AGENTS.md starts agents on the install playbook', () => {
  assert.ok(AGENTS.includes('npm run tv -- find --json'));
  assert.ok(AGENTS.includes('npm run tv -- doctor'));
  assert.ok(AGENTS.includes('npm run tv -- install'));
});

test('nobody is sent to install Tizen Studio', () => {
  assert.doesNotMatch(README, /tizen-studio|Tizen Studio/);
  assert.doesNotMatch(AGENTS, /tizen-studio|Tizen Studio/);
});

test('CLAUDE.md points at AGENTS.md', () => {
  assert.equal(read('CLAUDE.md').trim(), '@AGENTS.md');
});
