# @exponentialcms/sveltekit

[![CI](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md) ![npm: not published yet](https://img.shields.io/badge/npm-not%20published%20yet-lightgrey)

> Status: 1.0.0, pre-release, not published to npm yet. Install from GitHub until then:
> `npm install github:se7enxweb/exponentialcms-sveltekit`.

> New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md) runs Exponential 6 in a container and puts a typed query on a page.

SvelteKit integration for the [Exponential CMS](https://github.com/se7enxweb/exponential): queries in load functions
with SvelteKit's `fetch` and the purge tags of the page in one header, the webhook route that drops cached pages when
content changes, and draft previews. TypeScript, ESM and CommonJS, Node 20+, no runtime dependencies
(`@exponentialcms/client` is a peer).

```sh
npm install @exponentialcms/client @exponentialcms/sveltekit
```

## Queries in load functions

```ts
// src/lib/exponential.ts
import { createClient } from '@exponentialcms/client';
export const client = createClient({ url: 'https://www.example.com', siteaccess: 'site' });
```

```ts
// src/hooks.server.ts
import type { Handle, HandleFetch } from '@sveltejs/kit';
import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';
export const handle: Handle = exponentialHandle(); // the page gets Cache-Tag: ez-all,c312,l868
export const handleFetch: HandleFetch = exponentialHandleFetch(); // the tags of universal loads (+page.ts) too
```

```ts
// src/routes/[...path]/+page.server.ts
import type { RequestEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

const NODE = 'query ($alias: String!) { node(urlAlias: $alias) { id name } }';
export const load = async (event: RequestEvent<{ path: string }>) => ({
  page: (await exponentialQuery<{ node: { id: number; name: string } | null }>(event, client, NODE, { alias: event.params.path })).node,
});
```

`exponentialQuery()` sends the request with `event.fetch`, so a query of a universal load runs once on the server
and is not repeated in the browser, and never with the visitor's cookies (`credentials: 'omit'`; an answer that
depended on them would be cached as public). In a server load it adds the purge tags of the answer to `event.locals`;
a universal load has no `locals`, so `exponentialHandleFetch()` collects the tags of every answer of the API there
(pass your own `handleFetch` to it to chain). The handle hook writes them on the response once, however many loads ran
(`setHeaders()` allows a header only once), and lets universal loads read the headers of the API
(`filterSerializedResponseHeaders`; chain your own with the option of that name). Options: `header` (`Cache-Tag`;
`Surrogate-Key` joins with spaces), `separator`, `maxTags` (500; above it only `ez-all`), `tagPrefix`, `previewCookie`.
A header the page set itself is kept. The hook never makes an answer more public than it is: a private answer, one
that sets a cookie, and one that is not 2xx get no tags, and a page rendered with the preview cookie is made private
(`private, no-store`, no tag or CDN cache header, `Vary: Cookie`), so a shared cache never keeps a draft.

## Revalidation

```ts
// src/routes/api/revalidate/+server.ts
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';
import { env } from '$env/dynamic/private';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: (tags) => cdn.purgeTags(tags), // your CDN or cache
});
```

The signature (`X-Exponential-Signature`) is checked before anything is purged; a forged or stale event answers 401.

## Draft previews

```ts
// src/routes/api/preview/+server.ts: /api/preview?token=<preview token>&to=/news/a
import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';
export const GET = exponentialPreviewHandler({ client });
```

```ts
// src/routes/api/preview/exit/+server.ts: /api/preview/exit?to=/news/a ends the preview
import { exponentialPreviewExitHandler } from '@exponentialcms/sveltekit';
export const GET = exponentialPreviewExitHandler();
```

```ts
// a server load
import type { RequestEvent } from '@sveltejs/kit';
import { previewTokenOf } from '@exponentialcms/sveltekit';
export const load = async (event: RequestEvent) => {
  const token = previewTokenOf(event); // the draft while the cookie is there
  return { token: token ?? null };
};
```

The route checks the token with the site, keeps it in an HttpOnly cookie and redirects to a path of this site only
(401 when the site refuses the token, 503 when it cannot be asked, 405 for methods other than GET and HEAD); the exit
route drops the cookie.
Preview tokens come from the mutation `createPreviewToken` (`@exponentialcms/write`). Rich text renders with
`@exponentialcms/richtext` (`toHtml()`) and Svelte's `{@html}`, which is safe for its output.

## Features

- **Queries in load functions** with `exponentialQuery()`: SvelteKit's `event.fetch`, never the visitor's cookies, the
  client's typed errors and retries.
- **One cache-tag header per page** from every query of server and universal loads (`exponentialHandle()`,
  `exponentialHandleFetch()`): `Cache-Tag`, `Surrogate-Key` or any header, with a tag limit.
- **The webhook route** (`exponentialWebhookHandler()`): verifies Exponential's signature, drops repeated deliveries,
  purges the tags of each event.
- **Draft previews** (`exponentialPreviewHandler()`, `exponentialPreviewExitHandler()`, `previewTokenOf()`): a checked
  token in an `HttpOnly` cookie, redirects to this site only, previewed pages kept out of shared caches, an exit route.
- **No dependency on `@sveltejs/kit`**: structural types that accept SvelteKit 2's own.

## Compatibility

| | Supported | Tested in CI |
|---|---|---|
| Node.js | 20, 22, 24 | yes |
| SvelteKit | 2.x | type shapes yes; a running app no |
| Adapters | node, vercel, netlify, cloudflare, static (build time) | no (standard Web APIs only) |
| `@exponentialcms/client` | ^1.0.0 (peer) | yes |
| Exponential | 6.0 and later, GraphQL API on | through the client's contract tests |

## Documentation

Start at **[docs/README.md](docs/README.md)**: reading paths for beginners, framework developers, operations and
maintainers.

| | |
|---|---|
| [Getting started](docs/getting-started.md) | install to tags, purges and previews |
| [Configuration](docs/configuration.md) | every option, with type, default and example |
| [Hooks and loads](docs/hooks-and-loads.md), [Revalidation](docs/revalidation.md), [Previews](docs/previews.md) | deep dives |
| [Caching](docs/caching.md), [SSR, prerendering, adapters](docs/rendering-ssr-ssg-edge.md) | deployment |
| [Authentication](docs/authentication.md), [Errors](docs/errors-and-retries.md), [Security](docs/security.md), [Performance](docs/performance.md) | operations |
| [Testing](docs/testing.md), [Troubleshooting](docs/troubleshooting.md), [FAQ](docs/faq.md) | help |
| [API reference](docs/api-reference.md) | every export, generated from the source |
| [Exponential background](docs/exponential-background.md), [Glossary](docs/glossary.md), [Upgrading](docs/upgrading.md), [Maintainers](docs/maintainers.md) | reference |
| [Examples](examples/README.md) | 8 runnable programs |

## Development

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples
```

## License

Available under the MIT License, the GNU Lesser General Public License v2.1 or later, or the GNU General Public
License v2.0 or later, at your choice: `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`.

Copyright (c) 2026 7x (se7enx.com); Copyright (C) Exponential Foundation and 7x. See [LICENSING.md](LICENSING.md)
and the license texts [LICENSE-MIT](LICENSE-MIT), [LICENSE-LGPL-2.1-or-later](LICENSE-LGPL-2.1-or-later) and
[LICENSE-GPL-2.0-or-later](LICENSE-GPL-2.0-or-later).
