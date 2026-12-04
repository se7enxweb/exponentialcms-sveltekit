# 08: Not found and errors

**Shows:** how a load turns a `null` node and the client's errors into SvelteKit's `error()`.

```bash
npm run build && npm run examples -- 08
```

| Situation | What `exponentialQuery()` does | Answer the page with |
|---|---|---|
| no such node, or not readable by anonymous | returns `node: null` | 404 |
| the query does not fit the schema | throws `ExponentialGraphQLError` (`VALIDATION`) | 500, and alert: a deploy problem |
| the CMS is down, slow or rate limited | throws `ExponentialHttpError`, `ExponentialTimeoutError`, `ExponentialRateLimitError` ... | 503 |

The thrown errors come from `@exponentialcms/client`; see its errors guide. In an app, SvelteKit catches `error()`
and `resolve()` returns its error page as a normal response, so `exponentialHandle()` writes the tags collected
before the error on that page too (it does not look at the status). That is harmless for purging, but set a short
`Cache-Control` on error pages if your CDN caches them. The stand-in of this example rethrows instead, to keep it
short.
