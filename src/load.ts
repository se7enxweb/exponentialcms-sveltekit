/**
 * Queries in SvelteKit load functions, with the purge tags of every answer collected for the page:
 *
 *   // src/hooks.server.ts
 *   import { exponentialHandle, exponentialHandleFetch } from '@exponentialcms/sveltekit';
 *   export const handle = exponentialHandle();             // Cache-Tag: ez-all,c312,l868 on the page
 *   export const handleFetch = exponentialHandleFetch();   // the tags of queries of universal loads (+page.ts) too
 *
 *   // src/routes/[...path]/+page.server.ts (or +page.ts)
 *   import { exponentialQuery } from '@exponentialcms/sveltekit';
 *   import { client } from '$lib/exponential';
 *   export const load = async (event) => ({
 *     node: (await exponentialQuery(event, client, NODE_QUERY, { urlAlias: event.params.path })).node,
 *   });
 *
 * exponentialQuery() sends the request with SvelteKit's event.fetch (so a query of a universal load runs once on the
 * server and is not repeated in the browser), without the visitor's cookies, and notes the answer's purge tags for the
 * page. exponentialHandle() writes them on the response once, whatever the number of loads (setHeaders() allows a
 * header only once), lets universal loads read the headers of the API, and keeps draft previews out of shared caches.
 */

import type { ClientResult, ExponentialClient, FetchLike, TypedDocument } from '@exponentialcms/client';
import { isPrivateCacheControl, makePrivate } from '@exponentialcms/client';
import { PREVIEW_COOKIE } from './endpoints.js';

/**
 * The key in `event.locals` where `exponentialHandle()` keeps the `Set` of cache tags of the current request
 * (`exponentialCacheTags`). Read the tags with {@link cacheTagsOf}; declare it in `App.Locals` if you want it typed.
 *
 * @example
 * ```ts
 * import type { RequestEvent } from '@sveltejs/kit';
 * import { TAGS_LOCAL } from '@exponentialcms/sveltekit';
 *
 * function tagSetOf(event: RequestEvent): Set<string> | undefined {
 *   const value = (event.locals as Record<string, unknown>)[TAGS_LOCAL];
 *   return value instanceof Set ? (value as Set<string>) : undefined;
 * }
 * ```
 */
export const TAGS_LOCAL = 'exponentialCacheTags';

/** The header the client reads the purge tags of an answer from. */
const TAG_HEADER = 'x-exponential-cache-tags';

/**
 * What {@link exponentialQuery} needs of an event: SvelteKit's `fetch`, and `locals` when there are any (a server
 * load's `RequestEvent`). A universal load's `LoadEvent` fits too; it has no `locals`, so its tags are collected by
 * {@link exponentialHandleFetch} instead.
 *
 * @example
 * ```ts
 * import { exponentialQuery, type QueryEventLike } from '@exponentialcms/sveltekit';
 *
 * // a script or test: any fetch will do
 * const event: QueryEventLike = { fetch: (input, init) => fetch(input, init) };
 * const data = await exponentialQuery(event, client, '{ siteaccess { name } }');
 * ```
 */
export interface QueryEventLike {
  fetch: FetchLike;
  /** App.Locals of a server load; a universal load has none (exponentialHandleFetch() collects its tags). */
  locals?: object;
}

/**
 * The part of SvelteKit's `RequestEvent` the hooks read: `locals`, `request`, and `cookies` (for the preview
 * cookie). SvelteKit's own `RequestEvent` fits.
 *
 * @example
 * ```ts
 * import type { HandleEventLike } from '@exponentialcms/sveltekit';
 *
 * const event: HandleEventLike = { locals: {}, request: new Request('https://www.example.com/'), cookies: { get: () => undefined } };
 * ```
 */
export interface HandleEventLike {
  locals: object;
  request: Request;
  cookies?: { get(name: string): string | undefined };
}

/**
 * The part of SvelteKit's `ResolveOptions` the handle hook passes to `resolve()`:
 * `filterSerializedResponseHeaders`.
 *
 * @example
 * ```ts
 * import { isApiHeader, type ResolveOptionsLike } from '@exponentialcms/sveltekit';
 *
 * const options: ResolveOptionsLike = { filterSerializedResponseHeaders: (name) => isApiHeader(name) };
 * ```
 */
export interface ResolveOptionsLike {
  filterSerializedResponseHeaders?(name: string, value: string): boolean;
}

/**
 * SvelteKit's `resolve(event, opts)` as the handle hook calls it.
 *
 * @example
 * ```ts
 * import type { HandleEventLike, ResolveLike } from '@exponentialcms/sveltekit';
 *
 * // a stand-in resolve for a unit test of your own hook
 * const resolve: ResolveLike<HandleEventLike> = async () => new Response('<html></html>');
 * ```
 */
export type ResolveLike<E> = (event: E, opts?: ResolveOptionsLike) => Response | Promise<Response>;

/**
 * The options of {@link exponentialHandle}: which header the tags go to, the separator, the tag limit, the preview
 * cookie, and your own filter of the response headers a universal load may read.
 *
 * @example
 * ```ts
 * import { exponentialHandle, type ExponentialHandleOptions } from '@exponentialcms/sveltekit';
 * import type { Handle } from '@sveltejs/kit';
 *
 * const options: ExponentialHandleOptions = {
 *   header: 'Surrogate-Key',  // Fastly; the separator becomes a space
 *   maxTags: 300,
 *   tagPrefix: 'blog-',       // the same prefix as the webhook route's tagPrefix
 *   previewCookie: 'exp_preview',
 *   filterSerializedResponseHeaders: (name) => name === 'x-my-header',
 * };
 * export const handle: Handle = exponentialHandle(options);
 * ```
 */
export interface ExponentialHandleOptions {
  /** The header the tags are written to (default Cache-Tag; Fastly: Surrogate-Key, joined by spaces). */
  header?: string;
  /** The separator between tags (default ',', ' ' for Surrogate-Key). */
  separator?: string;
  /** The most tags a page names; with more, only ez-all (which every change purges). A positive integer; default 500. */
  maxTags?: number;
  /**
   * Put in front of every tag (several sites in one CDN zone): letters, digits, `_ . -`. Default none. Use the same
   * value as the webhook route's `tagPrefix`.
   */
  tagPrefix?: string;
  /** The preview cookie (default exp_preview): a page rendered with it is never stored by a shared cache. */
  previewCookie?: string;
  /** The app's own filter of the response headers a universal load may read (the API's own are always allowed). */
  filterSerializedResponseHeaders?(name: string, value: string): boolean;
}

function tagSet(locals: object | undefined): Set<string> | undefined {
  const value = (locals as Record<string, unknown> | undefined)?.[TAGS_LOCAL];
  return value instanceof Set ? (value as Set<string>) : undefined;
}

/**
 * The cache tags collected for this request so far (empty outside `exponentialHandle()`).
 *
 * @param event - A RequestEvent (anything with `locals`).
 *
 * @example
 * ```ts
 * import type { RequestEvent } from '@sveltejs/kit';
 * import { cacheTagsOf, exponentialQuery } from '@exponentialcms/sveltekit';
 *
 * export async function load(event: RequestEvent) {
 *   const data = await exponentialQuery(event, client, '{ node(urlAlias: "about") { name } }');
 *   console.log(cacheTagsOf(event)); // ['ez-all', 'c58', 'l60', ...]
 *   return data;
 * }
 * ```
 */
export function cacheTagsOf(event: { locals?: object }): string[] {
  return [...(tagSet(event.locals) ?? [])];
}

/**
 * Whether a response header is one of the GraphQL API's own (`X-Exponential-*`, `X-GraphQL-*`, `X-RateLimit-*`,
 * `X-Request-Id`, `Retry-After`), which a universal load must be allowed to read after hydration. The handle hook
 * allows exactly these, plus your own filter.
 *
 * @param name - A header name, any case.
 *
 * @example
 * ```ts
 * import { isApiHeader } from '@exponentialcms/sveltekit';
 *
 * isApiHeader('X-Exponential-Cache-Tags'); // true
 * isApiHeader('set-cookie');               // false
 * ```
 */
export function isApiHeader(name: string): boolean {
  const n = name.toLowerCase();
  return n.startsWith('x-exponential-') || n.startsWith('x-graphql-') || n.startsWith('x-ratelimit-') || n === 'x-request-id' || n === 'retry-after';
}

/**
 * Runs a query with the event's `fetch` and notes the answer's purge tags for the page (in a server load); returns the
 * data, as `client.request()` does. The visitor's cookies are never sent (`credentials: 'omit'`): an answer that
 * depended on them would be cached as public. Errors are those of `@exponentialcms/client` (a GraphQL error throws).
 *
 * @param event - A server load's RequestEvent or a universal load's LoadEvent.
 * @param client - Your client; only its `with()` is used, to swap in `event.fetch`.
 * @param document - The query text or a typed document.
 * @param variables - The variables.
 *
 * @example
 * ```ts
 * import { error, type RequestEvent } from '@sveltejs/kit';
 * import { exponentialQuery } from '@exponentialcms/sveltekit';
 * import { client } from '$lib/exponential';
 *
 * const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';
 *
 * // src/routes/[...path]/+page.server.ts
 * export async function load(event: RequestEvent<{ path: string }>) {
 *   const data = await exponentialQuery<{ node: { name: string } | null }>(event, client, PAGE, { alias: event.params.path });
 *   if (!data.node) error(404, 'Not found');
 *   return { page: data.node };
 * }
 * ```
 */
export async function exponentialQuery<TData = unknown, TVariables extends Record<string, unknown> = Record<string, unknown>>(
  event: QueryEventLike,
  client: Pick<ExponentialClient, 'with'>,
  document: TypedDocument<TData, TVariables> | string,
  variables?: TVariables,
): Promise<TData> {
  const fetch: FetchLike = (input, init) => event.fetch(input, { ...init, credentials: 'omit' });
  const result: ClientResult<TData> = await client.with({ fetch }).execute<TData, TVariables>(document, variables);
  const tags = tagSet(event.locals);
  if (tags) {
    for (const tag of result.cacheTags) tags.add(tag);
  }
  return result.data;
}

/**
 * A `handleFetch` hook: notes the purge tags of every API answer that a load fetched on the server, universal loads
 * included (their LoadEvent has no `locals`). Pass `next` to chain your own `handleFetch`: it runs first, and the tags
 * are read from its answer.
 *
 * @param next - Your own handleFetch, optional.
 *
 * @example
 * ```ts
 * import type { HandleFetch } from '@sveltejs/kit';
 * import { exponentialHandleFetch } from '@exponentialcms/sveltekit';
 *
 * // src/hooks.server.ts
 * export const handleFetch: HandleFetch = exponentialHandleFetch();
 *
 * // with a hook of your own (an internal address for the CMS, for example)
 * export const handleFetchChained: HandleFetch = exponentialHandleFetch(async ({ request, fetch }) =>
 *   fetch(new Request(request.url.replace('https://cms.example.com', 'http://cms.internal'), request)),
 * );
 * ```
 */
export function exponentialHandleFetch<E extends { locals: object }>(
  next?: (input: { event: E; request: Request; fetch: (request: Request) => Promise<Response> }) => Promise<Response>,
): (input: { event: E; request: Request; fetch: (request: Request) => Promise<Response> }) => Promise<Response> {
  return async (input) => {
    const response = await (next ? next(input) : input.fetch(input.request));
    const header = response.headers.get(TAG_HEADER);
    const tags = tagSet(input.event.locals);
    if (header && tags) {
      for (const tag of header.split(/[\s,]+/)) if (/^[a-z-]+\d*$/.test(tag)) tags.add(tag);
    }
    return response;
  };
}

/**
 * A `handle` hook: starts the tag set of each request in `event.locals`, lets universal loads read the API's headers
 * (`filterSerializedResponseHeaders`), and writes the collected tags on the page's response in one header. It never
 * makes an answer more public than it is:
 * - a page rendered with the preview cookie is made private: `Cache-Control: private, no-store`, no tag header, no CDN
 *   cache header (`CDN-Cache-Control`, `Surrogate-Control` ...), and `Vary: Cookie`;
 * - a response that is private (`private` or `no-store`), sets a cookie, or is not 2xx gets no tags;
 * - a page that set the tag header itself, or collected no tags, is left as it is.
 *
 * Annotate it with SvelteKit's `Handle` type, so the event type is SvelteKit's.
 *
 * @param options - See {@link ExponentialHandleOptions}.
 * @throws TypeError when `maxTags` is not a positive integer or `tagPrefix` holds other characters than letters,
 *   digits, `_ . -`.
 *
 * @example
 * ```ts
 * import type { Handle } from '@sveltejs/kit';
 * import { sequence } from '@sveltejs/kit/hooks';
 * import { exponentialHandle } from '@exponentialcms/sveltekit';
 *
 * // src/hooks.server.ts: Cache-Tag: ez-all,c312,l868 on every page that queried the site
 * export const handle: Handle = exponentialHandle();
 *
 * // together with hooks of your own
 * const auth: Handle = async ({ event, resolve }) => resolve(event);
 * export const handleAll: Handle = sequence(auth, exponentialHandle({ header: 'Surrogate-Key' }));
 * ```
 */
export function exponentialHandle<E extends HandleEventLike>(
  options: ExponentialHandleOptions = {},
): (input: { event: E; resolve: ResolveLike<E> }) => Promise<Response> {
  const header = options.header ?? 'Cache-Tag';
  const separator = options.separator ?? (header.toLowerCase() === 'surrogate-key' ? ' ' : ',');
  const maxTags = options.maxTags ?? 500;
  if (!Number.isInteger(maxTags) || maxTags < 1) {
    throw new TypeError('maxTags is a positive integer');
  }
  const prefix = options.tagPrefix ?? '';
  if (!/^[A-Za-z0-9_.-]*$/.test(prefix)) {
    throw new TypeError('a tag prefix holds letters, digits, _ . and - only');
  }
  const previewCookie = options.previewCookie ?? PREVIEW_COOKIE;
  const appFilter = options.filterSerializedResponseHeaders;
  return async ({ event, resolve }) => {
    const tags = new Set<string>();
    (event.locals as Record<string, unknown>)[TAGS_LOCAL] = tags;
    const response = await resolve(event, {
      filterSerializedResponseHeaders: (name, value) => isApiHeader(name) || (appFilter ? appFilter(name, value) : false),
    });
    const preview = event.cookies?.get(previewCookie) !== undefined;
    if (!preview) {
      // nothing to write, the page's own header, or an answer that must not be tagged (private, a cookie, not 2xx)
      const untaggable =
        response.status < 200 ||
        response.status > 299 ||
        response.headers.has('Set-Cookie') ||
        isPrivateCacheControl(response.headers.get('Cache-Control'));
      if (tags.size === 0 || response.headers.has(header) || untaggable) {
        return response;
      }
    }
    const set = (headers: Headers): void => {
      if (preview) {
        // a draft: never in a shared cache, no CDN cache header, no tags that a purge would act on, Vary: Cookie
        makePrivate(headers);
        headers.delete(header);
      } else {
        headers.set(header, (tags.size > maxTags ? ['ez-all'] : [...tags]).map((tag) => prefix + tag).join(separator));
      }
    };
    try {
      set(response.headers);
      return response;
    } catch {
      // the headers of some responses are immutable (a fetch answer passed through): a copy carries them
      const copy = new Response(response.body, response);
      set(copy.headers);
      return copy;
    }
  };
}
