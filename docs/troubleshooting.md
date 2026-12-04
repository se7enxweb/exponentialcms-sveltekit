# Troubleshooting

**What this is.** Symptoms, causes and fixes for the SvelteKit integration. **When to use it.** Something does not
work and the error alone does not say why.

Quick example, print what a page collected:

```ts
import type { RequestEvent } from '@sveltejs/kit';
import { cacheTagsOf, exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent) {
  const data = await exponentialQuery(event, client, '{ node(urlAlias: "about") { name } }');
  console.log('tags so far', cacheTagsOf(event)); // [] means the handle hook is not installed
  return data;
}
```

## Tags

| Symptom | Cause | Fix |
|---|---|---|
| no `Cache-Tag` header at all | `exponentialHandle()` is not the `handle` export of `src/hooks.server.ts` (or not in `sequence()`) | export it |
| `cacheTagsOf(event)` is always empty | as above, or the query used `client.request()` instead of `exponentialQuery()` | use `exponentialQuery()` |
| universal loads' content missing from the header | no `exponentialHandleFetch()` as `handleFetch` | export it |
| the header is `ez-all` only | more tags than `maxTags` (500) | smaller lists, or a higher `maxTags` |
| the header holds your own value | the page set that header itself; the hook keeps it | remove your header, or use another header name |
| content from a streamed promise is not purged | the header is written before streamed promises finish | await those queries |
| an error page has tags | `resolve()` returned SvelteKit's error page; the hook tags any response | harmless; short `Cache-Control` on errors |
| tags appear in the browser's universal load as empty | the API's headers were filtered out | they are allowed by default; check a custom `handle` that calls `resolve()` with its own filter |

## Types

| Symptom | Cause | Fix |
|---|---|---|
| `Type '...HandleEventLike...' is not assignable to type 'Handle'` | `const handle = exponentialHandle()` without an annotation | `export const handle: Handle = exponentialHandle()` |
| `event.params.path` is `string \| undefined` | `noUncheckedIndexedAccess` with a plain `RequestEvent` | use `./$types` (`PageServerLoad`) or `RequestEvent<{ path: string }>` |
| `locals.exponentialCacheTags` unknown in your code | `App.Locals` does not declare it | declare `exponentialCacheTags?: Set<string>` in `src/app.d.ts`, or use `cacheTagsOf()` |

## Previews

| Symptom | Cause | Fix |
|---|---|---|
| 401 with a valid token | the site could not be reached (this route answers 401, not 503) | check connectivity; retry |
| 400 | no `token`, or characters other than letters, digits, `_ . -` (URL-encode nothing else) | pass the token as created |
| the cookie is not kept | `Secure` on plain http, or a `__Host-` name without https | serve over https, or `secure: false` in development |
| the redirect goes to `/` | `to` was not a path of this site | pass a path such as `/news/a` |
| the page shows the published version | the load does not read `previewTokenOf(event)`, or it is a universal load | read drafts in a server load |
| `TypeError` at start-up from the preview route | `maxAgeSeconds` not finite, or a bad `cookieName` or `path` | pass a number, a plain name, an absolute path |
| 503 from the preview route | the site could not be asked | check the site; try again |

## Webhooks

| Symptom | Cause | Fix |
|---|---|---|
| `TypeError` at start-up | `EXPONENTIAL_WEBHOOK_SECRET` is unset | set it |
| always 401 `bad_signature` | another secret, or a proxy that changes the body | check the secret; send the body unchanged |
| always 401 `stale_timestamp` | the server's clock is off | NTP |
| 400 "no event" | the end point sends `Payload=query` | `Payload=event` |
| 405 | the route exports the handler as `GET` | `export const POST` |
| purges do nothing | the CDN does not read the header you write, or `tagPrefix` is set on the route but not on the pages | align the header and prefix |

## Queries

| Symptom | Cause | Fix |
|---|---|---|
| `node` is `null` | no such alias, not readable by anonymous, other siteaccess, a leading `/` in the alias | check the alias; `siteaccess` |
| CORS errors after navigation | universal loads query from the browser | CORS on the site, or move the query to a server load |
| rate limited | all server requests share one anonymous budget | CDN caching, a key, persisted queries |
| the signed-in visitor's view is cached | a private page without `Cache-Control: private` | set it in the load |
