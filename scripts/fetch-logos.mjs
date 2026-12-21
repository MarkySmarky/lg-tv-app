#!/usr/bin/env node
// Copy the imgur channel logos into app/data/logos/ so the install carries them:
// imgur answers TV browsers with 429, so the TV can't load them itself.
// Usage: node scripts/fetch-logos.mjs [catalog.json]   (never committed: app/data/ is ignored)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Same rule as UI.logoSrc in app/js/ui.js (tested to agree).
export const logoFile = (id) => String(id).replace(/[^\w.-]/g, '_') + '.webp';

async function main(catalogPath = 'app/data/catalog.json', outDir = 'app/data/logos') {
  const { channels } = JSON.parse(readFileSync(catalogPath, 'utf8'));
  mkdirSync(outDir, { recursive: true });
  const todo = channels.filter((c) => /imgur\.com/.test(c.l || '') && !existsSync(resolve(outDir, logoFile(c.id))));
  let ok = 0, failed = 0, i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const c = todo[i++];
      try {
        const r = await fetch(c.l, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(r.status);
        // The original keeps its transparency (most logos have it); 280x140 is sharp on the largest plate.
        const webp = await sharp(Buffer.from(await r.arrayBuffer()))
          .resize(280, 140, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 85, alphaQuality: 90 }).toBuffer();
        writeFileSync(resolve(outDir, logoFile(c.id)), webp);
        ok++;
      } catch { failed++; } // the card shows the channel name instead; the next install retries
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));
  console.error(`logos: ${ok} fetched, ${failed} failed, ${channels.length - todo.length} already there or not on imgur`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2]);
