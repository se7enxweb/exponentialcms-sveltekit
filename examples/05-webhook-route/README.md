# 05: The webhook route

**Shows:** `exponentialWebhookHandler()` and `RequestHandlerLike`.

```bash
npm run build && npm run examples -- 05
```

It wraps `createWebhookReceiver()` of `@exponentialcms/client`, so it takes the same options (`secret`,
`invalidate`, `tagPrefix`, `onEvent`, `toleranceSeconds`, `rememberDeliveries`, `maxBodyBytes`) and answers the same:

| Status | When |
|---|---|
| 204 | verified; `invalidate()` was called with the event's tags |
| 200 | a delivery id seen before by this server process |
| 400 | not JSON, or no event (the end point needs `Payload=event`) |
| 401 | missing, stale or wrong signature |
| 405 | not `POST` |
| 413 | body over `maxBodyBytes` (1 MiB; current client versions) |

Set up the end point on the site with
`./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate --events=publish,update,move,hide,reveal,trash,delete,clear --apply`.
