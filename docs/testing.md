# Testing

**What this is.** How to test SvelteKit code that uses this package without a running site and without SvelteKit:
the hooks, loads, the webhook route and the preview route as plain functions, a mock site, and SvelteKit-shaped
events. **When to use it.** Unit tests and CI.

Quick example, a load tested with a stand-in event:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, type FetchLike } from '@exponentialcms/client';
import { cacheTagsOf, exponentialQuery, TAGS_LOCAL } from '@exponentialcms/sveltekit';

const site: FetchLike = async () =>
  new Response(JSON.stringify({ data: { node: { name: 'About' } } }), { headers: { 'Content-Type': 'application/json', 'X-Exponential-Cache-Tags': 'ez-all c58 l60' } });

test('the about page', async () => {
  const event = { fetch: site, locals: { [TAGS_LOCAL]: new Set<string>() } };
  const data = await exponentialQuery(event, createClient({ url: 'https://test.invalid' }), '{ node(urlAlias: "about") { name } }');
  assert.deepEqual(data, { node: { name: 'About' } });
  assert.deepEqual(cacheTagsOf(event), ['ez-all', 'c58', 'l60']);
});
```

## Why this works without SvelteKit

Every function takes structural types (`QueryEventLike`, `HandleEventLike`, `RequestHandlerLike`), the smallest
shapes they read. A test passes plain objects with those properties; SvelteKit passes its real events.

## The pieces in this repository

| File | Use |
|---|---|
| `examples/_mock/site.ts` | a mock site: a fetch that answers by operation name with the headers of a real site (cache tags, request id, schema hash), errors, SSE |
| `examples/_mock/kit.ts` | a stand-in of SvelteKit's request pipeline: `handle` -> `resolve` -> load -> `event.fetch` -> `handleFetch` -> site; `routeEvent()` for `+server.ts` handlers |
| `test/kit-types.test.ts` | a compile-time check against SvelteKit 2's own type shapes |

Copy the two `_mock` files into your tests.

## Testing the handle hook

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exponentialHandle, TAGS_LOCAL } from '@exponentialcms/sveltekit';

test('the page names its tags', async () => {
  const handle = exponentialHandle();
  const response = await handle({
    event: { locals: {}, request: new Request('https://www.example.com/'), cookies: { get: () => undefined } },
    resolve: async (event) => {
      ((event.locals as Record<string, unknown>)[TAGS_LOCAL] as Set<string>).add('c1');
      return new Response('<html></html>');
    },
  });
  assert.equal(response.headers.get('Cache-Tag'), 'c1');
});
```

## Testing the routes

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signWebhook } from '@exponentialcms/client';
import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';

test('a signed event purges its tags', async () => {
  const purged: string[] = [];
  const POST = exponentialWebhookHandler({ secret: 's', invalidate: (tags) => void purged.push(...tags) });
  const body = JSON.stringify({ data: { contentEvent: { id: '1', time: 't', event: 'publish', objectId: 5 } }, extensions: {} });
  const ts = String(Math.floor(Date.now() / 1000));
  const req = new Request('https://x/api/revalidate', { method: 'POST', body, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook('s', ts, body) } });
  assert.equal((await POST({ request: req, url: new URL(req.url) })).status, 204);
  assert.deepEqual(purged, ['c5']);
});
```

Test the refusals too: a wrong secret (401), an old timestamp, a GET (405), the same delivery twice (200).

## End-to-end

For a real SvelteKit run, start the app (`vite preview`) against a test site or `@exponentialcms/mock` and request
pages with `fetch`: assert the tag header, the 404 of a missing alias, and the private headers with the preview
cookie. Never point tests at a production site.

## Limits of the stand-ins

The kit stand-in runs one load per request, does not stream, does not serialize responses for hydration, and rethrows
errors instead of rendering an error page. The mock site does not validate queries against a schema.
