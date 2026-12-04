# Authentication

**What this is.** Which credentials a SvelteKit app sends to Exponential, where they may live, and how this package
keeps visitors' cookies out of API requests. **When to use it.** Before you read anything the role *Anonymous* may
not read, or before you put a key anywhere.

Quick example, a server-only client with a key next to the public one:

```ts
// src/lib/server/exponential.ts: $lib/server is never bundled for the browser
import { apiKey, createClient } from '@exponentialcms/client';
import { env } from '$env/dynamic/private';

export const editorClient = createClient({
  url: env['EXPONENTIAL_URL'] ?? 'https://www.example.com',
  auth: apiKey(env['EXPONENTIAL_API_KEY'] ?? 'expk_missing'),
});
```

## The package itself signs in nobody

This package adds no credentials. Every request runs with the `auth` of the client you pass, and:

- `exponentialQuery()` sends `credentials: 'omit'`, so the visitor's cookies never reach the API, even when the CMS
  is on the same site and SvelteKit's `event.fetch` would forward them;
- the preview route checks tokens with the client you give it; a preview token needs no other credentials;
- the webhook route authenticates the **site** to your app by the HMAC signature (`secret`), not by a key.

## Which client where

| Code | Runs in | Credentials it may hold |
|---|---|---|
| `+page.server.ts`, `+layout.server.ts`, `+server.ts`, hooks | the server only | an API key, from `$env/dynamic/private` |
| `+page.ts`, `+layout.ts` (universal) | the server **and the browser** | none (anonymous), or a public read key |
| `$lib/server/*` | the server only (SvelteKit refuses to bundle it for the browser) | keys |
| `$lib/*` | wherever it is imported | none |

A universal load that imports a client with a personal key would ship the key to every visitor. Keep keyed clients in
`$lib/server/`, and use them only from server code.

## Cached pages and credentials

A page queried with a key shows what the key's owner may read. If that page is cached publicly (the handle hook tags
it), every visitor sees it. So:

- public pages: an anonymous client (or a key whose owner has exactly the rights of *Anonymous*);
- pages per visitor: the visitor's OAuth token (`bearerToken()` of the client), and a private `Cache-Control` set by
  your code (the hook does not know who is signed in);
- drafts: the preview token, which the hook makes private automatically.

## Visitors who sign in

Pass the visitor's token per request, and make the page private:

```ts
import type { RequestEvent } from '@sveltejs/kit';
import { bearerToken } from '@exponentialcms/client';
import { exponentialQuery } from '@exponentialcms/sveltekit';
import { client } from '$lib/exponential';

export async function load(event: RequestEvent) {
  const token = event.cookies.get('session_token');
  if (!token) return { me: null };
  event.setHeaders({ 'Cache-Control': 'private, no-store' });
  return exponentialQuery(event, client.with({ auth: bearerToken(token) }), '{ currentUser { name } }');
}
```

The page still gets a tag header from the handle hook (it does not look at `Cache-Control`); a CDN does not keep a
`private, no-store` answer, so that is harmless. See [caching.md](caching.md).

## Webhook secret

The signing secret is shown once by `exp:graphql:webhooks --add ... --apply`. Keep it in `$env/dynamic/private`
(`EXPONENTIAL_WEBHOOK_SECRET`); an empty secret makes `exponentialWebhookHandler()` throw at start-up.

More on keys, scopes and tokens: [exponential-background.md](exponential-background.md#signing-in-anonymous-keys-tokens).
