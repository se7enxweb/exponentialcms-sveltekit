# Examples

**What this is.** Runnable programs covering every export of `@exponentialcms/sveltekit`. They run against the mock
site (`_mock/site.ts`) and a small stand-in for SvelteKit's request pipeline (`_mock/kit.ts`), assert what they print,
and run in CI. **When to use it.** Copy the one closest to your need into your `src/hooks.server.ts` or `src/routes/`.

Quick example:

```bash
npm ci && npm run build && npm run examples
```

| # | Example | Shows |
|---|---|---|
| 01 | [server-load-cache-tags](01-server-load-cache-tags/) | `exponentialQuery` in a server load, `exponentialHandle`, `cacheTagsOf`, `TAGS_LOCAL` |
| 02 | [universal-load-handle-fetch](02-universal-load-handle-fetch/) | universal loads, `exponentialHandleFetch` (and chaining), `isApiHeader`, `filterSerializedResponseHeaders` |
| 03 | [handle-options](03-handle-options/) | `header`, `separator`, `maxTags`, a page's own header |
| 04 | [draft-previews](04-draft-previews/) | `exponentialPreviewHandler`, `PreviewHandlerOptions`, `PREVIEW_COOKIE`, `previewTokenOf`, `safeRedirectPath`, private drafts |
| 05 | [webhook-route](05-webhook-route/) | `exponentialWebhookHandler`, `RequestHandlerLike` |
| 06 | [no-visitor-cookies](06-no-visitor-cookies/) | `QueryEventLike`, typed documents, `credentials: 'omit'` |
| 07 | [sveltekit-types](07-sveltekit-types/) | `HandleEventLike`, `ResolveLike`, `ResolveOptionsLike`, SvelteKit's own types |
| 08 | [not-found-and-errors](08-not-found-and-errors/) | `null` nodes and client errors to `error()` |

In an app, SvelteKit runs the hooks and loads; delete `_mock/kit.ts` and put each function where its comment says
(`src/hooks.server.ts`, `src/routes/.../+page.server.ts`, `+server.ts`). Remove `fetch: site.fetch` to reach a real
site.
