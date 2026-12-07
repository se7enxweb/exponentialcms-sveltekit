// Compiles the Svelte components (src/components/*.svelte) and the test fixtures (test/svelte/*.svelte) for the
// server into one directory, so the tests render them with svelte/server as SvelteKit's SSR does. Imports of a
// .svelte file point at its compiled .svelte.js next to it.
//
//   node scripts/compile-svelte.mjs [outDir]      default build-test/svelte
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { compile } from 'svelte/compiler';

const root = process.cwd();
const out = resolve(root, process.argv[2] ?? 'build-test/svelte');
mkdirSync(out, { recursive: true });
const sources = ['src/components', 'test/svelte']
  .map((d) => resolve(root, d))
  .filter(existsSync)
  .flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.svelte')).map((f) => join(d, f)));
for (const file of sources) {
  const result = compile(readFileSync(file, 'utf8'), { filename: file, generate: 'server' });
  for (const w of result.warnings) {
    console.error(`${file}: warning ${w.code}: ${w.message}`);
    process.exitCode = 1;
  }
  const code = result.js.code.replace(/(['"])(?:\.{1,2}\/)+(?:[\w-]+\/)*([\w-]+)\.svelte\1/g, '$1./$2.svelte.js$1');
  writeFileSync(join(out, `${basename(file)}.js`), code);
}
console.log(`compiled ${sources.length} Svelte files into ${out}`);
