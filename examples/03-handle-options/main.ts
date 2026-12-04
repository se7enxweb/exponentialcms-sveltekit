// The options of exponentialHandle(): another header (Fastly), a separator, the tag limit, and what it leaves alone.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialHandle, exponentialQuery } from '@exponentialcms/sveltekit';
import { renderPage, type KitRequestEvent } from '../_mock/kit.js';
import { mockSite, show } from '../_mock/site.js';

const many = Array.from({ length: 40 }, (_, i) => `c${i + 1}`);
const site = mockSite({
  operations: {
    Small: () => ({ data: { ok: true }, cacheTags: ['ez-all', 'c1', 'l2'] }),
    Big: () => ({ data: { ok: true }, cacheTags: ['ez-all', ...many] }),
  },
});
const client = createClient({ url: 'https://cms.example.com' });
const loadOf = (name: string) => (event: KitRequestEvent) => exponentialQuery(event, client, `query ${name} { ok }`);

// Fastly: Surrogate-Key, separated by spaces (the default separator for that header)
const fastly = await renderPage({ url: 'https://www.example.com/', site: site.fetch, handle: exponentialHandle({ header: 'Surrogate-Key' }), serverLoad: loadOf('Small') });
assert.equal(fastly.response.headers.get('Surrogate-Key'), 'ez-all c1 l2');

// any header and separator (Akamai's Edge-Cache-Tag takes commas)
const akamai = await renderPage({ url: 'https://www.example.com/', site: site.fetch, handle: exponentialHandle({ header: 'Edge-Cache-Tag', separator: ',' }), serverLoad: loadOf('Small') });
assert.equal(akamai.response.headers.get('Edge-Cache-Tag'), 'ez-all,c1,l2');

// more tags than maxTags: only ez-all, which every content change purges
const limited = await renderPage({ url: 'https://www.example.com/', site: site.fetch, handle: exponentialHandle({ maxTags: 20 }), serverLoad: loadOf('Big') });
show(limited.response.headers.get('Cache-Tag'));
assert.equal(limited.response.headers.get('Cache-Tag'), 'ez-all');

// a header the page set itself wins
const own = await renderPage({ url: 'https://www.example.com/', site: site.fetch, handle: exponentialHandle(), serverLoad: loadOf('Small'), pageHeaders: { 'Cache-Tag': 'my-page' } });
assert.equal(own.response.headers.get('Cache-Tag'), 'my-page');

// a page without API queries gets no header at all
const none = await renderPage({ url: 'https://www.example.com/', site: site.fetch, handle: exponentialHandle() });
assert.equal(none.response.headers.has('Cache-Tag'), false);
