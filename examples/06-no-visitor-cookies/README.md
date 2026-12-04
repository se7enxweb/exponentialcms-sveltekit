# 06: No visitor cookies, typed documents

**Shows:** `QueryEventLike`; `exponentialQuery()` with a `gql` document; `credentials: 'omit'`.

```bash
npm run build && npm run examples -- 06
```

SvelteKit's `event.fetch` forwards the visitor's cookies to requests on the same site. A CMS on the same domain would
then answer as the signed-in visitor, and the page, tagged as public, could be cached with that visitor's content.
`exponentialQuery()` always sends `credentials: 'omit'`. To read as a user, give the client credentials explicitly
(`auth: bearerToken(...)`) and make that page private.
