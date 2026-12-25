#!/usr/bin/env node
// Lists the open private vulnerability reports, for .github/workflows/security-reports.yml. The log of a public
// repo is public: print a report's id, state and date, never what it says or who sent it.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function openReports({ repo, token, fetch = globalThis.fetch }) {
  const all = [];
  let url = `https://api.github.com/repos/${repo}/security-advisories?per_page=100`;
  while (url) {
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}: the token may have expired`);
    all.push(...await res.json());
    url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') || '')?.[1];
  }
  // Without the permission GitHub answers with the published ones only, which looks like "no reports". So the repo
  // keeps one closed test draft: a token that sees nothing unpublished can't see private reports at all.
  if (!all.some((a) => a.state !== 'published')) {
    throw new Error('the token cannot see private reports (or the repo has no closed test draft to prove it can)');
  }
  return all.filter((a) => a.state === 'triage' || a.state === 'draft')
    .map((a) => `${a.ghsa_id} ${a.state} ${a.created_at.slice(0, 10)}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const token = process.env.SECURITY_REPORTS_TOKEN;
  if (!token) {
    console.log('::notice::SECURITY_REPORTS_TOKEN is not set: private reports are not checked');
  } else {
    try {
      const lines = await openReports({ repo: process.env.GITHUB_REPOSITORY, token });
      console.log(`Open reports: ${lines.length}`);
      for (const l of lines) console.log(l);
    } catch (e) {
      console.log(`::error::${e.message}`);
      process.exitCode = 1;
    }
  }
}
