# Getting started

**What this is.** A step-by-step first hour with `@exponentialcms/sveltekit`: a SvelteKit app that reads pages from
Exponential in load functions, tags every page for your CDN, purges exactly the changed pages through a webhook, and
shows editors their drafts. **When to use it.** You have a SvelteKit 2 app (or are about to make one) and an
Exponential 6 site with the GraphQL API on.

Quick example, the three files of the smallest integration:

```ts
// src/lib/exponential.ts
import { createClient } from '@exponentialcms/client';
export const client = createClient({ url: 'https://www.example.com', siteaccess: 'site' });
```

```ts
// src/hooks.server.ts
import type { Handle } from '@sveltejs/kit';
import { exponentialHandle } from '@exponentialcms/sveltekit';
export const handle: Handle = exponentialHandle();
```

```ts
// src/routes/[...path]/+page.server.ts
import { error, type RequestEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent<{ path: string }>) {
  const data = await exponentialQuery<{ node: { name: string } | null }>(
    event, client, 'query Page($alias: String!) { node(urlAlias: $alias) { name } }', { alias: event.params.path },
  );
  if (!data.node) error(404, 'Not found');
  return { page: data.node };
}
```

## Before you start

| You need | Check |
|---|---|
| Node.js 20 or later | `node --version` |
| SvelteKit 2 | `npm ls @sveltejs/kit` |
| an Exponential 6 site with the GraphQL API on in a siteaccess | `curl -s https://<host>/api/graphql -H 'Content-Type: application/json' -d '{"query":"{siteaccess{name}}"}'` |
| (for revalidation) a webhook end point on the site, and its signing secret | `./console exp:graphql:webhooks` on the site |

## Step 1: install

```bash
npm install @exponentialcms/client @exponentialcms/sveltekit
```

`@exponentialcms/client` is a peer dependency: you create the client, this package uses it. More package managers:
[installation.md](installation.md).

## Step 2: one client for the app

Put the client in `src/lib/exponential.ts` (import it as `$lib/exponential`). It holds no per-request state, so one
module-level client is right. Use environment variables for the address if it differs per environment:

```ts
import { createClient } from '@exponentialcms/client';
import { env } from '$env/dynamic/private';

export const client = createClient({ url: env['EXPONENTIAL_URL'] ?? 'https://www.example.com', siteaccess: 'site' });
```

`$env/dynamic/private` keeps the value on the server. A client used in universal loads runs in the browser too, so it
must not hold a key; see [authentication.md](authentication.md).

## Step 3: the hooks

```ts
// src/hooks.server.ts
import type { Handle, HandleFetch } from '@sveltejs/kit';
import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';

export const handle: Handle = exponentialHandle();            // writes Cache-Tag on each page
export const handleFetch: HandleFetch = exponentialHandleFetch(); // collects the tags of universal loads too
```

Annotate them with SvelteKit's `Handle` and `HandleFetch`: the package's hooks are generic over the event type and
take SvelteKit's from the annotation.

## Step 4: query in a load

Server loads (`+page.server.ts`) and universal loads (`+page.ts`) both use `exponentialQuery(event, client, query,
variables)`. It sends the query with `event.fetch`, never with the visitor's cookies, and returns the data:

```ts
// src/routes/news/+page.ts (universal)
import type { LoadEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

const NEWS = 'query News { children(parentId: 2, classes: ["ng_article"], sortField: PUBLISHED, sortOrder: DESC, limit: 10) { nodes { name urlAlias } } }';

export async function load(event: LoadEvent) {
  const data = await exponentialQuery<{ children: { nodes: { name: string; urlAlias: string | null }[] } }>(event, client, NEWS);
  return { items: data.children.nodes };
}
```

## Step 5: look at the headers

Run the app and request a page:

```bash
curl -sI http://localhost:5173/news | grep -i cache-tag
# Cache-Tag: ez-all,pl2,c312,l868,...
```

Every page now names what it shows. A CDN that purges by tag (Cloudflare, Fastly, Akamai, Netlify) can drop exactly
these pages when content changes. Which header, and how many tags: [configuration.md](configuration.md).

## Step 6: purge on change

```ts
// src/routes/api/revalidate/+server.ts
import { env } from '$env/dynamic/private';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: (tags) => cdn.purgeTags(tags),
});
```

On the site:

```bash
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --apply
```

The secret is printed once; put it into the app's environment. Details: [revalidation.md](revalidation.md).

## Step 7: draft previews

```ts
// src/routes/api/preview/+server.ts
import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';
export const GET = exponentialPreviewHandler({ client });
```

In the page's server load, read the draft while the cookie is there:

```ts
import type { RequestEvent } from '@sveltejs/kit';
import { exponentialQuery, previewTokenOf } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent) {
  const token = previewTokenOf(event);
  if (token) return client.request('query Draft($token: String!) { preview(token: $token) { name } }', { token });
  return exponentialQuery(event, client, '{ node(urlAlias: "news") { name } }');
}
```

The handle hook sees the cookie and makes the page `private, no-store`. Details: [previews.md](previews.md).

## Where next

| You want to | Read |
|---|---|
| understand the hooks and loads exactly | [hooks-and-loads.md](hooks-and-loads.md) |
| choose a CDN header, tag limits | [configuration.md](configuration.md), [caching.md](caching.md) |
| deploy to Node, Vercel, Cloudflare, Netlify, or prerender | [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) |
| test without a site | [testing.md](testing.md) |
| every export | [api-reference.md](api-reference.md) |
| runnable programs | [examples/](../examples/README.md) |
