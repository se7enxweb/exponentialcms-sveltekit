# Installation

**What this is.** How to add `@exponentialcms/sveltekit` to a SvelteKit app with each package manager, which versions
work together, and what the package needs at run time. **When to use it.** Setting up a project.

Quick example:

```bash
npm install @exponentialcms/client @exponentialcms/sveltekit
```

## Package managers

| Tool | Command |
|---|---|
| npm | `npm install @exponentialcms/client @exponentialcms/sveltekit` |
| pnpm | `pnpm add @exponentialcms/client @exponentialcms/sveltekit` |
| Yarn | `yarn add @exponentialcms/client @exponentialcms/sveltekit` |
| Bun | `bun add @exponentialcms/client @exponentialcms/sveltekit` |
| Deno | `deno add npm:@exponentialcms/client npm:@exponentialcms/sveltekit` (SvelteKit on Deno is its own topic) |

The package has **no runtime dependencies**. `@exponentialcms/client` (`^1.0.0`) is a **peer dependency**: install it
yourself, and use the same copy for your client and this package. It does not depend on `@sveltejs/kit` either: its
types are structural and accept SvelteKit's. The components (`@exponentialcms/sveltekit/components`) also need the
optional peers `svelte` (`^5.0.0`, in every SvelteKit 2 app) and `@exponentialcms/richtext` (`^1.0.0`):

```bash
npm install @exponentialcms/richtext
```

### From GitHub

To try a commit that is not on the npm registry, install from GitHub. The packages build themselves on install
(`prepare`):

```bash
npm install github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-sveltekit
pnpm add github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-sveltekit
yarn add @exponentialcms/client@github:se7enxweb/exponentialcms-client @exponentialcms/sveltekit@github:se7enxweb/exponentialcms-sveltekit
bun add github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-sveltekit
```

Pin commits for reproducible builds (`github:se7enxweb/exponentialcms-sveltekit#<commit>`).

## Compatibility

| | Supported | Tested in CI |
|---|---|---|
| Node.js | 20, 22, 24 | yes |
| SvelteKit | 2.x | the types: yes (copied shapes of SvelteKit 2 in `test/kit-types.test.ts`); a running SvelteKit app: no |
| Svelte | 5 for the components (`^5.0.0`); the hooks and routes have no Svelte code | the components: yes, compiled with Svelte 5.60 and rendered with `svelte/server` in the unit tests |
| adapters | `adapter-node`, `adapter-vercel`, `adapter-netlify`, `adapter-cloudflare`, `adapter-static` | no; the package uses only Web `Request`, `Response`, `Headers` and `fetch` |
| `@exponentialcms/client` | `^1.0.0` | yes |
| Exponential | 6.0.15 or later (main), GraphQL API on | through the client's contract tests |

"No" means: the package uses only standard Web APIs that these provide, but CI does not run them. Report a problem
with one as a bug.

## What it needs at run time

On the server: `fetch`, `Request`, `Response`, `Headers`, Web Crypto (for webhook signatures, through the client). All
of these exist on Node 20+, Bun, Deno, Cloudflare Workers, Vercel and Netlify. The package code runs only in hooks,
server loads, universal loads and `+server.ts` routes; in a universal load it also runs in the browser
(`exponentialQuery()` only).

## Module formats

ESM (`import`) and CommonJS (`require`), both typed. SvelteKit uses ESM. The package is `sideEffects: false`. The
components entry (`@exponentialcms/sveltekit/components`) is `.svelte` source under the `svelte` export condition,
for your app's Svelte compiler; `require()` of it throws an error that says so (a `.svelte` file needs the compiler).

## TypeScript

Annotate the hooks with SvelteKit's types:

```ts
import type { Handle, HandleFetch } from '@sveltejs/kit';
import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';

export const handle: Handle = exponentialHandle();
export const handleFetch: HandleFetch = exponentialHandleFetch();
```

The hooks are generic over the event type and take SvelteKit's from the annotation. Without it,
`const handle = exponentialHandle()` is typed for the package's minimal event shape (`HandleEventLike`), and passing
it where SvelteKit's full `Handle` is expected (to `sequence()`, or to a variable typed `Handle`) fails to compile.
See [troubleshooting.md](troubleshooting.md).

## Related packages

| Package | Adds |
|---|---|
| `@exponentialcms/client` | the client (required) |
| `@exponentialcms/richtext` | the rich text parser the `RichText` component needs ([components.md](components.md)) |
| `@exponentialcms/query` | typed query builders for `node`, `children`, `search` |
| `@exponentialcms/write` | mutations, preview tokens |
| `@exponentialcms/codegen` | types generated from the site's classes |
