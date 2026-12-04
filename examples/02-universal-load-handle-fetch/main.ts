// A universal load (+page.ts) has no event.locals: exponentialHandleFetch() collects the tags of its API answers on
// the server, and the handle hook lets the load read the API's headers when it runs again in the browser.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialHandle, exponentialHandleFetch, exponentialQuery, isApiHeader } from '@exponentialcms/sveltekit';
import { renderPage, type KitHandle, type KitHandleFetch, type KitLoadEvent } from '../_mock/kit.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: { Article: () => ({ data: { node: { name: 'Breakfast that lasts' } }, cacheTags: ['ez-all', 'c313', 'l869', 'pl557'] }) },
});
const client = createClient({ url: 'https://cms.example.com' });

// src/hooks.server.ts
const handle: KitHandle = exponentialHandle({ filterSerializedResponseHeaders: (name) => name === 'x-my-header' });
const handleFetch: KitHandleFetch = exponentialHandleFetch();

// src/routes/[...path]/+page.ts (universal)
async function load(event: KitLoadEvent) {
  const data = await exponentialQuery<{ node: { name: string } | null }>(event, client, 'query Article { node(urlAlias: "x") { name } }');
  return { title: data.node?.name ?? '' };
}

const { response, resolveOptions } = await renderPage({ url: 'https://www.example.com/x', site: site.fetch, handle, handleFetch, universalLoad: load });
show(response.headers.get('Cache-Tag'));
assert.equal(response.headers.get('Cache-Tag'), 'ez-all,c313,l869,pl557', 'tags of a universal load, through handleFetch');

// SvelteKit serializes the server's fetch answers into the page; only allowed headers can be read by the load later
const filter = resolveOptions?.filterSerializedResponseHeaders;
assert.equal(filter?.('x-exponential-cache-tags', ''), true);
assert.equal(filter?.('x-graphql-schema', ''), true);
assert.equal(filter?.('x-my-header', ''), true, 'the app filter is chained');
assert.equal(filter?.('set-cookie', ''), false);

// isApiHeader() is the rule the hook uses
for (const name of ['X-Request-Id', 'Retry-After', 'X-RateLimit-Remaining', 'X-GraphQL-Cache']) assert.equal(isApiHeader(name), true, name);
assert.equal(isApiHeader('Content-Type'), false);

// chaining your own handleFetch: exponentialHandleFetch(next) calls it, then reads the tags of its answer
const seen: string[] = [];
const chained = exponentialHandleFetch(async ({ request, fetch }) => {
  seen.push(request.url);
  return fetch(request);
});
const again = await renderPage({ url: 'https://www.example.com/x', site: site.fetch, handle: exponentialHandle(), handleFetch: chained, universalLoad: load });
assert.equal(again.response.headers.get('Cache-Tag'), 'ez-all,c313,l869,pl557');
assert.deepEqual(seen, ['https://cms.example.com/api/graphql']);
