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
    test(`${b.name} is in the README's table of TVs and in AGENTS.md`, () => {
      assert.match(README, new RegExp(`^\\| ${b.name} \\|`, 'm'));
      assert.ok(AGENTS.includes(`platforms/${id}/`));
    });
  }
  if (b.status === 'dev') {
    test(`${b.name} (not a TV) is not in the README's table of TVs`, () => {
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

test('the social preview is drawn too, at the size GitHub asks for and under its 1 MB limit', async () => {
  const { SOCIAL } = await import('../scripts/screenshots.mjs');
  const png = readFileSync(new URL('../' + SOCIAL, import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 640]);
  assert.ok(png.length < 1e6);
});

test('the first command on the README is the one sentence for a coding agent', () => {
  assert.match(README.split('```')[1], /^text\nClone \S+ and install it on my TV\. Follow its AGENTS\.md\.\n$/);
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

test('the ready-made LG package is in the guide by hand, and the README says webOS 4 is experimental', () => {
  assert.ok(read('docs/install.md').includes('https://github.com/MarkySmarky/live-tv/releases/download/latest/LiveTV.ipk'));
  assert.match(README, /^\| LG \|.*webOS 4.*experimental/m);
  assert.equal(readBrand('lg').minVersion, '4.0');
});

test('the README leads to the ready-made packages, for people without an agent', () => {
  for (const at of ['with-an-app-no-commands', 'without-a-computer']) assert.ok(README.includes(`(docs/install.md#${at})`), at);
});

test('nobody is sent to install Tizen Studio', () => {
  for (const doc of [README, read('docs/install.md')]) assert.doesNotMatch(doc, /tizen-studio|Tizen Studio/);
  assert.doesNotMatch(AGENTS, /tizen-studio|Tizen Studio/);
});

test('CLAUDE.md points at AGENTS.md', () => {
  assert.equal(read('CLAUDE.md').trim(), '@AGENTS.md');
});

// Every agent loads the root file in every session: what only one folder needs goes in that folder's AGENTS.md.
const FOLDERS = ['app', 'platforms', ...brands().filter((b) => readBrand(b).status !== 'dev').map((b) => `platforms/${b}`)];

test('AGENTS.md stays short: under 120 lines', () => {
  assert.ok(AGENTS.split('\n').length < 120, `${AGENTS.split('\n').length} lines: move what only one folder needs to its own AGENTS.md`);
});

for (const dir of FOLDERS) {
  test(`${dir}/ has its own AGENTS.md, Claude Code finds it, and the root one links it`, () => {
    assert.ok(existsSync(new URL(`../${dir}/AGENTS.md`, import.meta.url)), `${dir}/AGENTS.md`);
    assert.equal(read(`${dir}/CLAUDE.md`).trim(), '@AGENTS.md');   // Claude Code reads CLAUDE.md where the repo has one
    assert.ok(AGENTS.includes(`(${dir}/AGENTS.md)`));
  });
}

test('every link between the guides leads to a file, and to a heading that is there', () => {
  const slug = (h) => h.toLowerCase().replace(/[^\w\- ]/g, '').trim().replace(/ /g, '-');
  for (const doc of ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'docs/install.md', 'AGENTS.md', 'docs/adapting.md', 'docs/architecture.md', 'docs/design-system.md', 'platforms/README.md', ...FOLDERS.map((d) => d + '/AGENTS.md')]) {
    for (const [, path, hash] of read(doc).matchAll(/\]\((?!https?:|mailto:)([^)#]*)(?:#([^)]+))?\)/g)) {
      const url = path ? new URL(path, new URL('../' + doc, import.meta.url)) : new URL('../' + doc, import.meta.url);
      assert.ok(existsSync(url), `${doc}: ${path}`);
      if (hash) assert.ok([...readFileSync(url, 'utf8').matchAll(/^#+ (.+)$/gm)].some((m) => slug(m[1]) === hash), `${doc}: ${path}#${hash}`);
    }
  }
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
