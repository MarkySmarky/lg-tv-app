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

test('every picture the README shows is in the repo, and npm run screenshots draws it', async () => {
  const shown = [...README.matchAll(/<img src="(docs\/[^"]+)"/g)].map((m) => m[1]);
  const { OUTPUTS } = await import('../scripts/screenshots.mjs');
  assert.ok(shown.length >= 2);
  for (const file of shown) assert.ok(existsSync(new URL('../' + file, import.meta.url)), file);
  assert.deepEqual([...shown].sort(), [...OUTPUTS].sort());
  assert.ok(JSON.parse(read('package.json')).scripts.screenshots, 'npm run screenshots');
  assert.ok(AGENTS.includes('npm run screenshots'), 'AGENTS.md tells agents how to redraw them');
});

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

// "Decisions that stay" in AGENTS.md: | decision | `file`: "test name" |. A decision counts only while its test is there.
const decisions = (doc) => (doc.split('## Decisions that stay')[1] || '').split('\n## ')[0].split('\n')
  .filter((l) => /^\|(?! *(Decision|-))/.test(l)).map((line) => ({ line, guards: [...line.matchAll(/`([^`]+)`: "([^"]+)"/g)].map((m) => ({ file: m[1], name: m[2] })) }));
const unguarded = (doc) => decisions(doc).flatMap(({ line, guards }) => {
  if (!guards.length) return [`${line}: name the test that guards it, as \`file\`: "test name"`];
  return guards.filter((g) => !existsSync(new URL('../' + g.file, import.meta.url)) || ![`test('${g.name.replace(/'/g, "\\'")}'`, `test("${g.name}"`].some((t) => read(g.file).includes(t)))
    .map((g) => `${g.file} has no test "${g.name}". Don't drop the guard of a decision: ask the person first, then update AGENTS.md`);
});

test('every decision in AGENTS.md is guarded by a test that exists', () => {
  const table = (row) => `## Decisions that stay\n| Decision | Guard |\n|---|---|\n${row}\n## Next\n| x | y |`;
  assert.deepEqual(unguarded(table('| a | `test/docs.test.mjs`: "CLAUDE.md points at AGENTS.md" |')), []);
  assert.equal(unguarded(table('| a | someone remembers |')).length, 1, 'the check itself works: no test named');
  assert.equal(unguarded(table('| a | `test/docs.test.mjs`: "gone" |')).length, 1, 'the check itself works: no such test');
  assert.equal(unguarded(table('| a | `test/gone.test.mjs`: "gone" |')).length, 1, 'the check itself works: no such file');
  assert.ok(decisions(AGENTS).length >= 10, 'AGENTS.md has its table of decisions');
  assert.deepEqual(unguarded(AGENTS), []);
});
