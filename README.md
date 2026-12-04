# @exponentialcms/sveltekit

[![CI](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-sveltekit/actions/workflows/live.yml)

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

// src/hooks.server.ts
import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';
export const handle = exponentialHandle(); // the page gets Cache-Tag: ez-all,c312,l868
export const handleFetch = exponentialHandleFetch(); // the tags of universal loads (+page.ts) too

// src/routes/[...path]/+page.server.ts
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

const NODE = 'query ($alias: String!) { node(urlAlias: $alias) { id name } }';
export const load = async (event) => ({
  page: (await exponentialQuery(event, client, NODE, { alias: event.params.path })).node,
});
```

`exponentialQuery()` sends the request with `event.fetch`, so a query of a universal load runs once on the server
and is not repeated in the browser, and never with the visitor's cookies (`credentials: 'omit'`; an answer that
depended on them would be cached as public). In a server load it adds the purge tags of the answer to `event.locals`;
a universal load has no `locals`, so `exponentialHandleFetch()` collects the tags of every answer of the API there
(pass your own `handleFetch` to it to chain). The handle hook writes them on the response once, however many loads ran
(`setHeaders()` allows a header only once), and lets universal loads read the headers of the API
(`filterSerializedResponseHeaders`; chain your own with the option of that name). Options: `header` (`Cache-Tag`;
`Surrogate-Key` joins with spaces), `separator`, `maxTags` (500; above it only `ez-all`), `previewCookie`. A header
the page set itself is kept. A page rendered with the preview cookie gets `Cache-Control: private, no-store` and no
tags, so a shared cache never keeps a draft.

## Revalidation

```ts
// src/routes/api/revalidate/+server.ts
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';
import { env } from '$env/dynamic/private';

export const POST = exponentialWebhookHandler({
  secret: env.EXPONENTIAL_WEBHOOK_SECRET,
  invalidate: (tags) => cdn.purgeTags(tags), // your CDN or cache
});
```

The signature (`X-Exponential-Signature`) is checked before anything is purged; a forged or stale event answers 401.

## Draft previews

```ts
// src/routes/api/preview/+server.ts: /api/preview?token=<preview token>&to=/news/a
import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';
export const GET = exponentialPreviewHandler({ client });

// a load function
import { previewTokenOf } from '@exponentialcms/sveltekit';
const token = previewTokenOf(event); // the draft while the cookie is there
```

The route checks the token with the site, keeps it in an HttpOnly cookie and redirects to a path of this site only.
Preview tokens come from the mutation `createPreviewToken` (`@exponentialcms/write`). Rich text renders with
`@exponentialcms/richtext` (`toHtml()`) and Svelte's `{@html}`, which is safe for its output.

## License

GNU General Public License v2.0 or (at your option) any later version. Copyright (C) Exponential Foundation and 7x.
