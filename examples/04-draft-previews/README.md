# 04: Draft previews

**Shows:** `exponentialPreviewHandler()`, `PreviewHandlerOptions`, `exponentialPreviewExitHandler()`,
`PREVIEW_COOKIE`, `previewTokenOf()`, `safeRedirectPath()`, and how `exponentialHandle()` keeps a previewed page
private.

```bash
npm run build && npm run examples -- 04
```

1. An editor gets a preview token (`createPreviewToken`, see `@exponentialcms/write`).
2. `/api/preview?token=<token>&to=/news` checks it with the site, sets an `HttpOnly` cookie and redirects (307) to a
   path of this site only.
3. The load reads `previewTokenOf(event)` and queries `preview(token:)`.
4. The handle hook sees the cookie and makes the page private: `Cache-Control: private, no-store`, no tags, no CDN
   cache header, `Vary: Cookie`.
5. `/api/preview/exit?to=/news` drops the cookie and redirects back.

| Answer of the route | When |
|---|---|
| 307 | the site accepted the token |
| 400 | no token, or not letters, digits, `_ . -`, or longer than 4096 characters |
| 401 | the site refused it |
| 405 | not `GET` or `HEAD` |
| 503 | the site could not be asked (network, 5xx, rate limit, timeout) |

See [docs/previews.md](../../docs/previews.md).
