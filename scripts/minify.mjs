/**
 * Production build: copies ./public to ./dist and minifies CSS and JavaScript with esbuild.
 * `npm run deploy` runs this before `wrangler deploy` (wrangler.toml serves ./dist).
 */
import { cp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'public');
const OUT = join(ROOT, 'dist');

await rm(OUT, { recursive: true, force: true });
await cp(SRC, OUT, { recursive: true });

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

let before = 0;
let after = 0;
for (const file of await walk(OUT)) {
  const ext = extname(file);
  if (ext !== '.js' && ext !== '.css') continue;
  const code = await readFile(file, 'utf8');
  const res = await transform(code, { loader: ext.slice(1), minify: true, target: ext === '.js' ? 'es2019' : 'chrome90' });
  await writeFile(file, res.code);
  before += code.length;
  after += res.code.length;
}
console.log(`Built ./dist — CSS/JS ${(before / 1024).toFixed(1)} KB -> ${(after / 1024).toFixed(1)} KB`);
