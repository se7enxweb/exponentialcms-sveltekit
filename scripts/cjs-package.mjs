// Marks dist/cjs as CommonJS, so Node reads the require() build as such inside a "type": "module" package, and writes
// the require() form of the components entry: the components are .svelte source that only a Svelte compiler (an ESM
// bundler) can load, so require('@exponentialcms/sveltekit/components') throws an error that says so, with the same
// types as the ESM entry.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
await writeFile(resolve(root, 'dist/cjs/package.json'), '{\n  "type": "commonjs"\n}\n');
await mkdir(resolve(root, 'dist/cjs/components'), { recursive: true });
await copyFile(resolve(root, 'src/components/index.d.ts'), resolve(root, 'dist/cjs/components/index.d.ts'));
await writeFile(
  resolve(root, 'dist/cjs/components/index.js'),
  `'use strict';
// The components are Svelte source (.svelte files): import them from an ESM module that Svelte compiles.
throw new Error("@exponentialcms/sveltekit/components holds Svelte components: import them (import { RichText } from '@exponentialcms/sveltekit/components') in a .svelte file or an ES module of a SvelteKit or Vite app; require() cannot load .svelte files.");
`,
);
