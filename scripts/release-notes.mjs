#!/usr/bin/env node
// The version the app shows, and its part of CHANGELOG.md, for .github/workflows/release.yml:
//   node scripts/release-notes.mjs --version   → 1.0.0
//   node scripts/release-notes.mjs             → the notes of that version
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

export const appVersion = () => /version:\s*'([\d.]+)'/.exec(read('app/js/config.js'))[1];

export function notes(changelog, version) {
  const part = changelog.split(/^## /m).slice(1).find((p) => p.split('\n')[0].trim() === version);
  const text = part ? part.split('\n').slice(1).join('\n').trim() : '';
  if (!text) throw new Error(`CHANGELOG.md says nothing about ${version}: add a "## ${version}" part`);
  // On a release page, a link to a file needs its full address.
  return text.replace(/\]\((?!https?:|#)([^)]+)\)/g, `](https://github.com/MarkySmarky/live-tv/blob/v${version}/$1)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(process.argv[2] === '--version' ? appVersion() : notes(read('CHANGELOG.md'), appVersion()));
}
