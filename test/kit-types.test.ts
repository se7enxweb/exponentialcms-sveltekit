/**
 * Compile-time check against the shapes of SvelteKit 2's hook and load types (copied from @sveltejs/kit, which is not
 * a dependency): App.Locals is an interface, resolve takes ResolveOptions, a universal LoadEvent has no locals.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialHandle, exponentialHandleFetch, exponentialQuery } from '../src/index.js';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- App.Locals of an app that declares nothing
interface Locals {}
interface Cookies { get(name: string): string | undefined }
interface RequestEvent { locals: Locals; request: Request; url: URL; cookies: Cookies; fetch: typeof fetch; setHeaders(headers: Record<string, string>): void }
interface LoadEvent { url: URL; fetch: typeof fetch; setHeaders(headers: Record<string, string>): void }
interface ResolveOptions {
  transformPageChunk?: (input: { html: string; done: boolean }) => string | undefined | Promise<string | undefined>;
  filterSerializedResponseHeaders?: (name: string, value: string) => boolean;
  preload?: (input: { type: 'font' | 'css' | 'js' | 'asset'; path: string }) => boolean;
}
type Handle = (input: { event: RequestEvent; resolve: (event: RequestEvent, opts?: ResolveOptions) => Response | Promise<Response> }) => Response | Promise<Response>;
type HandleFetch = (input: { event: RequestEvent; request: Request; fetch: typeof fetch }) => Response | Promise<Response>;

const handle: Handle = exponentialHandle();
const handleFetch: HandleFetch = exponentialHandleFetch();
const client = createClient({ url: 'https://www.example.com' });
const serverLoad = (event: RequestEvent) => exponentialQuery(event, client, '{ node(id: 2) { id } }');
const universalLoad = (event: LoadEvent) => exponentialQuery(event, client, '{ node(id: 2) { id } }');

test('the hooks and queries take the types of SvelteKit', () => {
  assert.equal(typeof handle, 'function');
  assert.equal(typeof handleFetch, 'function');
  assert.equal(typeof serverLoad, 'function');
  assert.equal(typeof universalLoad, 'function');
});
