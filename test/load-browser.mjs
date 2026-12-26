// Run the TV app's classic browser scripts in a sandbox and return the App namespace.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// platform: also run that TV brand's adapter, platforms/<platform>/platform.js (it sets App.Platform).
// globals: what else the page would have, such as a fetch that answers for a site.
export function loadApp(files, { platform, globals } = {}) {
  const ctx = { console, ...globals };
  ctx.window = ctx;
  vm.createContext(ctx);
  const paths = files.map((f) => '../app/js/' + f);
  if (platform) paths.push('../platforms/' + platform + '/platform.js');
  for (const p of paths) {
    vm.runInContext(readFileSync(new URL(p, import.meta.url), 'utf8'), ctx, { filename: p.slice(3) });
  }
  return ctx.App;
}

export function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    dump: () => Object.fromEntries(m),
  };
}
