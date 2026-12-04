import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, signWebhook } from '@exponentialcms/client';
import {
  TAGS_LOCAL,
  cacheTagsOf,
  exponentialHandle,
  exponentialHandleFetch,
  exponentialPreviewHandler,
  exponentialQuery,
  exponentialWebhookHandler,
  previewTokenOf,
  safeRedirectPath,
} from '../src/index.js';

/** A fetch that answers like the site: the data, and the purge tags in X-Exponential-Cache-Tags. */
function siteFetch(calls: string[], tags: string) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push(String(input));
    const body = JSON.parse(String(init?.body ?? '{}')) as { variables?: { id?: number } };
    return new Response(JSON.stringify({ data: { node: { id: body.variables?.id ?? 0 } } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Exponential-Cache-Tags': tags },
    });
  };
}

test('queries use the event fetch and the page carries the tags of every answer once', async () => {
  const client = createClient({ url: 'https://www.example.com', fetch: async () => { throw new Error('not the event fetch'); } });
  const calls: string[] = [];
  let n = 0;
  const handle = exponentialHandle();
  const event = { locals: {} as Record<string, unknown>, request: new Request('https://shop.example.com/a') };
  const response = await handle({
    event,
    resolve: async (e) => {
      const fetch = siteFetch(calls, n++ === 0 ? 'ez-all, c1, l2' : 'ez-all, c3');
      const a = await exponentialQuery(Object.assign({ fetch }, e), client, 'query ($id: Int) { node(id: $id) { id } }', { id: 7 });
      const b = await exponentialQuery(Object.assign({ fetch: siteFetch(calls, 'ez-all, c3') }, e), client, '{ node(id: 2) { id } }');
      assert.deepEqual(a, { node: { id: 7 } });
      assert.deepEqual(b, { node: { id: 0 } });
      assert.deepEqual(cacheTagsOf(e).sort(), ['c1', 'c3', 'ez-all', 'l2']);
      return new Response('<html></html>');
    },
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0], 'https://www.example.com/api/graphql');
  assert.equal(response.headers.get('Cache-Tag'), 'ez-all,c1,l2,c3');
  assert.ok(event.locals[TAGS_LOCAL] instanceof Set);
});

test('the handle hook: Surrogate-Key with spaces, ez-all alone above the limit, an immutable response, no tags', async () => {
  const run = async (options: Parameters<typeof exponentialHandle>[0], tags: string[], response: Response) =>
    exponentialHandle(options)({
      event: { locals: {}, request: new Request('https://x/') },
      resolve: async (e) => {
        for (const t of tags) ((e.locals as Record<string, unknown>)[TAGS_LOCAL] as Set<string>).add(t);
        return response;
      },
    });
  assert.equal((await run({ header: 'Surrogate-Key' }, ['ez-all', 'c1'], new Response('x'))).headers.get('Surrogate-Key'), 'ez-all c1');
  assert.equal((await run({ maxTags: 2 }, ['ez-all', 'c1', 'c2'], new Response('x'))).headers.get('Cache-Tag'), 'ez-all');
  const immutable = Response.redirect('https://x/b', 302);
  const copied = await run({}, ['c9'], immutable);
  assert.equal(copied.headers.get('Cache-Tag'), 'c9', 'a copy carries the header');
  assert.equal(copied.status, 302);
  assert.equal((await run({}, [], new Response('x'))).headers.has('Cache-Tag'), false);
  assert.equal((await run({}, ['c1'], new Response('x', { headers: { 'Cache-Tag': 'mine' } }))).headers.get('Cache-Tag'), 'mine', 'a header the page set wins');
  // a query outside the hook still answers
  const client = createClient({ url: 'https://www.example.com' });
  assert.deepEqual(await exponentialQuery({ fetch: siteFetch([], 'c1') }, client, '{ node(id: 2) { id } }'), { node: { id: 0 } });
});

test('the webhook route checks the signature and passes the tags on', async () => {
  const dropped: string[] = [];
  const post = exponentialWebhookHandler({ secret: 's', invalidate: (tags) => void dropped.push(...tags) });
  const body = JSON.stringify({ data: { contentEvent: { id: '1', time: 't', event: 'clear' } }, extensions: {} });
  const ts = String(Math.floor(Date.now() / 1000));
  const signed = new Request('https://x/api/revalidate', { method: 'POST', body, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook('s', ts, body) } });
  assert.equal((await post({ request: signed, url: new URL(signed.url) })).status, 204);
  assert.deepEqual(dropped, ['ez-all']);
  const forged = new Request('https://x/api/revalidate', { method: 'POST', body, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': 'sha256=00' } });
  assert.equal((await post({ request: forged, url: new URL(forged.url) })).status, 401);
  assert.deepEqual(dropped, ['ez-all'], 'a forged event drops nothing');
});

test('the preview route: a checked token in an HttpOnly cookie, only paths of this site', async () => {
  const client = { request: async <T>(_q: unknown, v?: Record<string, unknown>) => ({ preview: v?.['token'] === 'good.token' ? { id: 1 } : null }) as T };
  const get = exponentialPreviewHandler({ client });
  const call = (query: string) => get({ request: new Request(`https://x/api/preview?${query}`), url: new URL(`https://x/api/preview?${query}`) });
  const ok = await call('token=good.token&to=/news/a?x=1');
  assert.equal(ok.status, 307);
  assert.equal(ok.headers.get('Location'), '/news/a?x=1');
  assert.match(ok.headers.get('Set-Cookie') ?? '', /^exp_preview=good\.token; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
  assert.equal((await call('token=good.token&to=//evil.example')).headers.get('Location'), '/');
  assert.equal((await call('token=bad')).status, 401);
  assert.equal((await call('token=a%20b')).status, 400);
  assert.equal((await call('')).status, 400);
  for (const to of ['https://evil.example/', '/\t/evil.example', '/\\evil.example', 'news']) assert.equal(safeRedirectPath(to), '/', to);
  assert.equal(previewTokenOf({ cookies: { get: () => 'good.token' } }), 'good.token');
  assert.equal(previewTokenOf({ cookies: { get: () => 'x;y' } }), undefined);
});

test('dot segments never make a path into another host', () => {
  for (const to of ['/..//evil.com', '/.//evil.com', '/a/..//evil.com', '/%2e%2e//evil.com', '//evil.com', '/..\\evil.com']) {
    assert.equal(safeRedirectPath(to), '/', to);
  }
  assert.equal(safeRedirectPath('/a/../b?x=1#c'), '/b?x=1#c');
});

test('the handle lets universal loads read the API headers, keeps drafts private, and handleFetch collects tags', async () => {
  let filter: ((name: string, value: string) => boolean) | undefined;
  const handle = exponentialHandle({ filterSerializedResponseHeaders: (name) => name === 'x-mine' });
  const event = { locals: {}, request: new Request('https://x/'), cookies: { get: () => undefined as string | undefined } };
  await handle({ event, resolve: async (_e, opts) => ((filter = opts?.filterSerializedResponseHeaders), new Response('x')) });
  for (const name of ['x-exponential-cache-tags', 'x-graphql-schema', 'x-request-id', 'x-ratelimit-remaining', 'retry-after', 'x-mine']) {
    assert.equal(filter?.(name, ''), true, name);
  }
  assert.equal(filter?.('set-cookie', ''), false);

  // the tags of a universal load's fetch, through handleFetch
  const handleFetch = exponentialHandleFetch();
  const preview = { locals: {}, request: new Request('https://x/'), cookies: { get: (n: string) => (n === 'exp_preview' ? 'tok.en' : undefined) } };
  const draft = await exponentialHandle()({
    event: preview,
    resolve: async (e) => {
      await handleFetch({ event: e, request: new Request('https://cms/api/graphql'), fetch: async () => new Response('{}', { headers: { 'X-Exponential-Cache-Tags': 'ez-all, c5, BAD TAG' } }) });
      assert.deepEqual(cacheTagsOf(e), ['ez-all', 'c5']);
      return new Response('x', { headers: { 'Cache-Control': 'public, max-age=60' } });
    },
  });
  assert.equal(draft.headers.get('Cache-Control'), 'private, no-store', 'a draft is never shared');
  assert.equal(draft.headers.has('Cache-Tag'), false);
});

test('queries send no cookies of the visitor', async () => {
  const seen: (RequestCredentials | undefined)[] = [];
  const fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(init?.credentials);
    return new Response(JSON.stringify({ data: { node: null } }), { headers: { 'Content-Type': 'application/json' } });
  };
  await exponentialQuery({ fetch }, createClient({ url: 'https://www.example.com' }), '{ node(id: 2) { id } }');
  assert.deepEqual(seen, ['omit']);
  const bad = await exponentialPreviewHandler({ client: { request: async <T>() => ({ preview: null }) as T } })({ request: new Request('https://x/'), url: new URL('https://x/api/preview') });
  assert.equal(bad.headers.get('Cache-Control'), 'no-store');
  assert.throws(() => exponentialPreviewHandler({ client: { request: async <T>() => ({}) as T }, cookieName: 'a;b' }), TypeError);
});
