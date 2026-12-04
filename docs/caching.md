# Caching

**What this is.** How pages of a SvelteKit app built with this package are cached and purged: the tag header, CDN
choices, the tag limit, drafts, error pages and what is not handled for you. **When to use it.** Putting a CDN in
front of the app.

Quick example, a cacheable page:

```ts
// src/routes/[...path]/+page.server.ts
import type { RequestEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent<{ path: string }>) {
  event.setHeaders({ 'Cache-Control': 'public, max-age=0, s-maxage=3600' }); // the CDN keeps it an hour, or until purged
  return exponentialQuery(event, client, 'query P($a: String!) { node(urlAlias: $a) { name } }', { a: event.params.path });
}
```

## The model

| Piece | Does |
|---|---|
| your load | sets `Cache-Control` (`event.setHeaders`) |
| `exponentialHandle()` | sets the tag header from every query of the page |
| the CDN | keeps the page under its tags |
| `exponentialWebhookHandler()` | purges the tags of each content event |

The package never sets `Cache-Control` on a published page: you choose how long a page may live. It sets it only for
drafts (`private, no-store`).

## Choosing the header

| CDN | Option | Notes |
|---|---|---|
| Cloudflare | default (`Cache-Tag`, commas) | purge by tag: API `purge_cache` with `tags` |
| Fastly | `header: 'Surrogate-Key'` (spaces) | purge by surrogate key |
| Akamai | `header: 'Edge-Cache-Tag'` | tags of at most 128 characters (Exponential's tags are short) |
| Netlify | `header: 'Netlify-Cache-Tag'` | `purgeCache({ tags })` |
| Vercel | your own cache, or the header your Vercel plan documents | check Vercel's current documentation for purge by tag |
| Varnish with xkey | `header: 'xkey', separator: ' '` | ban/purge by xkey |
| your own cache | any header you read | |

## The tag limit

A page with more than `maxTags` (500) tags names only `ez-all`. Every content change purges `ez-all`, so such pages are
always correct but purged often. Large listing pages are the usual cause: tags grow with the items. Lower the page
size, or accept `ez-all` for them.

The header length is not checked: 500 tags of Exponential's kind (`c312`, `pl556`) take about 3 KB, well within every
CDN's limit (Cloudflare and Fastly read 16 KB). If you raise `maxTags` far above 500, keep the header under your CDN's
limit yourself; the client's `cdnCacheTagHeaders()` checks it if you write the header with it.

## What the hook does not check

The hook writes tags on any response with collected tags, whatever:

| Response | Tagged? | Risk | Do |
|---|---|---|---|
| `Cache-Control: private` or `no-store` | yes | none: a CDN does not keep it | nothing |
| a `Set-Cookie` header | yes | a CDN that keeps it would serve one visitor's cookie | do not set cookies on cacheable pages, or set `private` |
| an error page (404, 500) | yes | error pages are purged with their content: harmless | short `Cache-Control` on errors |
| a draft (preview cookie) | **no**: private, no-store | | |

The client's `applyCacheTags()` (newer client versions) refuses to tag private and cookie-setting answers; write the
header yourself with it if you need that strictness.

## Drafts

With the preview cookie, the response gets `Cache-Control: private, no-store` and the tag header is deleted. Other
CDN headers your app sets (`CDN-Cache-Control`, `Surrogate-Control`) are **not** removed, and no `Vary: Cookie` is
added: if your app sets such headers, do not set them on previews. See [previews.md](previews.md).

## Prefixes

The hook writes tags without a prefix. Several sites in one CDN zone need prefixed tags; the hook cannot do that today.
Write the header yourself from `cacheTagsOf(event)` in a later hook, with the client's `cdnCacheTagHeaders(tags, cdn,
prefix)`, and set the same `tagPrefix` on the webhook route.

## Searches and lists

`children` lists are tagged `pl<parent>`, so a new child purges the listing. A `search` is tagged `dq`, which no event
names: purge `dq` yourself on every event (in `invalidate`) or give search pages a short lifetime.

```ts
import { env } from '$env/dynamic/private';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: (tags) => cdn.purgeTags([...tags, 'dq']),
});
```

## The server's own cache

Exponential keeps answers of persisted queries in its response cache. `exponentialQuery()` sends ad-hoc queries
(POST), which the server does not cache; your CDN does the caching for pages. To use persisted queries in a load, call
`client.with({ fetch: event.fetch }).persisted(id, variables)` and add its `cacheTags` to the set
(`event.locals[TAGS_LOCAL]`) yourself.
