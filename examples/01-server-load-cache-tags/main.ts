// A server load (+page.server.ts) queries the site with exponentialQuery(); the handle hook writes the purge tags of
// every answer on the page's response, once.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { cacheTagsOf, exponentialHandle, exponentialQuery, TAGS_LOCAL } from '@exponentialcms/sveltekit';
import { renderPage, type KitHandle, type KitRequestEvent } from '../_mock/kit.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: {
    Page: (r) => ({ data: { node: { name: `Page ${String(r.variables?.['alias'])}` } }, cacheTags: ['ez-all', 'c312', 'ct16', 'l868', 'pl556'] }),
    Menu: () => ({ data: { children: { nodes: [{ name: 'News' }, { name: 'About' }] } }, cacheTags: ['ez-all', 'pl2', 'c58', 'l60'] }),
  },
});

// src/lib/exponential.ts: the client's own fetch is never used here; exponentialQuery() swaps in event.fetch
const client = createClient({ url: 'https://cms.example.com', siteaccess: 'site' });

// src/hooks.server.ts
const handle: KitHandle = exponentialHandle();

// src/routes/[...path]/+page.server.ts
const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';
const MENU = 'query Menu { children(parentId: 2) { nodes { name } } }';
async function load(event: KitRequestEvent) {
  const [page, menu] = await Promise.all([
    exponentialQuery<{ node: { name: string } | null }>(event, client, PAGE, { alias: event.params['path'] ?? '' }),
    exponentialQuery<{ children: { nodes: { name: string }[] } }>(event, client, MENU),
  ]);
  // the tags collected so far for this request (both queries)
  assert.deepEqual(cacheTagsOf(event).sort(), ['c312', 'c58', 'ct16', 'ez-all', 'l60', 'l868', 'pl2', 'pl556']);
  assert.ok(event.locals[TAGS_LOCAL] instanceof Set);
  return { page: page.node, menu: menu.children.nodes };
}

const { response, data } = await renderPage({
  url: 'https://www.example.com/news/ten-minutes',
  params: { path: 'news/ten-minutes' },
  site: site.fetch,
  handle,
  serverLoad: load,
  render: (d) => `<h1>${d.page?.name ?? ''}</h1>`,
});
show(response.headers.get('Cache-Tag'), data);
assert.equal(data?.page?.name, 'Page news/ten-minutes');
assert.equal(response.headers.get('Cache-Tag')?.split(',').sort().join(','), 'c312,c58,ct16,ez-all,l60,l868,pl2,pl556');
assert.equal(site.requests.length, 2);
assert.equal(site.requests[0]?.headers.get('X-Siteaccess'), 'site');
