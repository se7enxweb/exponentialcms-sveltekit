# 02: Universal loads and handleFetch

**Shows:** `exponentialQuery()` in a universal load (`+page.ts`), `exponentialHandleFetch()` with and without your
own hook, `isApiHeader()`, and the hook option `filterSerializedResponseHeaders`.

```bash
npm run build && npm run examples -- 02
```

A universal load's `LoadEvent` has no `locals`, so `exponentialQuery()` cannot note tags there. On the server,
SvelteKit passes the load's `event.fetch` through `handleFetch`; `exponentialHandleFetch()` reads
`X-Exponential-Cache-Tags` of every answer and adds the tags to the request's set.

When the page hydrates, SvelteKit replays the server's fetch answers to the load in the browser, with only the
headers `filterSerializedResponseHeaders` allows. The handle hook allows the API's own (`isApiHeader()`), so the
client still sees cache tags, schema hash and request id there; add your own with the option of the same name.
