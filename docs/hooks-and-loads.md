# Hooks and loads (deep dive)

**What this is.** Exactly what `exponentialHandle()`, `exponentialHandleFetch()` and `exponentialQuery()` do on each
request, in which order, with server loads, universal loads, layouts, streaming and errors. **When to use it.** When
the cache tags of a page are not what you expect, or before you combine these hooks with your own.

Quick example, the full set-up:

```ts
// src/hooks.server.ts
import type { Handle, HandleFetch } from '@sveltejs/kit';
import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';

export const handle: Handle = exponentialHandle();
export const handleFetch: HandleFetch = exponentialHandleFetch();
```

## One request, step by step

```text
request ──> handle (exponentialHandle)
              │ 1. locals.exponentialCacheTags = new Set()
              │ 2. resolve(event, { filterSerializedResponseHeaders })
              │      ├─ +layout.server.ts load ─ exponentialQuery ─> event.fetch ─> API ─> tags into the set
              │      ├─ +page.server.ts load   ─ exponentialQuery ─> event.fetch ─> API ─> tags into the set
              │      └─ +page.ts load (universal) ─ exponentialQuery ─> event.fetch
              │                                      └─> handleFetch (exponentialHandleFetch) ─> API ─> tags into the set
              │ 3. page rendered
              │ 4. preview cookie?  yes: private, no-store, no tag header
              │                     no:  tags? header not set yet? -> <header>: tags (or ez-all above maxTags)
              v
response
```

1. **Start.** The handle hook puts a new `Set` into `event.locals.exponentialCacheTags` (`TAGS_LOCAL`).
2. **Resolve.** It calls SvelteKit's `resolve()` with a `filterSerializedResponseHeaders` that allows the API's headers
   (`isApiHeader()`) and yours.
3. **Collect.** Every `exponentialQuery()` in a server load adds the answer's tags to the set directly; every API
   answer a universal load fetches on the server passes `handleFetch`, which adds its tags.
4. **Write.** After the page is rendered, the hook writes the tags in one header: `setHeaders()` allows a header only
   once, so loads cannot each set it.

## Server loads and universal loads

| | Server load (`+page.server.ts`) | Universal load (`+page.ts`) |
|---|---|---|
| runs | on the server only | on the server for the first render, in the browser after |
| event | `RequestEvent`, with `locals` and `cookies` | `LoadEvent`, without `locals` |
| tags collected by | `exponentialQuery()` itself | `exponentialHandleFetch()` (server side only) |
| may hold a key | yes (the client stays on the server) | no: the same code runs in the browser |
| preview token | `previewTokenOf(event)` | not available (no cookies); load the draft in a server load |
| after hydration | data is sent to the browser | the load runs again in the browser, using the serialized answers of the first render |

You need `exponentialHandleFetch()` only if you query in universal loads. Without it, their tags are missing from the
page header (the page then cannot be purged when that content changes).

## The browser side of universal loads

On the first render, SvelteKit records the responses of `event.fetch` and embeds them in the HTML. When the load runs
again in the browser during hydration, it gets those responses instead of fetching again, with only the headers
`filterSerializedResponseHeaders` allowed. The handle hook allows the API's own headers, so the client still reads
cache tags, the schema hash, the request id and rate limits there. Navigations after hydration fetch from the browser
for real: the site then needs CORS for your origin (see [exponential-background.md](exponential-background.md#cors-for-browsers-on-another-host)).

## Layouts

Layout loads run in the same request as the page load, so their tags join the same set: a page's header names its
menu and footer content too. A change to the menu content purges every page that shows it, which is correct.

## Several queries, in parallel

The set is shared, so `Promise.all` of several `exponentialQuery()` calls is fine. Order does not matter; duplicates
are dropped.

## What is not collected

- queries with `client.request()` directly (not `exponentialQuery()`) in a server load, unless they pass `handleFetch`
  (they do not: the client's own `fetch` does not go through SvelteKit); use `exponentialQuery()`, or
  `client.with({ fetch: event.fetch })` so `handleFetch` sees them;
- queries in `+server.ts` routes: the hook still writes the tags it collected on the route's response, but only for
  `exponentialQuery()` calls with that route's event;
- queries in the browser after hydration (they have no page response to tag).

## Errors and error pages

`exponentialQuery()` throws the client's errors. SvelteKit turns an exception (or `error()`) into its error page, and
`resolve()` returns that page as a normal response: the handle hook then writes the tags collected before the error
on it, whatever the status. That is harmless for purging; give error pages a short `Cache-Control` if your CDN keeps
them. See [errors-and-retries.md](errors-and-retries.md).

## Streaming

A server load may return promises that SvelteKit streams after the first bytes. The handle hook writes its header
after `resolve()` returns, which is when the headers are sent: queries in streamed promises that finish later are
**not** in the header. Await the queries whose content must purge the page.

## Combining with your own hooks

```ts
import type { Handle } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { exponentialHandle } from '@exponentialcms/sveltekit';

const security: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  response.headers.set('X-Frame-Options', 'DENY');
  return response;
};

export const handle: Handle = sequence(exponentialHandle(), security);
```

Order: put `exponentialHandle()` first, so the tag set exists before any later hook's loads run. Pass your own
`filterSerializedResponseHeaders` to `exponentialHandle()` (its option of that name), not to a later hook's
`resolve()` call: then one function decides, and you do not depend on how `sequence()` combines resolve options.

`handleFetch` chains through its `next` parameter:

```ts
import type { HandleFetch } from '@sveltejs/kit';
import { exponentialHandleFetch } from '@exponentialcms/sveltekit';

export const handleFetch: HandleFetch = exponentialHandleFetch(async ({ request, fetch }) => {
  // the CMS on an internal address from the server
  const internal = request.url.replace('https://cms.example.com/', 'http://cms.internal/');
  return fetch(internal === request.url ? request : new Request(internal, request));
});
```

## Immutable responses

Some responses have immutable headers (a `fetch` answer returned as it is, `Response.redirect()`). The hook then
returns a copy with the header set. The copy keeps status, headers and body.

## Tag format

Only tags of lower-case letters and dashes followed by digits (`ez-all`, `c312`, `pl556`) are taken from headers by
`exponentialHandleFetch()`; `exponentialQuery()` takes the client's parsed `cacheTags`, which follow the same rule.
Nothing else reaches your header.
