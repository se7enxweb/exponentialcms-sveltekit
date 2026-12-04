// exponentialQuery() never sends the visitor's cookies, takes typed documents, and works outside the hook too.
import assert from 'node:assert/strict';
import { createClient, gql } from '@exponentialcms/client';
import { exponentialQuery, type QueryEventLike } from '@exponentialcms/sveltekit';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({ operations: { Typed: (r) => ({ data: { node: { id: Number(r.variables?.['id']), name: 'Typed' } }, cacheTags: ['c1'] }) } });
const client = createClient({ url: 'https://cms.example.com' });

const credentials: (RequestCredentials | undefined)[] = [];
// a minimal event: SvelteKit's event.fetch would also forward the visitor's cookies to same-site requests
const event: QueryEventLike = {
  fetch: (input, init) => {
    credentials.push(init.credentials);
    return site.fetch(input, init);
  },
};

const Typed = gql<{ node: { id: number; name: string } | null }, { id: number }>`
  query Typed($id: Int!) { node(id: $id) { id name } }
`;
const data = await exponentialQuery(event, client, Typed, { id: 868 });
show(data, credentials);
assert.equal(data.node?.id, 868);
assert.deepEqual(credentials, ['omit'], 'an answer that depended on cookies would be cached as public');

// without locals (a universal load, a script) the query works; the tags are simply not collected here
assert.equal(site.requests.length, 1);
