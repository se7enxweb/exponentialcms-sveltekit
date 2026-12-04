/**
 * A stand-in for the part of SvelteKit these examples need, because @sveltejs/kit is not installed here: one request
 * goes through `handle` -> `resolve` -> your load function -> `event.fetch` -> `handleFetch` -> the mock site, the way
 * SvelteKit runs a server-rendered page. It keeps SvelteKit's shapes (RequestEvent with locals and cookies, a
 * universal LoadEvent without locals, ResolveOptions with filterSerializedResponseHeaders), so the code of an example
 * is the code of an app. In an app, delete this file: SvelteKit does all of it.
 */
import type { FetchLike } from '@exponentialcms/client';

/** The part of SvelteKit's RequestEvent the examples use. */
export interface KitRequestEvent {
  locals: Record<string, unknown>;
  request: Request;
  url: URL;
  params: Record<string, string>;
  cookies: { get(name: string): string | undefined };
  fetch: typeof fetch;
  setHeaders(headers: Record<string, string>): void;
}

/** A universal load's LoadEvent (+page.ts): no locals, no cookies. */
export interface KitLoadEvent {
  url: URL;
  params: Record<string, string>;
  fetch: typeof fetch;
  setHeaders(headers: Record<string, string>): void;
}

export interface KitResolveOptions {
  filterSerializedResponseHeaders?(name: string, value: string): boolean;
}

export type KitHandle = (input: {
  event: KitRequestEvent;
  resolve: (event: KitRequestEvent, opts?: KitResolveOptions) => Response | Promise<Response>;
}) => Response | Promise<Response>;

export type KitHandleFetch = (input: { event: KitRequestEvent; request: Request; fetch: (request: Request) => Promise<Response> }) => Promise<Response>;

export interface RenderOptions<TData> {
  /** The page address. */
  url: string;
  /** Route parameters, as SvelteKit derives them from the route (`[...path]`). */
  params?: Record<string, string>;
  /** The visitor's cookies. */
  cookies?: Record<string, string>;
  /** The site the API requests reach (examples/_mock/site.ts). */
  site: FetchLike;
  /** src/hooks.server.ts `handle` (none: the page is resolved directly). */
  handle?: KitHandle;
  /** src/hooks.server.ts `handleFetch`. */
  handleFetch?: KitHandleFetch;
  /** A server load (+page.server.ts), which gets the RequestEvent ... */
  serverLoad?: (event: KitRequestEvent) => Promise<TData>;
  /** ... or a universal load (+page.ts), which gets a LoadEvent without locals. */
  universalLoad?: (event: KitLoadEvent) => Promise<TData>;
  /** Renders the page (the +page.svelte of an app). */
  render?: (data: TData) => string;
  /** Headers the page itself sets on its response. */
  pageHeaders?: Record<string, string>;
  /** The status of the page's response (default 200; an error page is 404 or 500). */
  status?: number;
}

export interface Rendered<TData> {
  response: Response;
  data: TData | undefined;
  /** What the handle hook passed to resolve(). */
  resolveOptions: KitResolveOptions | undefined;
  /** Every request the loads sent through event.fetch. */
  fetched: Request[];
}

/** Runs one page request through the hooks and a load function, as SvelteKit does on the server. */
export async function renderPage<TData>(options: RenderOptions<TData>): Promise<Rendered<TData>> {
  const url = new URL(options.url);
  const cookies = options.cookies ?? {};
  const fetched: Request[] = [];
  let data: TData | undefined;
  let resolveOptions: KitResolveOptions | undefined;
  const toSite = async (request: Request): Promise<Response> => {
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text();
    return options.site(request.url, { method: request.method, headers: request.headers, ...(body === undefined ? {} : { body }) });
  };
  const event: KitRequestEvent = {
    locals: {},
    request: new Request(url, { headers: Object.keys(cookies).length ? { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } : {} }),
    url,
    params: options.params ?? {},
    cookies: { get: (name) => cookies[name] },
    // event.fetch: SvelteKit passes server-side requests to other hosts through handleFetch
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      fetched.push(request.clone());
      return options.handleFetch ? options.handleFetch({ event, request, fetch: toSite }) : toSite(request);
    }) as typeof fetch,
    setHeaders: () => undefined,
  };
  const resolve = async (e: KitRequestEvent, opts?: KitResolveOptions): Promise<Response> => {
    resolveOptions = opts;
    if (options.serverLoad) data = await options.serverLoad(e);
    if (options.universalLoad) data = await options.universalLoad({ url: e.url, params: e.params, fetch: e.fetch, setHeaders: e.setHeaders });
    const html = options.render && data !== undefined ? options.render(data) : '<!doctype html>';
    return new Response(html, { status: options.status ?? 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...(options.pageHeaders ?? {}) } });
  };
  const response = options.handle ? await options.handle({ event, resolve }) : await resolve(event);
  return { response, data, resolveOptions, fetched };
}

/** The `{ request, url }` a +server.ts handler gets, for a request to `href`. */
export function routeEvent(href: string, init?: RequestInit): { request: Request; url: URL } {
  const request = new Request(href, init);
  return { request, url: new URL(request.url) };
}
