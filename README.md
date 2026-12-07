# @exponentialcms/sveltekit

[![CI](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md)

SvelteKit integration for the [Exponential CMS](https://github.com/se7enxweb/exponential), for developers who build a
SvelteKit 2 site on Exponential's GraphQL API: queries in load functions with SvelteKit's `fetch` and the purge tags of
the page in one header, the webhook route that drops cached pages when content changes, draft previews, and Svelte 5
components that render rich text and image fields safely. TypeScript, ESM and CommonJS, Node 20+, no runtime
dependencies (`@exponentialcms/client` is a peer).

> New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md) runs Exponential 6 in a container and puts a typed query on a page.

## Install

> Not on npm yet: until the first release, install from GitHub with
> `npm i github:se7enxweb/exponentialcms-sveltekit` (and the same for its peers).

```sh
npm i @exponentialcms/sveltekit @exponentialcms/client
```

| Peer dependency | Version | Needed for |
|---|---|---|
| `@exponentialcms/client` | `^1.0.0` | everything |
| `@exponentialcms/richtext` | `^1.0.0` | the `RichText` component (optional otherwise) |
| `svelte` | `^5.0.0` | the components (optional otherwise; every SvelteKit 2 app has it) |

SvelteKit itself is not a dependency: the hooks and routes take structural types that accept SvelteKit 2's own.

## Quick start

```ts
// src/lib/exponential.ts
import { createClient } from '@exponentialcms/client';
export const client = createClient({ url: 'https://www.example.com', siteaccess: 'site' });
```

```ts
// src/routes/[...path]/+page.server.ts
import type { RequestEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

const PAGE = `query ($alias: String!) {
  node(urlAlias: $alias) {
    name
    ... on article { body { xml links { nodeId href } } image { alt variations(aliases: ["i480", "i1200"]) { alias url width height } } }
  }
}`;
type Page = { name: string; body?: { xml: string | null; links: { nodeId: number | null; href: string | null }[] }; image?: unknown };
export const load = async (event: RequestEvent<{ path: string }>) => ({
  page: (await exponentialQuery<{ node: Page | null }>(event, client, PAGE, { alias: event.params.path })).node,
});
```

```svelte
<!-- src/routes/[...path]/+page.svelte -->
<script>
  import { ExpImage, RichText } from '@exponentialcms/sveltekit/components';
  let { data } = $props();
</script>

<h1>{data.page?.name}</h1>
<ExpImage image={data.page?.image} alias="i1200" srcSetAliases={['i480', 'i1200']} sizes="100vw" loading="eager" />
<RichText xml={data.page?.body?.xml} links={data.page?.body?.links} headingOffset={1} />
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
Preview tokens come from the mutation `createPreviewToken` (`@exponentialcms/write`).

## Features

- **Queries in load functions** with `exponentialQuery()`: SvelteKit's `event.fetch`, never the visitor's cookies, the
  client's typed errors and retries.
- **One cache-tag header per page** from every query of server and universal loads (`exponentialHandle()`,
  `exponentialHandleFetch()`): `Cache-Tag`, `Surrogate-Key` or any header, with a tag limit.
- **The webhook route** (`exponentialWebhookHandler()`): verifies Exponential's signature, drops repeated deliveries,
  purges the tags of each event.
- **Draft previews** (`exponentialPreviewHandler()`, `exponentialPreviewExitHandler()`, `previewTokenOf()`): a checked
  token in an `HttpOnly` cookie, redirects to this site only, previewed pages kept out of shared caches, an exit route.
- **Components** (`@exponentialcms/sveltekit/components`): `RichText` renders a rich text field as Svelte elements
  (no `{@html}`, unsafe links dropped, snippets for links, embeds and custom tags); `ExpImage` renders an image alias
  with width, height, `srcset`, `sizes` and lazy loading.
- **No dependency on `@sveltejs/kit`**: structural types that accept SvelteKit 2's own.

## API reference

Every export with its signature and an example: **[docs/api-reference.md](docs/api-reference.md)** (generated from
TSDoc by `npm run docs:api`). The main ones:

| Export | Entry | What it does |
|---|---|---|
| `exponentialQuery()` | `@exponentialcms/sveltekit` | a query in a load function, with `event.fetch` and the page's purge tags |
| `exponentialHandle()`, `exponentialHandleFetch()` | `@exponentialcms/sveltekit` | the hooks that write the purge tags of a page in one header |
| `exponentialWebhookHandler()` | `@exponentialcms/sveltekit` | the webhook route that purges changed content |
| `exponentialPreviewHandler()`, `exponentialPreviewExitHandler()`, `previewTokenOf()` | `@exponentialcms/sveltekit` | draft previews |
| `RichText` | `@exponentialcms/sveltekit/components` | a rich text field as Svelte elements ([docs/components.md](docs/components.md)) |
| `ExpImage` | `@exponentialcms/sveltekit/components` | an `<img>` of an image alias with `srcset` and lazy loading |

## Configuration

Every option with an example: [docs/configuration.md](docs/configuration.md). The ones you set most:

| Option | Of | Type | Default | Description |
|---|---|---|---|---|
| `header` | `exponentialHandle()` | `string` | `Cache-Tag` | The response header of the purge tags (`Surrogate-Key` for Fastly). |
| `separator` | `exponentialHandle()` | `string` | `' '` for `Surrogate-Key`, else `','` | Joins the tags. |
| `maxTags` | `exponentialHandle()` | `number` | `500` | Above it the page names only `ez-all`. |
| `tagPrefix` | `exponentialHandle()`, `exponentialWebhookHandler()` | `string` | `''` | Prefixes every tag (several sites on one CDN). |
| `previewCookie` | `exponentialHandle()` | `string` | `exp_preview` | A page rendered with it is made private. |
| `secret` | `exponentialWebhookHandler()` | `string` | (required) | The webhook signing secret. |
| `invalidate` | `exponentialWebhookHandler()` | `(tags) => void \| Promise<void>` | (required) | Purges the tags in your CDN or cache. |
| `client` | `exponentialPreviewHandler()` | `ExponentialClient` | (required) | Checks the preview token with the site. |
| `maxAgeSeconds` | `exponentialPreviewHandler()` | `number` | `600` | The lifetime of the preview cookie. |
| `cookieName` | preview routes | `string` | `exp_preview` | The preview cookie. |
| `headingOffset` | `RichText` | `number` | `0` | Added to each heading level, clamped to `h1`..`h6`. |
| `loading` | `ExpImage` | `'lazy' \| 'eager'` | `'lazy'` | Lazy loading of the image. |

## Errors

The package defines no error classes of its own. Details: [docs/errors-and-retries.md](docs/errors-and-retries.md).

| Error or answer | When |
|---|---|
| the client's errors (`ExponentialGraphQLError`, `ExponentialHttpError`, `ExponentialNetworkError`, ...) | thrown by `exponentialQuery()` when the query fails; catch them in the load and answer with SvelteKit's `error()` |
| `TypeError` | at start-up, for a bad option: an empty webhook `secret`, a `maxTags` that is not a positive integer, a bad `tagPrefix`, `cookieName`, `path` or `maxAgeSeconds` |
| 401 | the webhook route: a forged or stale signature; the preview route: the site refuses the token |
| 503 | the preview route: the site cannot be asked |
| 405 | the preview routes: a method other than GET or HEAD |
| 413, 500 | the webhook route: a body over `maxBodyBytes`; your `invalidate` threw (the site retries) |

The components throw nothing: a missing alias or an unsafe address renders nothing (`ExpImage`) or the text without a
link (`RichText`).

## Runtime compatibility

| Runtime | Supported | Tested in CI |
|---|---|---|
| Node.js 20, 22, 24 | yes | yes (every push, package-ci) |
| SvelteKit 2.x | yes | type shapes yes (`test/kit-types.test.ts`); a running app: not tested in CI |
| Svelte 5 (components) | `^5.0.0` | yes: the components are compiled with Svelte 5.60 and rendered with `svelte/server` in the unit tests |
| Adapters: node, vercel, netlify, cloudflare, static | yes | not tested in CI (the package uses standard Web APIs only: `Request`, `Response`, `fetch`, Web Crypto) |
| Browsers (components after hydration) | yes | not tested in CI (plain elements and attributes, no browser API) |
| Bun, Deno, Cloudflare Workers (workerd) | expected | not tested in CI (standard Web APIs only) |
| Exponential | 6.0.15 or later (main), GraphQL API on | through the client's contract tests; `links` of rich text needs 6.0.15 |

## Security

- **Keys stay on the server.** A read key or any other credential of the client belongs in a server-only module
  (`$lib/server`, `$env/dynamic/private`) and in server loads; never put it in a universal load or a component, which
  run in the browser too. Public content needs no key. See [docs/authentication.md](docs/authentication.md).
- **No visitor cookies to the API.** `exponentialQuery()` sends `credentials: 'omit'`, so a cached page never depends
  on who asked.
- **Webhooks are signed.** The route checks `X-Exponential-Signature` before purging; keep the secret in
  `$env/dynamic/private`.
- **Previews stay private.** The preview token lives in an `HttpOnly` cookie, redirects go to paths of this site only,
  and a page rendered with it gets `private, no-store` and no purge tags.
- **Rich text without `{@html}`.** `RichText` builds elements from the parsed tree; link and image addresses keep a
  safe scheme only, `_blank` links get `rel="noopener noreferrer"`. Safe in the browser bundle.

More: [docs/security.md](docs/security.md).

## Related packages

| Package | Use it for |
|---|---|
| [`@exponentialcms/client`](https://github.com/se7enxweb/exponentialcms-client) | the client (required) |
| [`@exponentialcms/richtext`](https://github.com/se7enxweb/exponentialcms-richtext) | the rich text parser of `RichText`; `toHtml()`, `toText()`, `toMarkdown()` |
| [`@exponentialcms/query`](https://github.com/se7enxweb/exponentialcms-query) | typed query builders for `node`, `children`, `search` |
| [`@exponentialcms/write`](https://github.com/se7enxweb/exponentialcms-write) | mutations, preview tokens |
| [`@exponentialcms/codegen`](https://github.com/se7enxweb/exponentialcms-codegen) | types generated from the site's classes |
| [`@exponentialcms/react`](https://github.com/se7enxweb/exponentialcms-react), [`@exponentialcms/vue`](https://github.com/se7enxweb/exponentialcms-vue) | the same `RichText` and `ExpImage` for React and Vue |

## Documentation

Start at **[docs/README.md](docs/README.md)**: reading paths for beginners, framework developers, operations and
maintainers.

| | |
|---|---|
| [Getting started](docs/getting-started.md) | install to tags, purges and previews |
| [Configuration](docs/configuration.md) | every option, with type, default and example |
| [Components](docs/components.md) | `RichText` and `ExpImage` |
| [Hooks and loads](docs/hooks-and-loads.md), [Revalidation](docs/revalidation.md), [Previews](docs/previews.md) | deep dives |
| [Caching](docs/caching.md), [SSR, prerendering, adapters](docs/rendering-ssr-ssg-edge.md) | deployment |
| [Authentication](docs/authentication.md), [Errors](docs/errors-and-retries.md), [Security](docs/security.md), [Performance](docs/performance.md) | operations |
| [Testing](docs/testing.md), [Troubleshooting](docs/troubleshooting.md), [FAQ](docs/faq.md) | help |
| [API reference](docs/api-reference.md) | every export, generated from the source |
| [Exponential background](docs/exponential-background.md), [Glossary](docs/glossary.md), [Upgrading](docs/upgrading.md), [Maintainers](docs/maintainers.md) | reference |
| [Examples](examples/README.md) | 8 runnable programs |

The Exponential documentation: [doc.exponential.earth](https://doc.exponential.earth/); the server:
[github.com/se7enxweb/exponential](https://github.com/se7enxweb/exponential).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Locally:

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
