# 04: Draft previews

**Shows:** `exponentialPreviewHandler()`, `PreviewHandlerOptions`, `PREVIEW_COOKIE`, `previewTokenOf()`,
`safeRedirectPath()`, and how `exponentialHandle()` keeps a previewed page private.

```bash
npm run build && npm run examples -- 04
```

1. An editor gets a preview token (`createPreviewToken`, see `@exponentialcms/write`).
2. `/api/preview?token=<token>&to=/news` checks it with the site, sets an `HttpOnly` cookie and redirects (307) to a
   path of this site only.
3. The load reads `previewTokenOf(event)` and queries `preview(token:)`.
4. The handle hook sees the cookie and answers `Cache-Control: private, no-store` without tags.

| Answer of the route | When |
|---|---|
| 307 | the site accepted the token |
| 400 | no token, or not letters, digits, `_ . -` |
| 401 | the site refused it, or could not be asked |

See [docs/previews.md](../../docs/previews.md).
