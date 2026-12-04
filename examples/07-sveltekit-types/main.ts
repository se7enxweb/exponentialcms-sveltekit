// The package's structural types accept SvelteKit's own: Handle, HandleFetch, a RequestEvent, a LoadEvent, a
// RequestHandler. The interfaces below are copied from @sveltejs/kit 2 (not installed here), as an app has them.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import {
  exponentialHandle,
  exponentialHandleFetch,
  exponentialPreviewHandler,
  exponentialQuery,
  exponentialWebhookHandler,
  type HandleEventLike,
  type ResolveLike,
  type ResolveOptionsLike,
} from '@exponentialcms/sveltekit';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- App.Locals of an app that declares nothing
interface Locals {}
interface Cookies { get(name: string): string | undefined }
interface RequestEvent { locals: Locals; request: Request; url: URL; cookies: Cookies; fetch: typeof fetch; setHeaders(headers: Record<string, string>): void }
interface LoadEvent { url: URL; fetch: typeof fetch; setHeaders(headers: Record<string, string>): void }
interface ResolveOptions { filterSerializedResponseHeaders?: (name: string, value: string) => boolean }
type Handle = (input: { event: RequestEvent; resolve: (event: RequestEvent, opts?: ResolveOptions) => Response | Promise<Response> }) => Response | Promise<Response>;
type HandleFetch = (input: { event: RequestEvent; request: Request; fetch: typeof fetch }) => Response | Promise<Response>;
type RequestHandler = (event: RequestEvent) => Response | Promise<Response>;

const client = createClient({ url: 'https://cms.example.com' });
export const handle: Handle = exponentialHandle();
export const handleFetch: HandleFetch = exponentialHandleFetch();
export const serverLoad = (event: RequestEvent) => exponentialQuery(event, client, '{ siteaccess { name } }');
export const universalLoad = (event: LoadEvent) => exponentialQuery(event, client, '{ siteaccess { name } }');
export const POST: RequestHandler = exponentialWebhookHandler({ secret: 's', invalidate: () => undefined });
export const GET: RequestHandler = exponentialPreviewHandler({ client });

// the shapes the hooks need, for your own wrappers
const options: ResolveOptionsLike = { filterSerializedResponseHeaders: () => false };
const resolve: ResolveLike<HandleEventLike> = () => new Response('x');
assert.equal((await resolve({ locals: {}, request: new Request('https://x/') }, options)).status, 200);
for (const fn of [handle, handleFetch, serverLoad, universalLoad, POST, GET]) assert.equal(typeof fn, 'function');
