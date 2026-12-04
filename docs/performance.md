# Performance

**What this is.** What the package costs, what makes a SvelteKit site on Exponential fast, and the numbers to watch.
**When to use it.** Pages feel slow, the CMS is under load, or you plan capacity.

Quick example, independent queries of a load in parallel:

```ts
import type { RequestEvent } from '@sveltejs/kit';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent) {
  const [page, menu] = await Promise.all([
    exponentialQuery(event, client, '{ node(urlAlias: "about") { name } }'),
    exponentialQuery(event, client, '{ children(parentId: 2) { nodes { name urlAlias } } }'),
  ]);
  return { page, menu };
}
```

## The package's own cost

Per request: one `Set`, one header joined from its contents, one wrapper around `event.fetch`, `client.with()` per
query (a few object copies). No parsing beyond the client's. It is negligible next to one API round trip.

## What matters

1. **Cache pages at the CDN** with a long `s-maxage` and webhook purges. A page served by the CDN costs neither your
   app nor the CMS. This is the reason the package exists.
2. **One query per page where you can.** Aliases and fragments let one request fetch the page, its menu and footer;
   the server batches loading.
3. **Parallel queries** with `Promise.all` when they are independent.
4. **Ask only for what you show**; leave out `totalCount` unless displayed.
5. **Keep pages under `maxTags`**: a page with more tags is tagged `ez-all` and purged by every change.
6. **Universal loads** reuse the server's answers during hydration (serialized responses), so the first render does
   not fetch twice.

## Rate limits

Every query from your SvelteKit server counts against your server's IP address on the site (`RateLimitAnonymous`, 120
per minute by default, for anonymous clients). A busy uncached app reaches it. Cache at the CDN, or use a key for the
server (its own limit: 600 per minute), or ask for a higher limit for your address.

## The tag header

500 tags (the default `maxTags`) of Exponential's kind take about 3 KB. CDNs read 16 KB (Cloudflare, Fastly); Akamai
limits single tags to 128 characters, which Exponential's tags never reach.

## Purge cost

A content change purges the object's tags, its locations and their parents: a handful of tags per event. CDNs purge by
tag in seconds. Batch `invalidate` calls if your CDN limits tags per request (Cloudflare: 30 per call; see
[revalidation.md](revalidation.md#purge-functions)).

## Measuring

Add client middleware for timings (`onResponse` gets `durationMs` and `X-GraphQL-Cache`), and watch the CDN hit ratio
of your pages. A falling hit ratio after a deploy usually means a page now collects many more tags (more purges), or
lost its `Cache-Control`.
