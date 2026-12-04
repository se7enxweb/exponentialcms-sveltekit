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
import { PREVIEW_COOKIE } from './endpoints.js';

/** The key in event.locals where the tags of a request are collected. */
export const TAGS_LOCAL = 'exponentialCacheTags';

/** The header the client reads the purge tags of an answer from. */
const TAG_HEADER = 'x-exponential-cache-tags';

/** What exponentialQuery() needs of a SvelteKit RequestEvent or LoadEvent (structural: no import of @sveltejs/kit). */
export interface QueryEventLike {
  fetch: FetchLike;
  /** App.Locals of a server load; a universal load has none (exponentialHandleFetch() collects its tags). */
  locals?: object;
}

/** The part of a SvelteKit RequestEvent the hooks read. */
export interface HandleEventLike {
  locals: object;
  request: Request;
  cookies?: { get(name: string): string | undefined };
}

/** The part of SvelteKit's ResolveOptions the handle hook passes. */
export interface ResolveOptionsLike {
  filterSerializedResponseHeaders?(name: string, value: string): boolean;
}

export type ResolveLike<E> = (event: E, opts?: ResolveOptionsLike) => Response | Promise<Response>;

export interface ExponentialHandleOptions {
  /** The header the tags are written to (default Cache-Tag; Fastly: Surrogate-Key, joined by spaces). */
  header?: string;
  /** The separator between tags (default ',', ' ' for Surrogate-Key). */
  separator?: string;
  /** The most tags a page names; with more, only ez-all (which every change purges). Default 500. */
  maxTags?: number;
  /** The preview cookie (default exp_preview): a page rendered with it is never stored by a shared cache. */
  previewCookie?: string;
  /** The app's own filter of the response headers a universal load may read (the API's own are always allowed). */
  filterSerializedResponseHeaders?(name: string, value: string): boolean;
}

function tagSet(locals: object | undefined): Set<string> | undefined {
  const value = (locals as Record<string, unknown> | undefined)?.[TAGS_LOCAL];
  return value instanceof Set ? (value as Set<string>) : undefined;
}

/** The tags collected for this request so far. */
export function cacheTagsOf(event: { locals?: object }): string[] {
  return [...(tagSet(event.locals) ?? [])];
}

/** The response headers of the GraphQL API, which a universal load must be allowed to read. */
export function isApiHeader(name: string): boolean {
  const n = name.toLowerCase();
  return n.startsWith('x-exponential-') || n.startsWith('x-graphql-') || n.startsWith('x-ratelimit-') || n === 'x-request-id' || n === 'retry-after';
}

/**
 * Runs a query with the event's fetch and notes its purge tags for the page; returns the data, as client.request().
 * The visitor's cookies are never sent (credentials: 'omit'): an answer that depended on them would be cached as public.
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
 * A handleFetch hook: notes the purge tags of every answer of the API that a load fetched on the server, universal
 * loads included (their LoadEvent has no locals). Give `next` to chain the app's own handleFetch.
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

/** A handle hook: starts the tag set of each request and writes the tags on the page's response. */
export function exponentialHandle<E extends HandleEventLike>(
  options: ExponentialHandleOptions = {},
): (input: { event: E; resolve: ResolveLike<E> }) => Promise<Response> {
  const header = options.header ?? 'Cache-Tag';
  const separator = options.separator ?? (header.toLowerCase() === 'surrogate-key' ? ' ' : ',');
  const maxTags = Math.max(1, options.maxTags ?? 500);
  const previewCookie = options.previewCookie ?? PREVIEW_COOKIE;
  const appFilter = options.filterSerializedResponseHeaders;
  return async ({ event, resolve }) => {
    const tags = new Set<string>();
    (event.locals as Record<string, unknown>)[TAGS_LOCAL] = tags;
    const response = await resolve(event, {
      filterSerializedResponseHeaders: (name, value) => isApiHeader(name) || (appFilter ? appFilter(name, value) : false),
    });
    const preview = event.cookies?.get(previewCookie) !== undefined;
    if (!preview && (tags.size === 0 || response.headers.has(header))) {
      return response;
    }
    const set = (headers: Headers): void => {
      if (preview) {
        // a draft: never in a shared cache, and no tags that a purge would act on
        headers.set('Cache-Control', 'private, no-store');
        headers.delete(header);
      } else {
        headers.set(header, (tags.size > maxTags ? ['ez-all'] : [...tags]).join(separator));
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
