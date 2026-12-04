# Draft previews (deep dive)

**What this is.** How editors see unpublished drafts on the SvelteKit site: the preview token, the route that turns it
into a cookie, the load that reads the draft, how the page stays out of shared caches, and the limits of this
implementation. **When to use it.** Editors want to check a draft as the site renders it before publishing.

Quick example:

```ts
// src/routes/api/preview/+server.ts
import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export const GET = exponentialPreviewHandler({ client });
```

## The flow

1. **A token.** The mutation `createPreviewToken(id, version, language, ttl)` makes a signed, short-lived token for one
   version (default lifetime 3600 s). `@exponentialcms/write` has a typed call; an admin extension or a link in the
   editor's tooling can make it.
2. **Enter.** The editor opens `https://www.example.com/api/preview?token=<token>&to=/news/a`.
3. **Check.** The route asks the site `preview(token:)`. A token the site refuses answers 401.
4. **Cookie.** It sets `exp_preview=<token>; Path=/; HttpOnly; SameSite=Lax; Max-Age=600` (plus `Secure` on https) and
   redirects (307) to `to`, a path of this site only (`safeRedirectPath()`).
5. **Read.** Server loads read the token with `previewTokenOf(event)` and query `preview(token:)` instead of the
   published content.
6. **Private.** `exponentialHandle()` sees the cookie: `Cache-Control: private, no-store`, no tag header.

## The load

```ts
// src/routes/[...path]/+page.server.ts
import { error, type RequestEvent } from '@sveltejs/kit';
import { exponentialQuery, previewTokenOf } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

type Page = { name: string } | null;

export async function load(event: RequestEvent<{ path: string }>) {
  const token = previewTokenOf(event);
  if (token) {
    const draft = await client.request<{ preview: Page }>('query Draft($token: String!) { preview(token: $token) { name } }', { token });
    if (!draft.preview) error(410, 'This preview has expired');
    return { page: draft.preview, preview: true };
  }
  const data = await exponentialQuery<{ node: Page }>(event, client, 'query Page($alias: String!) { node(urlAlias: $alias) { name } }', { alias: event.params.path });
  if (!data.node) error(404, 'Not found');
  return { page: data.node, preview: false };
}
```

Read the draft with `client.request()`, not `exponentialQuery()`: a draft's tags are of no use (the page is private),
and the preview query needs no tags.

Universal loads (`+page.ts`) have no cookies; read drafts in server loads.

## Leaving the preview

The package has no exit route. A small one:

```ts
// src/routes/api/preview/exit/+server.ts
import type { RequestEvent } from '@sveltejs/kit';
import { PREVIEW_COOKIE, safeRedirectPath } from '@exponentialcms/sveltekit';

export function GET(event: RequestEvent): Response {
  return new Response(null, {
    status: 307,
    headers: {
      Location: safeRedirectPath(event.url.searchParams.get('to')),
      'Set-Cookie': `${PREVIEW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      'Cache-Control': 'no-store',
    },
  });
}
```

## Answers of the preview route

| Status | When |
|---|---|
| 307 | the site accepted the token |
| 400 | no `token`, or one with other characters than letters, digits, `_ . -` |
| 401 | the site answered `preview: null`, a GraphQL error, **or could not be asked at all** (see Limits) |

Every answer is `Cache-Control: no-store`.

## Options

| Option | Default | |
|---|---|---|
| `client` | (required) | an anonymous client is enough: the token is its own permission |
| `maxAgeSeconds` | `600` | the cookie's lifetime; the token's own expiry still applies |
| `cookieName` | `exp_preview` | letters, digits, `_`, `-`; use the same name in `exponentialHandle({ previewCookie })` and `previewTokenOf(event, name)` |
| `secure` | `true` on https | set `true` behind a TLS-terminating proxy |

## Limits

These are behaviors of the current version that differ from the client's own `createPreviewHandler()`; they are known
and may change in a later version:

| Behavior | Client's handler | This route | What to do |
|---|---|---|---|
| the site cannot be asked (network error, 5xx, rate limit) | 503 | **401** ("not valid or has expired") | tell editors to retry when a valid token is refused |
| method check | 405 for anything but GET/HEAD | none (SvelteKit routes only `GET` to it) | export it as `GET` only |
| `maxAgeSeconds` validation | `TypeError` unless finite | **none**: `NaN` writes `Max-Age=NaN`, `Infinity` writes `Max-Age=Infinity` | pass a finite number |
| token length | at most 4096 characters | no limit | none needed for real tokens |
| cookie `Path` | configurable | always `/` | none |
| exit route | `createPreviewExitHandler()` | none | the recipe above |

The client's handler works in SvelteKit too, if you prefer its behavior:

```ts
// src/routes/api/preview/+server.ts
import type { RequestEvent } from '@sveltejs/kit';
import { createPreviewHandler } from '@exponentialcms/client';
import { client } from '$lib/exponential';

const preview = createPreviewHandler({ client });
export const GET = (event: RequestEvent) => preview(event.request);
```

## Security notes

- The cookie is `HttpOnly` (no script reads it) and `SameSite=Lax`.
- On a domain whose sibling subdomains you do not control, name the cookie `__Host-exp_preview` (it passes the name
  check: letters, digits, `_`, `-`) in the route, in `exponentialHandle({ previewCookie })` and in `previewTokenOf()`.
  Browsers then accept it only with `Secure`, `Path=/` and no `Domain`, so another subdomain cannot plant one. Serve
  the site over https (or set `secure: true`), or browsers drop the cookie.
- `to` never leads off the site.
- A previewed page is `private, no-store`, but **only** the tag header is removed: if your app sets CDN-specific cache
  headers (`CDN-Cache-Control`, `Surrogate-Control`) on pages, remove them for previews yourself.
