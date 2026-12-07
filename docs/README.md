# Documentation of @exponentialcms/sveltekit

**What this is.** The map of every page about `@exponentialcms/sveltekit`: queries in SvelteKit load functions with
the cache tags of each page in one header, the webhook route that purges changed pages, draft previews, and the
`RichText` and `ExpImage` components. **When to use it.** Start here.

Quick example:

```ts
// src/hooks.server.ts
import type { Handle, HandleFetch } from '@sveltejs/kit';
import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';

export const handle: Handle = exponentialHandle();
export const handleFetch: HandleFetch = exponentialHandleFetch();
```

## Start here

| You are | Read, in this order |
|---|---|
| **new to Exponential or SvelteKit** | [getting-started.md](getting-started.md), [exponential-background.md](exponential-background.md), [examples 01 to 04](../examples/README.md), [glossary.md](glossary.md) |
| **a framework developer** | [hooks-and-loads.md](hooks-and-loads.md), [caching.md](caching.md), [revalidation.md](revalidation.md), [previews.md](previews.md), [components.md](components.md), [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md), [testing.md](testing.md) |
| **operations** | [installation.md](installation.md), [revalidation.md](revalidation.md), [security.md](security.md), [performance.md](performance.md), [troubleshooting.md](troubleshooting.md) |
| **a maintainer** | [maintainers.md](maintainers.md), [api-reference.md](api-reference.md), [upgrading.md](upgrading.md) |

## All pages

| Page | What it covers |
|---|---|
| [getting-started.md](getting-started.md) | from install to tags, purges and previews, step by step |
| [installation.md](installation.md) | package managers, compatibility, TypeScript |
| [configuration.md](configuration.md) | every option and parameter, with type, default and example |
| [hooks-and-loads.md](hooks-and-loads.md) | deep dive: what happens on each request, server vs universal loads, streaming, chaining |
| [components.md](components.md) | `RichText` and `ExpImage`: rich text and image aliases as Svelte components |
| [revalidation.md](revalidation.md) | deep dive: the webhook route, purge functions per CDN, guarantees |
| [previews.md](previews.md) | deep dive: the preview flow, the exit route, the checks |
| [authentication.md](authentication.md) | which credentials where, keys in `$lib/server`, signed-in visitors |
| [errors-and-retries.md](errors-and-retries.md) | errors of loads, start-up errors, route answers |
| [caching.md](caching.md) | headers per CDN, tag limits, drafts, prefixes, searches |
| [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) | SSR, navigation, prerendering, adapters, edge |
| [i18n.md](i18n.md) | siteaccesses per language, the `language` argument |
| [testing.md](testing.md) | the mock site, the SvelteKit stand-in, unit tests |
| [security.md](security.md) | what the package does and what you must do |
| [performance.md](performance.md) | costs, rate limits, purges |
| [troubleshooting.md](troubleshooting.md) | symptom, cause, fix |
| [faq.md](faq.md) | short answers |
| [api-reference.md](api-reference.md) | every export, generated from TSDoc |
| [exponential-background.md](exponential-background.md) | the server: end point, keys, siteaccesses, content model, cache tags, events, webhooks |
| [glossary.md](glossary.md) | terms, SvelteKit terms included |
| [upgrading.md](upgrading.md) | versions and deprecation policy |
| [maintainers.md](maintainers.md) | architecture, build, CI, releasing |

TypeScript blocks in these pages are type-checked in CI against the built package; SvelteKit's modules are declared in
`scripts/doc-shims.d.ts` because SvelteKit is not installed in this repository.
