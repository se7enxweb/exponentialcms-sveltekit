# 03: Options of the handle hook

**Shows:** `ExponentialHandleOptions`: `header`, `separator`, `maxTags`, `tagPrefix`; a header the page set itself; a
page without queries; the answers that are never tagged.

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
purged more often. `maxTags` must be a positive integer and `tagPrefix` letters, digits, `_ . -`, or the hook throws
`TypeError` when it is made.

The hook never makes an answer more public than it is: a private answer (`private` or `no-store`), one that sets a
cookie, and one that is not 2xx get no tags. See [docs/caching.md](../../docs/caching.md).
