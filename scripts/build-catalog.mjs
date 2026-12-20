#!/usr/bin/env node
// Download iptv-org API data, build the compact channel list, write it and print the filter report.
// Used at install time to put a starting list in the package (`npm run tv -- install` runs it);
// the list is never committed or published: TVs refresh it from iptv-org themselves.
// Usage: node scripts/build-catalog.mjs [outFile ...]   (default: app/data/catalog.json)
import { readFileSync } from 'node:fs';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import vm from 'node:vm';

// The same builder the TV runs (app/js/catalog-build.js), loaded as the classic script it is.
const sandbox = { self: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(new URL('../app/js/catalog-build.js', import.meta.url), 'utf8'), sandbox);
const { buildCatalog } = sandbox.self.App;

const API = 'https://iptv-org.github.io/api/';
const FILES = ['channels', 'streams', 'logos', 'countries', 'categories', 'blocklist'];

async function fetchJson(name) {
  const res = await fetch(API + name + '.json');
  if (!res.ok) throw new Error(`${name}.json: HTTP ${res.status}`);
  return res.json();
}

const outFiles = process.argv.slice(2);
if (!outFiles.length) outFiles.push('app/data/catalog.json');

const raw = Object.fromEntries(
  await Promise.all(FILES.map(async (f) => [f, await fetchJson(f)]))
);
const { catalog, report } = buildCatalog(raw);

// Sanity guard: never publish an obviously broken catalog over a good one.
if (catalog.channels.length < 1000) {
  console.error(`Refusing to write: only ${catalog.channels.length} channels`, report);
  process.exit(1);
}

const json = JSON.stringify(catalog);
for (const f of outFiles) {
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, json);
}
console.log(JSON.stringify(report, null, 2));
console.log(
  `channels: ${catalog.channels.length}, countries: ${catalog.countries.length}, ` +
  `categories: ${catalog.categories.length}, size: ${(json.length / 1e6).toFixed(2)} MB -> ${outFiles.join(', ')}`
);
