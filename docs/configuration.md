# Configuration reference

**What this is.** Every option and parameter of `@exponentialcms/sveltekit`, with type, default and an example: the
handle hook, the handleFetch hook, the query function, the webhook route and the preview route. **When to use it.**
Whenever you set one.

Quick example, every handle option at once:

```ts
import type { Handle } from '@sveltejs/kit';
import { exponentialHandle } from '@exponentialcms/sveltekit';

export const handle: Handle = exponentialHandle({
  header: 'Cache-Tag',                                   // where the tags go
  separator: ',',                                        // between tags
  maxTags: 500,                                          // above it: only ez-all
  previewCookie: 'exp_preview',                          // a page rendered with it stays private
  filterSerializedResponseHeaders: (name) => name === 'x-my-header', // your own headers for universal loads
});
```

## `exponentialHandle(options)` (`ExponentialHandleOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `header` | `string` | `Cache-Tag` | The response header the tags are written to. Cloudflare: `Cache-Tag`; Fastly: `Surrogate-Key`; Akamai: `Edge-Cache-Tag`; Netlify: `Netlify-Cache-Tag`. |
| `separator` | `string` | `' '` when `header` is `Surrogate-Key` (any case), else `','` | Joins the tags. |
| `maxTags` | `number` | `500` | With more tags than this, the page names only `ez-all`, which every content change purges. Values below 1 count as 1. |
| `previewCookie` | `string` | `exp_preview` | A request with this cookie gets `Cache-Control: private, no-store` and no tag header. Use the same name as the preview route's `cookieName`. |
| `filterSerializedResponseHeaders` | `(name, value) => boolean` | none | Your own filter of the fetch response headers a universal load may read after hydration; the API's headers (`isApiHeader()`) are always allowed. |

Behavior in one table:

| The request ... | The response gets |
|---|---|
| has the preview cookie | `Cache-Control: private, no-store`; the tag header removed |
| collected no tags | nothing changed |
| already has the tag header (the page set it) | nothing changed |
| collected up to `maxTags` tags | `<header>: <tags joined by separator>` |
| collected more | `<header>: ez-all` |

If the response's headers are immutable (a fetch answer passed through, `Response.redirect()`), the hook returns a copy
with the header.

Examples:

```ts
import type { Handle } from '@sveltejs/kit';
import { exponentialHandle } from '@exponentialcms/sveltekit';

export const fastly: Handle = exponentialHandle({ header: 'Surrogate-Key' });         // 'ez-all c312 l868'
export const akamai: Handle = exponentialHandle({ header: 'Edge-Cache-Tag' });         // 'ez-all,c312,l868'
export const raw: Handle = exponentialHandle({ header: 'X-Exponential-Cache-Tags', separator: ' ' });
export const strict: Handle = exponentialHandle({ maxTags: 100 });
```

## `exponentialHandleFetch(next?)`

| Parameter | Type | Default | Description |
|---|---|---|---|
| `next` | `({ event, request, fetch }) => Promise<Response>` | none: `fetch(request)` | Your own `handleFetch`, called first; the tags are read from its answer. |

It reads `X-Exponential-Cache-Tags` of every response that passes, from any host, and adds the well-formed tags to the
request's set (when `exponentialHandle()` started one).

## `exponentialQuery(event, client, document, variables?)`

| Parameter | Type | Description |
|---|---|---|
| `event` | `QueryEventLike`: `{ fetch, locals? }` | A server load's `RequestEvent` or a universal load's `LoadEvent`. |
| `client` | `Pick<ExponentialClient, 'with'>` | Your client; its options (siteaccess, auth, retries, middleware, timeout) apply, its `fetch` is replaced by `event.fetch`. |
| `document` | `TypedDocument \| string` | The query. |
| `variables` | `Record<string, unknown>` | Optional. |

Fixed behavior: `credentials: 'omit'` on every request; tags added to `locals[TAGS_LOCAL]` when present; returns
`data` and throws the client's errors (a GraphQL error throws; there is no `allowPartial` here, use
`client.with({ fetch: event.fetch }).execute(...)` for that).

## `exponentialWebhookHandler(options)` (`WebhookReceiverOptions` of the client)

| Option | Type | Default | Description |
|---|---|---|---|
| `secret` | `string` | (required) | The end point's signing secret. Empty throws `TypeError` at start-up. |
| `invalidate` | `(tags, event) => void \| Promise<void>` | (required) | Purges the tags. A throw answers 500 and the site retries. |
| `tagPrefix` | `string` | `''` | Prefixes every tag. Use the same value as `exponentialHandle({ tagPrefix })`. |
| `onEvent` | `(event, info) => void \| Promise<void>` | none | After `invalidate`. |
| `toleranceSeconds` | `number` | `300` | The replay window. |
| `rememberDeliveries` | `number` | `1000` | Delivery ids remembered per server process. |
| `maxBodyBytes` | `number` | `1048576` | Larger bodies answer 413. |

## `exponentialPreviewHandler(options)` (`PreviewHandlerOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `client` | `Pick<ExponentialClient, 'request'>` | (required) | Checks the token with `preview(token:)`; needs no sign-in. |
| `maxAgeSeconds` | `number` | `600` | The cookie's `Max-Age`, rounded down, at least 1. Not a finite number: `TypeError`. |
| `cookieName` | `string` | `exp_preview` | Letters, digits, `_` and `-` only, else `TypeError`. |
| `secure` | `boolean` | `true` when the request URL is `https:` | The `Secure` flag; set `true` behind a proxy that ends TLS. |
| `path` | `string` | `/` | The cookie's `Path`: an absolute path of letters, digits, `_ . / -`, else `TypeError`. |

```ts
import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';

export const GET = exponentialPreviewHandler({ client, maxAgeSeconds: 900, cookieName: 'exp_preview', secure: true, path: '/' });
```

## `exponentialPreviewExitHandler(options?)` (`PreviewExitOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `cookieName` | `string` | `exp_preview` | The cookie to drop; as given to the preview route. |
| `path` | `string` | `/` | The cookie's `Path`; as given to the preview route. |

```ts
import { exponentialPreviewExitHandler } from '@exponentialcms/sveltekit';

export const GET = exponentialPreviewExitHandler({ cookieName: 'exp_preview', path: '/' });
```

## `previewTokenOf(event, cookieName?)`

| Parameter | Type | Default |
|---|---|---|
| `event` | `{ cookies: { get(name) } }` | (required) |
| `cookieName` | `string` | `exp_preview` |

## Constants

| Export | Value |
|---|---|
| `TAGS_LOCAL` | `'exponentialCacheTags'`: the key in `event.locals` |
| `PREVIEW_COOKIE` | `'exp_preview'` |

## Environment variables

The package reads none. By convention these docs use `EXPONENTIAL_URL`, `EXPONENTIAL_WEBHOOK_SECRET` (in
`$env/dynamic/private`) and, for build steps only, `EXPONENTIAL_API_KEY`.
