# Errors and retries

**What this is.** Every error and refusal of this package: what the functions throw, what the routes answer, and how
to turn the client's errors into SvelteKit error pages. **When to use it.** Writing load functions and routes that
fail well.

Quick example:

```ts
import { error, type RequestEvent } from '@sveltejs/kit';
import { ExponentialError, ExponentialGraphQLError } from '@exponentialcms/client';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent<{ path: string }>) {
  try {
    const data = await exponentialQuery<{ node: { name: string } | null }>(event, client, 'query P($a: String!) { node(urlAlias: $a) { name } }', { a: event.params.path });
    if (!data.node) error(404, 'Not found');
    return { page: data.node };
  } catch (e) {
    if (e instanceof ExponentialGraphQLError) error(500, 'The page query does not fit the site');
    if (e instanceof ExponentialError) error(503, 'The content service is not available');
    throw e; // SvelteKit's own error() and redirect() pass through
  }
}
```

## Errors of `exponentialQuery()`

It throws whatever the client throws; the client's retry rules apply (queries are retried on network errors,
timeouts, 502/503/504 and short rate limits).

| Error (from `@exponentialcms/client`) | `kind` | Typical page answer |
|---|---|---|
| `ExponentialGraphQLError` | `graphql` | 500 for `VALIDATION`/`PARSE` (a deploy problem); 400 for `BAD_USER_INPUT` from your variables |
| `ExponentialHttpError` | `http` | 503 |
| `ExponentialRateLimitError` | `rate-limited` | 503 with `Retry-After` |
| `ExponentialShieldChallengeError` | `shield-challenge` | 503; exempt `/api/**` on the site |
| `ExponentialNetworkError`, `ExponentialTimeoutError` | `network`, `timeout` | 503 |
| `ExponentialAbortError` | `aborted` | rethrow |
| `ExponentialInvalidResponseError` | `invalid-response` | 503; the URL does not reach the API |

A node the visitor may not read, or that does not exist, is **not** an error: `node` is `null`. Answer 404.

## Errors at start-up

| Call | Throws | When |
|---|---|---|
| `exponentialWebhookHandler({ secret: '' })` | `TypeError` | the secret is empty (an unset environment variable) |
| `exponentialWebhookHandler({ maxBodyBytes: 0 })` | `TypeError` | not a positive integer |
| `exponentialPreviewHandler({ cookieName: 'a;b' })` | `TypeError` | the cookie name has other characters than letters, digits, `_`, `-` |
| `exponentialPreviewHandler({ maxAgeSeconds: NaN })` | `TypeError` | not a finite number |
| `exponentialPreviewHandler({ path: 'news' })` | `TypeError` | not an absolute path of letters, digits, `_ . / -` |
| `exponentialPreviewExitHandler({ cookieName: 'a;b' })` | `TypeError` | as the preview route |
| `exponentialHandle({ maxTags: NaN })` | `TypeError` | not a positive integer |
| `exponentialHandle({ tagPrefix: 'a b' })` | `TypeError` | other characters than letters, digits, `_ . -` |

`$env/dynamic/private` is read at start-up in these calls: an unset secret fails the server's start, which is what you
want.

## Answers of the routes

Webhook route (`exponentialWebhookHandler`):

| Status | Body | When |
|---|---|---|
| 204 | none | verified, tags purged |
| 200 | `duplicate` | a delivery id this process handled before |
| 400 | reason | not JSON, or no `data.contentEvent` |
| 401 | `missing`, `stale_timestamp`, `bad_signature` | the signature check failed |
| 405 | `POST only` | another method |
| 413 | reason | body over `maxBodyBytes` |
| 500 | SvelteKit's | your `invalidate` or `onEvent` threw; the site retries |

Preview route (`exponentialPreviewHandler`):

| Status | Body | When |
|---|---|---|
| 307 | none | entered the preview |
| 400 | `a preview token is needed` | no token, a malformed one, or one over 4096 characters |
| 401 | `the preview token is not valid` | the site answered `preview: null` |
| 401 | `the preview token is not valid or has expired` | the site refused it with an error |
| 405 | `GET only` | another method |
| 503 | `the site could not check the preview token, try again` | the site could not be asked (network, 5xx, rate limit, timeout) |

Exit route (`exponentialPreviewExitHandler`): 307 (cookie dropped), 405 for another method.

## Retries

The package retries nothing itself. Queries follow the client's `retry` option; configure it on the client you pass:

```ts
import { createClient } from '@exponentialcms/client';

export const patient = createClient({ url: 'https://www.example.com', retry: { attempts: 4, baseDelayMs: 200 }, timeoutMs: 8_000 });
```

Webhook deliveries are retried by the site (30 s doubling to an hour, 8 attempts) whenever your route does not answer
2xx.

## Hooks never throw for tags

`exponentialHandle()` and `exponentialHandleFetch()` throw only what `resolve()`, your `next` hook or SvelteKit throw.
Collecting and writing tags cannot fail (an immutable response is copied).
