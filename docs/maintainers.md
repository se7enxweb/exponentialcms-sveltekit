# Maintainer guide

**What this is.** How `@exponentialcms/sveltekit` is built, tested, documented and released: architecture, scripts,
CI, how to add an option, a hook or a route, how to follow SvelteKit and the client, and the release checklist.
**When to use it.** Before a pull request and before a release.

Quick example, the full local check CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples && npm pack --dry-run
```

## Architecture

```text
src/
  index.ts      the public API: every export, nothing else
  load.ts       exponentialQuery, exponentialHandle, exponentialHandleFetch, cacheTagsOf, isApiHeader, TAGS_LOCAL, types
  endpoints.ts  exponentialWebhookHandler, exponentialPreviewHandler, previewTokenOf, safeRedirectPath, PREVIEW_COOKIE
  components/   the Svelte 5 components, shipped as source (exports "./components", condition "svelte"):
                RichText.svelte, RichTextNodes.svelte (renders itself for children), ExpImage.svelte,
                index.js (the entry) and index.d.ts (their types, written by hand)
test/
  sveltekit.test.ts   behavior, against fake fetch functions
  kit-types.test.ts   compile-time check against SvelteKit 2's type shapes (copied, SvelteKit is not a dependency)
  components.test.ts  renders the Svelte components with svelte/server (compiled by scripts/compile-svelte.mjs)
  svelte/             Svelte test fixtures (Harness.svelte passes every snippet)
examples/        runnable examples; _mock/site.ts (the site), _mock/kit.ts (SvelteKit's request pipeline)
scripts/         build, test, docs and examples tooling
docs/            these pages; api-reference.md is generated
```

Design rules:

- **No dependency on `@sveltejs/kit`.** Parameters are structural types (`QueryEventLike`, `HandleEventLike`,
  `ResolveLike`, `RequestHandlerLike`), the smallest shape read. `kit-types.test.ts` proves SvelteKit's real shapes
  fit; update it when SvelteKit changes its types.
- **The client does the protocol.** Queries, errors, retries and webhook verification come from
  `@exponentialcms/client` (peer). This package adds SvelteKit glue only.
- **Never more public than safe.** No visitor cookies to the API; previews private.
- **One header per page**, written once by the handle hook (SvelteKit's `setHeaders()` allows a header once).

## Scripts

| Script | Does |
|---|---|
| `npm run build` | ESM and CommonJS builds into `dist/` |
| `npm run typecheck` | `tsc --noEmit` over `src` and `test` |
| `npm run lint` | ESLint (typescript-eslint strict) |
| `npm test` | compiles `test/` (tsc) and the `.svelte` files (`scripts/compile-svelte.mjs`, server output, warnings fail), runs `test/` with `node --test` |
| `npm run docs:api` | regenerates `docs/api-reference.md` from the TSDoc of `src/index.ts` and `src/components/index.d.ts` |
| `npm run docs:check` | fails on a stale API reference, an export without TSDoc or `@example`, an unclosed fence in an example; type-checks every TypeScript block of the README, the docs and the example READMEs against the built package (`scripts/doc-globals.d.ts` and `scripts/doc-shims.d.ts` declare the ambient names and SvelteKit's modules) |
| `npm run examples` | compiles `examples/` and runs each `main.ts` |

`docs:check` and `examples` resolve the package by its own name to `dist/`: build first. On a shared host, run builds
niced and one at a time.

## CI

`.github/workflows/ci.yml`: lint, typecheck, test, build, docs:check, examples and `npm pack --dry-run` on Node 20, 22
and 24, on every push to `main`, every pull request and on demand. `live.yml` runs a daily smoke test against a live
Exponential 6 site.

## Documentation rules

- Every export has a TSDoc summary and a ` ```ts ` `@example`; `docs/api-reference.md` is generated, never edited.
- Every Markdown code block names its language. `svelte` blocks are counted, not compiled (a component needs the
  Svelte compiler); show the same code in TypeScript where it matters.
- Every page starts with **What this is / When to use it** and a quick example. Terms follow [glossary.md](glossary.md).
- The README's top block (title, badges, introduction, status, quick start) is maintained with the other framework
  packages: change it there.

## Adding things

### An option of the handle hook

1. Add it to `ExponentialHandleOptions` with a TSDoc comment stating the default.
2. Implement it in `exponentialHandle()`; keep the default behavior.
3. Test it in `test/sveltekit.test.ts`, show it in `examples/03-handle-options`, document it in
   [configuration.md](configuration.md).

### A new route helper

Return a `RequestHandlerLike`; take the client's building blocks (`createWebhookReceiver`, `createPreviewHandler`,
`safeRedirectPath`) rather than re-implementing them; add it to `index.ts`, an example, the configuration and
errors pages.

### A new datatype or field of the server

Nothing here: the package is schema-agnostic. Types belong to `@exponentialcms/datatypes` and
`@exponentialcms/codegen`; regenerate the app's types from the site's schema with `@exponentialcms/codegen` when the
schema hash changes.

## Following SvelteKit

When SvelteKit changes `Handle`, `HandleFetch`, `RequestEvent`, `LoadEvent` or `ResolveOptions`, copy the new shapes
into `test/kit-types.test.ts`, `examples/07-sveltekit-types` and `scripts/doc-shims.d.ts`, and adapt the structural
types if the compile check fails.

## Following the client

The devDependency pins a client commit for tests. The webhook route, the preview route and the exit route are the
installed client's receiver and handlers, and the handle hook uses its `makePrivate()` and `isPrivateCacheControl()`:
when the client changes them, move the pin forward and update [revalidation.md](revalidation.md) and
[previews.md](previews.md).

## Release checklist

**A published version is permanent** on npm and as a git tag; fix mistakes with the next version.

1. Choose the version by [upgrading.md](upgrading.md); check existing tags (`git tag -l 'v*' --sort=version:refname`)
   and npm versions first.
2. Update `version` and the `CHANGELOG.md` heading in one commit.
3. Clean checkout, full check, CI green on `main`.
4. `npm pack` and inspect: `dist/`, `src/`, `docs/`, README, LICENSE, CHANGELOG.
5. A maintainer tags `v<version>`, publishes, and creates the GitHub release. Never move or re-create a tag.
