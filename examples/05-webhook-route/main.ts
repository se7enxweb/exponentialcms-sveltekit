// The webhook route: verifies Exponential's signature, then purges the tags of the event.
import assert from 'node:assert/strict';
import { signWebhook } from '@exponentialcms/client';
import { exponentialWebhookHandler, type RequestHandlerLike } from '@exponentialcms/sveltekit';
import { routeEvent } from '../_mock/kit.js';
import { show } from '../_mock/site.js';

const purged: string[][] = [];
// src/routes/api/revalidate/+server.ts
const POST: RequestHandlerLike = exponentialWebhookHandler({
  secret: 'the-signing-secret', // env.EXPONENTIAL_WEBHOOK_SECRET from $env/dynamic/private in an app
  invalidate: (tags) => {
    purged.push(tags); // your CDN's purge-by-tag call
  },
});

async function delivery(event: Record<string, unknown>, id: string, secret = 'the-signing-secret') {
  const body = JSON.stringify({ data: { contentEvent: { id: `e-${id}`, time: new Date().toISOString(), ...event } }, extensions: { schema: 'exp-graphql-webhook/1', webhook: 'front', delivery: id, attempt: 1 } });
  const ts = String(Math.floor(Date.now() / 1000));
  return routeEvent('https://www.example.com/api/revalidate', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json', 'X-Exponential-Delivery': id, 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook(secret, ts, body) },
  });
}

const ok = await POST(await delivery({ event: 'publish', objectId: 312, nodeIds: [868], parentNodeIds: [556] }, 'd1'));
show(ok.status, purged[0]);
assert.equal(ok.status, 204);
assert.deepEqual(purged[0], ['c312', 'l868', 'pl556', 'l556', 'p556', 'dq']);

// the same delivery again (at-least-once delivery): 200, nothing purged twice
assert.equal((await POST(await delivery({ event: 'publish', objectId: 312 }, 'd1'))).status, 200);
assert.equal(purged.length, 1);

// a forged request: 401 before anything is purged
assert.equal((await POST(await delivery({ event: 'clear' }, 'd2', 'a-guessed-secret'))).status, 401);
assert.equal(purged.length, 1);

// a cache clear purges ez-all
assert.equal((await POST(await delivery({ event: 'clear' }, 'd3'))).status, 204);
assert.deepEqual(purged[1], ['ez-all']);

// not a POST
assert.equal((await POST(routeEvent('https://www.example.com/api/revalidate'))).status, 405);
