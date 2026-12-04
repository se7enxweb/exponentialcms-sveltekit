# SSR, prerendering, adapters and the edge

**What this is.** How the package behaves with each way a SvelteKit app renders and deploys: server-side rendering,
prerendering, client-side navigation, and the adapters for Node, Vercel, Netlify and Cloudflare. **When to use it.**
Choosing a rendering mode for Exponential content, or deploying.

Quick example, a page that is server-rendered and cached by the CDN:

```ts
// src/routes/news/+page.server.ts
import type { RequestEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent) {
  event.setHeaders({ 'Cache-Control': 'public, max-age=0, s-maxage=600' });
  return exponentialQuery(event, client, '{ children(parentId: 2, limit: 10) { nodes { name urlAlias } } }');
}
```

## Server-side rendering

The default and the mode this package is built for: each request runs the hooks and loads on the server, the page
gets its tag header, a CDN keeps it until a webhook purges it. Set `s-maxage` (or a CDN-specific header) as long as
you like; correctness comes from the purge, freshness after a missed purge from the lifetime.

## Client-side navigation

After the first page, SvelteKit navigates in the browser:

- **server loads** are fetched from your app as `__data.json` requests; they run on the server, so queries and tags
  work as on the first render. Those data responses are not tagged by the hook unless they collected tags: they did
  (the same loads ran), so `__data.json` answers carry the header too and a CDN can cache and purge them like pages.
- **universal loads** run in the browser and query the site **directly**: the site needs CORS for your origin, and
  those answers have no page to tag.

## Prerendering

`export const prerender = true` builds the page at build time:

- the loads run during `vite build`, with the hooks, so queries work and must reach the site from the build machine;
- the tag header is written on the build's response but is not part of a static file: a static host serves no tags;
- content changes need a **rebuild**: point the webhook at a route that triggers your host's build hook after
  verifying the signature (never expose a build hook unsigned):

```ts
// src/routes/api/rebuild/+server.ts (on a server deployment that stays dynamic)
import { env } from '$env/dynamic/private';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: async () => {
    const response = await fetch(env['BUILD_HOOK_URL'] ?? 'https://build.invalid', { method: 'POST' });
    if (!response.ok) throw new Error(`build hook failed: ${response.status}`);
  },
});
```

- a preview cookie means nothing on a static page; previews need a dynamic route (`prerender = false` for the routes
  editors preview).

## Adapters

| Adapter | Works | Notes |
|---|---|---|
| `adapter-node` | yes | the webhook route's duplicate memory lives as long as the process; put a CDN or a caching proxy in front for tags to matter |
| `adapter-vercel` | yes (not tested in CI) | serverless functions start fresh, so duplicate deliveries are processed again (harmless for purges); check Vercel's support for tag purges |
| `adapter-netlify` | yes (not tested in CI) | `header: 'Netlify-Cache-Tag'`; purge with Netlify's `purgeCache({ tags })` in `invalidate` |
| `adapter-cloudflare` | yes (not tested in CI) | `Cache-Tag` is the default header; keep the secret in the Worker's environment (`platform.env` or `$env/dynamic/private`) |
| `adapter-static` | the loads at build time only | no hooks at run time, no webhook route, no previews: rebuild on change |

The package uses only `fetch`, `Request`, `Response` and `Headers`, so it runs on every adapter's runtime, edge
runtimes included. Web Crypto (for webhook signatures) is there on all of them.

## Edge runtimes

On Cloudflare Workers and Vercel's edge runtime, everything works as on Node. Two differences matter:

- isolates are short-lived: per-process state (the webhook route's duplicate memory) does not survive;
- `$env/dynamic/private` is the way to read secrets; do not read `process.env` directly.

## Choosing

| Content | Choose |
|---|---|
| changes rarely, many pages, no previews | prerender, rebuild on webhook |
| changes often, must be fresh in seconds | SSR + CDN tags + webhook purges |
| drafts for editors | SSR (dynamic) routes for previewed pages |
| per-visitor content | SSR with the visitor's token and private headers |
