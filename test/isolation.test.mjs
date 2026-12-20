// The shared app must stay free of TV-brand code: that lives in platforms/<brand>/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tokenizer } from 'acorn';

const root = new URL('../app/js/', import.meta.url).pathname;
const scripts = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? scripts(p) : p.endsWith('.js') ? [p] : [];
});
const BRAND = /tizen|webOS|PalmSystem/i;

for (const file of scripts(root)) {
  test(`no brand code in app/js/${file.slice(root.length)}`, () => {
    // Comments may mention TVs; code (names, strings) may not.
    for (const t of tokenizer(readFileSync(file, 'utf8'), { ecmaVersion: 2017 })) {
      assert.ok(!(typeof t.value === 'string' && BRAND.test(t.value)), `"${t.value}" at offset ${t.start}`);
    }
  });
}

test('the brand files moved out of app/', () => {
  assert.ok(!existsSync(new URL('../app/js/platform.js', import.meta.url)), 'app/js/platform.js');
  assert.ok(!existsSync(new URL('../app/appinfo.json', import.meta.url)), 'app/appinfo.json');
});

test('the app hands "brought back to the front" to the adapter', () => {
  assert.match(readFileSync(join(root, 'app.js'), 'utf8'), /App\.Platform\.onResume\(window, maybeRefresh\)/);
});
