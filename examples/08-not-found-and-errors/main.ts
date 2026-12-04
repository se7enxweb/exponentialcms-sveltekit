// What a load does with a missing node and with the client's errors (SvelteKit's error() in an app).
import assert from 'node:assert/strict';
import { createClient, ExponentialError, ExponentialGraphQLError } from '@exponentialcms/client';
import { exponentialHandle, exponentialQuery } from '@exponentialcms/sveltekit';
import { renderPage, type KitRequestEvent } from '../_mock/kit.js';
import { mockSite, show } from '../_mock/site.js';

/** SvelteKit's error(status, message) throws an HttpError; a small stand-in. */
class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
const error = (status: number, message: string): never => {
  throw new HttpError(status, message);
};

const site = mockSite({
  operations: {
    Page: (r) => (r.variables?.['alias'] === 'missing' ? { data: { node: null }, cacheTags: ['ez-all'] } : { data: { node: { name: 'Found' } }, cacheTags: ['ez-all', 'c1'] }),
    Broken: () => ({ errors: [{ message: 'Cannot query field "nope" on type "Content".', extensions: { code: 'VALIDATION' } }] }),
    Down: () => ({ status: 503, text: 'Service Unavailable' }),
  },
});
const client = createClient({ url: 'https://cms.example.com', retry: false });

async function load(event: KitRequestEvent, operation = 'Page') {
  try {
    const data = await exponentialQuery<{ node: { name: string } | null }>(event, client, `query ${operation}($alias: String!) { node(urlAlias: $alias) { name } }`, { alias: event.params['path'] ?? '' });
    if (!data.node) return error(404, 'Not found'); // a node the visitor may not read is null too
    return { title: data.node.name };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof ExponentialGraphQLError) return error(500, `the query does not fit the site: ${e.codes.join(', ')}`);
    if (e instanceof ExponentialError) return error(503, `the CMS did not answer (request ${e.requestId ?? '-'})`);
    throw e;
  }
}

const statusOf = async (path: string, operation?: string) => {
  try {
    await renderPage({ url: `https://www.example.com/${path}`, params: { path }, site: site.fetch, handle: exponentialHandle(), serverLoad: (e) => load(e, operation) });
    return 200;
  } catch (e) {
    return e instanceof HttpError ? e.status : 0;
  }
};
const results = [await statusOf('found'), await statusOf('missing'), await statusOf('x', 'Broken'), await statusOf('x', 'Down')];
show(results);
assert.deepEqual(results, [200, 404, 500, 503]);
