# Security

**What this is.** What this package does to keep a SvelteKit site on Exponential safe, and what stays your job: keys,
cookies, cached drafts, webhooks, redirects and HTML. **When to use it.** Before going to production, and in code
review.

Quick example, the three rules that matter most:

```ts
// 1. keys only in server-only modules, from private env (never $env/static/public, never a universal load)
// src/lib/server/exponential.ts
import { apiKey, createClient } from '@exponentialcms/client';
import { env } from '$env/dynamic/private';
export const keyed = createClient({ url: 'https://www.example.com', auth: apiKey(env['EXPONENTIAL_API_KEY'] ?? 'expk_missing') });

// 2. webhooks: the route verifies the signature before anything is purged
// 3. variables, never string interpolation, for anything that comes from a request
export const PAGE = 'query P($alias: String!) { node(urlAlias: $alias) { name } }';
```

## What the package does

| Risk | Handling |
|---|---|
| the visitor's cookies reaching the CMS through `event.fetch`, and their answer cached as public | `exponentialQuery()` always sends `credentials: 'omit'` |
| drafts in a shared cache | a request with the preview cookie gets `Cache-Control: private, no-store` and no tag header |
| forged or replayed webhooks | the route verifies HMAC-SHA-256 (constant time) and a 300 s timestamp window before calling `invalidate` |
| repeated deliveries | a delivery id seen by this process answers 200 without purging |
| open redirects after a preview | `safeRedirectPath()`: paths of this site only (dot segments, backslashes, control characters refused) |
| preview token theft by scripts | the cookie is `HttpOnly`, `SameSite=Lax`, `Secure` on https |
| malformed tokens | only letters, digits, `_ . -` reach the site |
| header injection through tags | only well-formed tags (`[a-z-]+\d*`) enter the header |
| a bad cookie name | `TypeError` at start-up |

## Your job

### Keys

- Personal API keys only in `$lib/server/` or server files, read from `$env/dynamic/private` (or `$env/static/private`).
- Never in universal loads, `$lib/` modules imported by the browser, or `PUBLIC_*` variables.
- A page rendered with a key shows what the key's owner sees and is then cached publicly by the tag header: use
  anonymous clients for public pages.

### Signed-in pages

The hook does not know who is signed in. A page rendered for one visitor must set `Cache-Control: private` itself
(`event.setHeaders`). Do not set cookies on cacheable pages.

### Drafts

Only the tag header is removed for previews. If your app sets CDN-specific caching headers (`CDN-Cache-Control`,
`Surrogate-Control`, `Cloudflare-CDN-Cache-Control`), skip them when `previewTokenOf(event)` is set. Read drafts in
server loads only.

### HTML from the CMS

Rich text (`html` of a `RichText` field) is HTML the editors control. Do not put it in `{@html}`. Ask for the field's
`xml` and render it with the `RichText` component of `@exponentialcms/sveltekit/components`, which builds Svelte
elements from the parsed tree (no `{@html}`, unsafe link addresses dropped); see [components.md](components.md).
`ExpImage` accepts only safe image addresses. Svelte escapes every other interpolation for you.

### Webhooks

- Keep the secret private (`$env/dynamic/private`); it is shown once by the site.
- Let `invalidate` throw on failure, so the site retries.
- Serve the route over https.

### Preview route

The route checks its options when it is made (`maxAgeSeconds`, `cookieName`, `path`), refuses tokens over 4096
characters, takes `GET` and `HEAD` only, and answers 503, not 401, when the site cannot be asked. End previews with
`exponentialPreviewExitHandler()`. See [previews.md](previews.md).

## Reporting a vulnerability

Privately to the maintainers (the repository's security policy on GitHub, or info@se7enx.com), not in a public issue.
