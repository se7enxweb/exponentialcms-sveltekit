import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, ExponentialGraphQLError, signWebhook } from '@exponentialcms/client';
import {
  TAGS_LOCAL,
  cacheTagsOf,
  exponentialHandle,
  exponentialHandleFetch,
  exponentialPreviewExitHandler,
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
  // the headers of a fetch answer are immutable: a copy carries the tag header
  const immutable = await fetch('data:text/plain,x');
  const copied = await run({}, ['c9'], immutable);
  assert.equal(copied.headers.get('Cache-Tag'), 'c9', 'a copy carries the header');
  assert.equal(copied.status, 200);
  // a redirect is not 2xx: never tagged
  const redirect = await run({}, ['c9'], Response.redirect('https://x/b', 302));
  assert.equal(redirect.headers.has('Cache-Tag'), false);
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

// --- fixes: the preview route, the exit route, and the handle hook never makes an answer more public than it is ---

const previewClient = (answer: 'good' | 'refused' | 'unreachable') => ({
  request: async <T>(_q: unknown, v?: Record<string, unknown>): Promise<T> => {
    if (answer === 'unreachable') throw new Error('fetch failed');
    if (answer === 'refused') throw new ExponentialGraphQLError([{ message: 'not valid', extensions: { code: 'FORBIDDEN' } }], { preview: null });
    return { preview: v?.['token'] === 'good.token' ? { id: 1 } : null } as T;
  },
});
const callRoute = (handler: (e: { request: Request; url: URL }) => Promise<Response>, path: string, method = 'GET') =>
  handler({ request: new Request(`https://x${path}`, { method }), url: new URL(`https://x${path}`) });

test('the preview route answers 503 when the site cannot be asked, 401 only when it refuses the token', async () => {
  assert.equal((await callRoute(exponentialPreviewHandler({ client: previewClient('unreachable') }), '/api/preview?token=good.token')).status, 503);
  assert.equal((await callRoute(exponentialPreviewHandler({ client: previewClient('refused') }), '/api/preview?token=good.token')).status, 401);
  assert.equal((await callRoute(exponentialPreviewHandler({ client: previewClient('good') }), '/api/preview?token=other.token')).status, 401);
});

test('the preview route takes GET and HEAD only', async () => {
  const get = exponentialPreviewHandler({ client: previewClient('good') });
  assert.equal((await callRoute(get, '/api/preview?token=good.token', 'POST')).status, 405);
  assert.equal((await callRoute(get, '/api/preview?token=good.token', 'HEAD')).status, 307);
});

test('the preview route validates maxAgeSeconds, the cookie path and the token length', async () => {
  const client = previewClient('good');
  assert.throws(() => exponentialPreviewHandler({ client, maxAgeSeconds: Number.NaN }), TypeError);
  assert.throws(() => exponentialPreviewHandler({ client, maxAgeSeconds: Number.POSITIVE_INFINITY }), TypeError);
  assert.throws(() => exponentialPreviewHandler({ client, path: 'relative' }), TypeError);
  assert.throws(() => exponentialPreviewHandler({ client, path: '/a;b' }), TypeError);
  const ok = await callRoute(exponentialPreviewHandler({ client, path: '/blog', maxAgeSeconds: 90.7 }), '/api/preview?token=good.token');
  assert.match(ok.headers.get('Set-Cookie') ?? '', /; Path=\/blog; HttpOnly; SameSite=Lax; Max-Age=90; Secure$/);
  const long = 'a'.repeat(4097);
  assert.equal((await callRoute(exponentialPreviewHandler({ client }), `/api/preview?token=${long}`)).status, 400);
  assert.equal(previewTokenOf({ cookies: { get: () => long } }), undefined);
});

test('the exit route drops the cookie and redirects to a path of this site only', async () => {
  const exit = exponentialPreviewExitHandler({ path: '/blog' });
  const left = await callRoute(exit, '/api/preview/exit?to=/news');
  assert.equal(left.status, 307);
  assert.equal(left.headers.get('Location'), '/news');
  assert.equal(left.headers.get('Set-Cookie'), 'exp_preview=; Path=/blog; HttpOnly; SameSite=Lax; Max-Age=0');
  assert.equal(left.headers.get('Cache-Control'), 'no-store');
  assert.equal((await callRoute(exit, '/api/preview/exit?to=//evil.example')).headers.get('Location'), '/');
  assert.equal((await callRoute(exit, '/api/preview/exit', 'POST')).status, 405);
  assert.throws(() => exponentialPreviewExitHandler({ cookieName: 'a;b' }), TypeError);
});

const runHandle = async (options: Parameters<typeof exponentialHandle>[0], tags: string[], response: Response, cookie?: string) =>
  exponentialHandle(options)({
    event: { locals: {}, request: new Request('https://x/'), cookies: { get: (n: string) => (cookie !== undefined && n === 'exp_preview' ? cookie : undefined) } },
    resolve: async (e) => {
      for (const t of tags) ((e.locals as Record<string, unknown>)[TAGS_LOCAL] as Set<string>).add(t);
      return response;
    },
  });

test('the handle hook tags no private, cookie-setting or non-2xx answer', async () => {
  const privateAnswer = await runHandle({}, ['c1'], new Response('x', { headers: { 'Cache-Control': 'private, max-age=0' } }));
  assert.equal(privateAnswer.headers.has('Cache-Tag'), false);
  const noStore = await runHandle({}, ['c1'], new Response('x', { headers: { 'Cache-Control': 'no-store' } }));
  assert.equal(noStore.headers.has('Cache-Tag'), false);
  const cookie = await runHandle({}, ['c1'], new Response('x', { headers: { 'Set-Cookie': 'session=1' } }));
  assert.equal(cookie.headers.has('Cache-Tag'), false);
  const notFound = await runHandle({}, ['c1'], new Response('x', { status: 404 }));
  assert.equal(notFound.headers.has('Cache-Tag'), false);
  const error = await runHandle({}, ['c1'], new Response('x', { status: 500 }));
  assert.equal(error.headers.has('Cache-Tag'), false);
  assert.equal((await runHandle({}, ['c1'], new Response('x', { headers: { 'Cache-Control': 'public, s-maxage=60' } }))).headers.get('Cache-Tag'), 'c1');
});

test('the handle hook makes a preview private: no CDN cache or tag headers, Vary: Cookie', async () => {
  const draft = await runHandle(
    { header: 'Surrogate-Key' },
    ['c1'],
    new Response('x', { headers: { 'Cache-Control': 'public, s-maxage=60', 'CDN-Cache-Control': 'max-age=600', 'Surrogate-Control': 'max-age=600', 'Surrogate-Key': 'c1', 'Cache-Tag': 'c1' } }),
    'tok.en',
  );
  assert.equal(draft.headers.get('Cache-Control'), 'private, no-store');
  for (const name of ['CDN-Cache-Control', 'Surrogate-Control', 'Surrogate-Key', 'Cache-Tag']) assert.equal(draft.headers.has(name), false, name);
  assert.equal(draft.headers.get('Vary'), 'Cookie');
});

test('the handle hook prefixes tags and validates tagPrefix and maxTags', async () => {
  assert.equal((await runHandle({ tagPrefix: 'blog-' }, ['ez-all', 'c1'], new Response('x'))).headers.get('Cache-Tag'), 'blog-ez-all,blog-c1');
  assert.equal((await runHandle({ tagPrefix: 'blog-', maxTags: 1 }, ['ez-all', 'c1'], new Response('x'))).headers.get('Cache-Tag'), 'blog-ez-all');
  assert.throws(() => exponentialHandle({ tagPrefix: 'a b' }), TypeError);
  assert.throws(() => exponentialHandle({ maxTags: Number.NaN }), TypeError);
  assert.throws(() => exponentialHandle({ maxTags: 0 }), TypeError);
  assert.throws(() => exponentialHandle({ maxTags: 2.5 }), TypeError);
});

test('the webhook route reads at most maxBodyBytes and verifies over the raw bytes', async () => {
  const post = exponentialWebhookHandler({ secret: 's', invalidate: () => undefined, maxBodyBytes: 64 });
  const big = new Request('https://x/api/revalidate', { method: 'POST', body: 'x'.repeat(65), headers: { 'X-Exponential-Timestamp': '1', 'X-Exponential-Signature': 'sha256=00' } });
  assert.equal((await post({ request: big, url: new URL(big.url) })).status, 413);
  // a body with a byte-order mark: the signature covers the bytes as sent
  const dropped: string[] = [];
  const route = exponentialWebhookHandler({ secret: 's', invalidate: (tags) => void dropped.push(...tags) });
  const json = JSON.stringify({ data: { contentEvent: { id: '1', time: 't', event: 'clear' } }, extensions: {} });
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(json)]);
  const ts = String(Math.floor(Date.now() / 1000));
  const signed = new Request('https://x/api/revalidate', { method: 'POST', body: bytes, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook('s', ts, bytes) } });
  const answer = await route({ request: signed, url: new URL(signed.url) });
  assert.notEqual(answer.status, 401, 'verified over the raw bytes');
});
