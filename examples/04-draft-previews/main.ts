// Draft previews: the preview route sets the cookie, the page reads the draft, the handle hook keeps it private.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import {
  exponentialHandle,
  exponentialPreviewHandler,
  exponentialQuery,
  PREVIEW_COOKIE,
  previewTokenOf,
  safeRedirectPath,
  type PreviewHandlerOptions,
} from '@exponentialcms/sveltekit';
import { renderPage, routeEvent, type KitHandle, type KitRequestEvent } from '../_mock/kit.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: {
    ExponentialPreviewCheck: (r) => ({ data: { preview: r.variables?.['token'] === 'exp1.draft' ? { id: 59338 } : null } }),
    Draft: () => ({ data: { preview: { name: 'News and stories (draft)' } } }),
    Page: () => ({ data: { node: { name: 'News' } }, cacheTags: ['ez-all', 'c59338', 'l57446'] }),
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });

// src/routes/api/preview/+server.ts
const options: PreviewHandlerOptions = { client, maxAgeSeconds: 900 };
const GET = exponentialPreviewHandler(options);
const entered = await GET(routeEvent('https://www.example.com/api/preview?token=exp1.draft&to=/news'));
show(entered.status, entered.headers.get('Set-Cookie'));
assert.equal(entered.status, 307);
assert.equal(entered.headers.get('Location'), '/news');
assert.equal(entered.headers.get('Set-Cookie'), `${PREVIEW_COOKIE}=exp1.draft; Path=/; HttpOnly; SameSite=Lax; Max-Age=900; Secure`);
assert.equal(entered.headers.get('Cache-Control'), 'no-store');

// refused tokens and off-site targets
assert.equal((await GET(routeEvent('https://www.example.com/api/preview?token=exp1.forged'))).status, 401);
assert.equal((await GET(routeEvent('https://www.example.com/api/preview'))).status, 400);
assert.equal((await GET(routeEvent('https://www.example.com/api/preview?token=exp1.draft&to=https://evil.example'))).headers.get('Location'), '/');
assert.equal(safeRedirectPath('/..//evil.example'), '/');

// behind a proxy that ends TLS the route sees http: pass secure: true
const proxied = exponentialPreviewHandler({ client, secure: true, cookieName: 'my_preview' });
const viaProxy = await proxied(routeEvent('http://internal:3000/api/preview?token=exp1.draft'));
assert.match(viaProxy.headers.get('Set-Cookie') ?? '', /^my_preview=exp1\.draft; .*; Secure$/);

// src/routes/[...path]/+page.server.ts: the draft while the cookie is there
async function load(event: KitRequestEvent) {
  const token = previewTokenOf(event);
  if (token) {
    const draft = await client.request<{ preview: { name: string } | null }>('query Draft($token: String!) { preview(token: $token) { name } }', { token });
    return { title: draft.preview?.name ?? '', draft: true };
  }
  const page = await exponentialQuery<{ node: { name: string } | null }>(event, client, 'query Page { node(urlAlias: "news") { name } }');
  return { title: page.node?.name ?? '', draft: false };
}

const handle: KitHandle = exponentialHandle();
const published = await renderPage({ url: 'https://www.example.com/news', site: site.fetch, handle, serverLoad: load, pageHeaders: { 'Cache-Control': 'public, s-maxage=300' } });
assert.equal(published.data?.draft, false);
assert.equal(published.response.headers.get('Cache-Tag'), 'ez-all,c59338,l57446');

const previewed = await renderPage({ url: 'https://www.example.com/news', cookies: { [PREVIEW_COOKIE]: 'exp1.draft' }, site: site.fetch, handle, serverLoad: load, pageHeaders: { 'Cache-Control': 'public, s-maxage=300' } });
assert.equal(previewed.data?.title, 'News and stories (draft)');
assert.equal(previewed.response.headers.get('Cache-Control'), 'private, no-store', 'a draft never reaches a shared cache');
assert.equal(previewed.response.headers.has('Cache-Tag'), false);

// only a well-formed token is returned
assert.equal(previewTokenOf({ cookies: { get: () => 'x;y' } }), undefined);
