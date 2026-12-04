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

## Answers that are never tagged

The hook never makes an answer more public than it is:

| Response | Tagged? | Why |
|---|---|---|
| `Cache-Control: private` or `no-store` | no | a CDN does not keep it; tags would only mislead |
| a `Set-Cookie` header | no | a CDN that kept it would hand one visitor's cookie to others |
| not 2xx (a redirect, 404, 500) | no | error pages and redirects stay out of tag purges |
| a draft (preview cookie) | no: made private | see [Drafts](#drafts) |
| a page that set the tag header itself | left as it is | your header wins |

## Drafts

With the preview cookie, the response is made private with the client's `makePrivate()`: `Cache-Control: private,
no-store`, no tag header, no CDN cache header (`CDN-Cache-Control`, `Cloudflare-CDN-Cache-Control`,
`Vercel-CDN-Cache-Control`, `Netlify-CDN-Cache-Control`, `Surrogate-Control`, `Edge-Control`, `X-Accel-Expires`), and
`Vary: Cookie`. See [previews.md](previews.md).

## Prefixes

Several sites in one CDN zone need prefixed tags. `exponentialHandle({ tagPrefix: 'blog-' })` puts the prefix in front
of every tag (letters, digits, `_ . -`; anything else throws `TypeError` when the hook is made). Set the same
`tagPrefix` on the webhook route, so purges name the same tags:

```ts
import { exponentialHandle, exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const handle = exponentialHandle({ tagPrefix: 'blog-' });
export const POST = exponentialWebhookHandler({ secret: 'the-secret', tagPrefix: 'blog-', invalidate: (tags) => console.log(tags) });
```

## Searches and lists

`children` lists are tagged `pl<parent>` (and `p<ancestor>` for deeper lists), so a new child purges the listing. A
`search` is tagged `dq`; the client's `tagsForEvent()` names `dq` for every event that changes content, so search
pages are purged with the webhook route as it is.

## The server's own cache

Exponential keeps answers of persisted queries in its response cache. `exponentialQuery()` sends ad-hoc queries
(POST), which the server does not cache; your CDN does the caching for pages. To use persisted queries in a load, call
`client.with({ fetch: event.fetch }).persisted(id, variables)` and add its `cacheTags` to the set
(`event.locals[TAGS_LOCAL]`) yourself.
