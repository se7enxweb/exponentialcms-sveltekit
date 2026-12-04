# Revalidation: the webhook route (deep dive)

**What this is.** How the webhook route turns Exponential's content events into purges of exactly the pages that show
the changed content: set-up on the site, the route, the purge function for each CDN, delivery guarantees and limits.
**When to use it.** Your pages are cached by a CDN (or your own cache) and must update when editors publish.

Quick example:

```ts
// src/routes/api/revalidate/+server.ts
import { env } from '$env/dynamic/private';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: (tags) => cdn.purgeTags(tags),
});
```

## How the pieces fit

1. Each page names the tags of what it shows (`Cache-Tag: ez-all,c312,l868,pl556`), through `exponentialHandle()`.
2. The CDN keeps the page and remembers its tags.
3. An editor publishes object 312 (at node 868, below 556). Exponential writes the event to its journal and sends a
   signed webhook.
4. The route verifies it and calls `invalidate(['c312', 'l868', 'pl556', 'l556', 'p556', 'dq'])`.
5. Your `invalidate` asks the CDN to purge those tags. Pages that show object 312, or list the children of 556, go.

## Set-up on the site

```bash
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --apply
./console exp:graphql:webhooks --test=front --apply   # a ping
```

Copy the signing secret it prints once into `EXPONENTIAL_WEBHOOK_SECRET` (`$env/dynamic/private`). The end point must
send `Payload=event` (the default).

## What the route does

`exponentialWebhookHandler(options)` is `createWebhookReceiver(options)` of `@exponentialcms/client` as a
`+server.ts` `POST` handler:

| Step | Failure answer |
|---|---|
| only `POST` | 405 |
| read the body, at most `maxBodyBytes` (1 MiB), declared or streamed | 413 |
| verify `X-Exponential-Signature` over the raw bytes and `X-Exponential-Timestamp` (300 s) | 401 (`missing`, `stale_timestamp`, `bad_signature`) |
| parse the JSON and find `data.contentEvent` | 400 |
| drop a delivery id this process handled before | 200 `duplicate` |
| `tagsForEvent(event)` (`ez-all` for `clear` and for events without ids), `invalidate(tags, event)`, `onEvent` | a throw answers 500, and the site retries |
| done | 204 |

**Body limit and raw bytes.** The route is the receiver of the `@exponentialcms/client` your app installs (a peer
dependency). It reads at most `maxBodyBytes` (1 MiB; a larger body, declared or streamed, answers 413) and verifies
the signature over the bytes exactly as they arrived.

## Purge functions

Cloudflare (purge by tag needs an Enterprise zone, or the cache-tag purge of your plan):

```ts
import { env } from '$env/dynamic/private';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: async (tags) => {
    for (let i = 0; i < tags.length; i += 30) {
      const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${env['CF_ZONE'] ?? ''}/purge_cache`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env['CF_TOKEN'] ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: tags.slice(i, i + 30) }),
      });
      if (!response.ok) throw new Error(`purge failed: ${response.status}`); // 500: the site retries
    }
  },
});
```

Fastly (with `exponentialHandle({ header: 'Surrogate-Key' })`):

```ts
import { env } from '$env/dynamic/private';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

export const POST = exponentialWebhookHandler({
  secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
  invalidate: async (tags) => {
    const response = await fetch(`https://api.fastly.com/service/${env['FASTLY_SERVICE'] ?? ''}/purge`, {
      method: 'POST',
      headers: { 'Fastly-Key': env['FASTLY_TOKEN'] ?? '', 'Surrogate-Key': tags.join(' ') },
    });
    if (!response.ok) throw new Error(`purge failed: ${response.status}`);
  },
});
```

Your own in-memory or Redis cache keyed by tag works the same way: delete the entries that carry one of the tags.

## Guarantees and limits

- **At least once.** The site retries failed deliveries (30 s, doubling to an hour, 8 times). Purging is idempotent,
  so a repeat does no harm.
- **De-duplication is per server process**, in memory. Serverless functions (Vercel, Netlify, Cloudflare) start fresh
  often, so expect repeats; they are harmless for purging.
- **Prefixes on both sides.** Give `exponentialHandle({ tagPrefix })` and the route's `tagPrefix` the same value, or
  purges name tags the pages do not carry.
- **Searches.** A page built from `search` is tagged `dq`, and every event that changes content purges `dq`, so
  search pages are purged often: give them a cache lifetime that fits.
- **Signing secret rotation.** Set the new secret on the site (Setup > Secrets) and in the app's environment at the
  same time; deliveries in between answer 401 and are retried.
- **Static (prerendered) pages** are not purged by a CDN purge alone: they need a rebuild. See
  [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md#prerendering).
