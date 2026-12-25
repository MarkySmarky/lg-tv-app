#!/usr/bin/env node
// Build the app for one TV brand:  node scripts/build.mjs <brand>  →  dist/<brand>/
// = the shared app/ + platforms/<brand>/platform.js as js/platform.js + platforms/<brand>/files/*.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));

// Brand ids: the folders in platforms/.
export function brands({ root = REPO } = {}) {
  const dir = join(root, 'platforms');
  return readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).sort();
}

export function readBrand(id, { root = REPO } = {}) {
  const file = join(root, 'platforms', id, 'brand.json');
  if (!existsSync(file)) throw new Error(`platforms/${id}/brand.json: missing`);
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`platforms/${id}/brand.json: ${e.message}`, { cause: e });
  }
}

export function build(id, { outDir, root = REPO } = {}) {
  const known = brands({ root });
  if (!known.includes(id)) throw new Error(`Unknown brand "${id}". Known: ${known.join(', ')}`);
  const out = resolve(root, outDir || join('dist', id));
  const brandDir = join(root, 'platforms', id);
  rmSync(out, { recursive: true, force: true });
  cpSync(join(root, 'app'), out, { recursive: true, filter: (f) => !f.endsWith('.md') }); // app/AGENTS.md is for agents, not TVs
  cpSync(join(brandDir, 'platform.js'), join(out, 'js', 'platform.js'));
  if (existsSync(join(brandDir, 'files'))) cpSync(join(brandDir, 'files'), out, { recursive: true });
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(build(process.argv[2] || ''));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
