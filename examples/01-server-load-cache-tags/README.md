# 01: Server loads and the page's cache tags

**Shows:** `exponentialQuery()` in a server load, `exponentialHandle()`, `cacheTagsOf()`, `TAGS_LOCAL`.

```bash
npm run build && npm run examples -- 01
```

1. `exponentialHandle()` in `src/hooks.server.ts` starts an empty tag set in `event.locals[TAGS_LOCAL]` for each
   request.
2. Each `exponentialQuery(event, client, query, variables)` sends the query with `event.fetch` and adds the answer's
   `X-Exponential-Cache-Tags` to that set.
3. After the page is rendered, the hook writes the set once: `Cache-Tag: ez-all,c312,ct16,l868,...`.

Two queries in parallel (`Promise.all`) are fine: the set is shared. The example's `_mock/kit.ts` stands in for
SvelteKit's request pipeline; in an app, SvelteKit runs the hook and the load.
