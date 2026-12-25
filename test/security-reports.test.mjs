// The daily look for private vulnerability reports. Its log is public, so it may say that a report exists, never what it says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openReports } from '../scripts/security-reports.mjs';

const advisory = (id, state, more = {}) => ({
  ghsa_id: id, state, created_at: '2026-01-02T03:04:05Z', summary: 'SECRET title', description: 'SECRET details',
  severity: 'critical', credits: [{ login: 'SECRET-reporter' }], ...more,
});
const CLOSED = advisory('GHSA-test-test-test', 'closed');

// Answers like GitHub: a list per page, and the address of the next page in the Link header.
const github = (pages, asked = []) => async (url, { headers }) => {
  asked.push({ url, auth: headers.authorization });
  const i = asked.length - 1;
  const link = i + 1 < pages.length ? `<https://api.github.com/page${i + 2}>; rel="next"` : null;
  return { ok: true, status: 200, headers: { get: (h) => (h.toLowerCase() === 'link' ? link : null) }, json: async () => pages[i] };
};
const run = (fetch) => openReports({ repo: 'someone/live-tv', token: 'T', fetch });

test('open reports are named by id, state and date, and nothing they say is in the output', async () => {
  const lines = await run(github([[advisory('GHSA-aaaa-bbbb-cccc', 'triage'), advisory('GHSA-dddd-eeee-ffff', 'draft'), CLOSED]]));
  assert.deepEqual(lines, ['GHSA-aaaa-bbbb-cccc triage 2026-01-02', 'GHSA-dddd-eeee-ffff draft 2026-01-02']);
});

test('closed and published ones are not open', async () => {
  assert.deepEqual(await run(github([[CLOSED, advisory('GHSA-aaaa-bbbb-cccc', 'published')]])), []);
});

test('every page is read, with the token', async () => {
  const asked = [];
  const lines = await run(github([[CLOSED], [advisory('GHSA-aaaa-bbbb-cccc', 'triage')]], asked));
  assert.equal(lines.length, 1);
  assert.match(asked[0].url, /\/repos\/someone\/live-tv\/security-advisories\?per_page=100$/);
  assert.equal(asked[1].url, 'https://api.github.com/page2');
  assert.ok(asked.every((a) => a.auth === 'Bearer T'));
});

test('a token that cannot see private reports fails, though GitHub answers it with a list', async () => {
  // Without the permission GitHub sends 200 and only what is public.
  await assert.rejects(run(github([[]])), /cannot see private reports/);
  await assert.rejects(run(github([[advisory('GHSA-aaaa-bbbb-cccc', 'published')]])), /cannot see private reports/);
});

test('an expired token fails and says so, without GitHub\'s answer', async () => {
  const fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({ message: 'SECRET' }) });
  await assert.rejects(run(fetch), (e) => /401/.test(e.message) && !/SECRET/.test(e.message));
});

test('the workflow runs every day, never on a pull request, and uses only its own secret', () => {
  const t = readFileSync(new URL('../.github/workflows/security-reports.yml', import.meta.url), 'utf8');
  assert.match(t, /^on:\n  schedule:\n    - cron: '\d+ \d+ \* \* \*'.*\n  workflow_dispatch:\n\n/m);
  assert.deepEqual([...new Set([...t.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]))], ['SECURITY_REPORTS_TOKEN']);
  assert.match(t, /run: node scripts\/security-reports\.mjs$/m);
});
