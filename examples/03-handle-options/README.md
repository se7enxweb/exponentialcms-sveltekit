# 03: Options of the handle hook

**Shows:** `ExponentialHandleOptions`: `header`, `separator`, `maxTags`; a header the page set itself; a page
without queries.

```bash
npm run build && npm run examples -- 03
```

| CDN | `header` | `separator` |
|---|---|---|
| Cloudflare (default) | `Cache-Tag` | `,` |
| Fastly | `Surrogate-Key` | ` ` (chosen automatically) |
| Akamai | `Edge-Cache-Tag` | `,` |
| Netlify | `Netlify-Cache-Tag` | `,` |
| a proxy reading Exponential's own header | `X-Exponential-Cache-Tags` | ` ` (pass it) |

With more than `maxTags` tags (500), the page names only `ez-all`, which every content change purges: correct, but
purged more often. See [docs/caching.md](../../docs/caching.md).
