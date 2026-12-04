// Draft previews: the preview route sets the cookie, the page reads the draft, the handle hook keeps it private, and
// the exit route ends it.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import {
  exponentialHandle,
  exponentialPreviewExitHandler,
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
// GET and HEAD only
assert.equal((await GET(routeEvent('https://www.example.com/api/preview?token=exp1.draft', { method: 'POST' }))).status, 405);
// a site that cannot be asked: 503, so editors know to try again (401 means the token itself was refused)
const down = createClient({ url: 'https://cms.example.com', fetch: async () => { throw new TypeError('fetch failed'); }, retry: false });
assert.equal((await exponentialPreviewHandler({ client: down })(routeEvent('https://www.example.com/api/preview?token=exp1.draft'))).status, 503);
// options are checked when the route is made
assert.throws(() => exponentialPreviewHandler({ client, maxAgeSeconds: Number.NaN }), TypeError);
assert.throws(() => exponentialPreviewHandler({ client, path: 'blog' }), TypeError);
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
assert.equal(previewed.response.headers.get('Vary'), 'Cookie');

// CDN cache headers the page set are dropped too: a CDN that reads them would keep the draft
const withCdn = await renderPage({ url: 'https://www.example.com/news', cookies: { [PREVIEW_COOKIE]: 'exp1.draft' }, site: site.fetch, handle, serverLoad: load, pageHeaders: { 'CDN-Cache-Control': 'max-age=600', 'Surrogate-Control': 'max-age=600' } });
assert.equal(withCdn.response.headers.has('CDN-Cache-Control') || withCdn.response.headers.has('Surrogate-Control'), false);

// src/routes/api/preview/exit/+server.ts: drops the cookie and goes back to a path of this site
const exit = exponentialPreviewExitHandler();
const left = await exit(routeEvent('https://www.example.com/api/preview/exit?to=/news'));
assert.equal(left.status, 307);
assert.equal(left.headers.get('Location'), '/news');
assert.equal(left.headers.get('Set-Cookie'), `${PREVIEW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);

// only a well-formed token is returned
assert.equal(previewTokenOf({ cookies: { get: () => 'x;y' } }), undefined);
