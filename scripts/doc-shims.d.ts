// Module shims for the documentation's code blocks: SvelteKit is not installed in this repository, so the parts of
// '@sveltejs/kit' and of SvelteKit's virtual modules the docs import are declared here, with SvelteKit 2's shapes.

declare module '@sveltejs/kit' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- App.Locals of an app that declares nothing
  export interface Locals {}
  export interface Cookies {
    get(name: string): string | undefined;
  }
  export interface RequestEvent<Params extends Record<string, string> = Record<string, string>> {
    locals: Locals;
    request: Request;
    url: URL;
    params: Params;
    cookies: Cookies;
    fetch: typeof fetch;
    setHeaders(headers: Record<string, string>): void;
  }
  export interface LoadEvent<Params extends Record<string, string> = Record<string, string>> {
    url: URL;
    params: Params;
    fetch: typeof fetch;
    setHeaders(headers: Record<string, string>): void;
  }
  export interface ResolveOptions {
    filterSerializedResponseHeaders?: (name: string, value: string) => boolean;
  }
  export type Handle = (input: { event: RequestEvent; resolve: (event: RequestEvent, opts?: ResolveOptions) => Response | Promise<Response> }) => Response | Promise<Response>;
  export type HandleFetch = (input: { event: RequestEvent; request: Request; fetch: typeof fetch }) => Response | Promise<Response>;
  export type RequestHandler = (event: RequestEvent) => Response | Promise<Response>;
  export function error(status: number, message?: string): never;
  export function redirect(status: number, location: string): never;
}

declare module '@sveltejs/kit/hooks' {
  import type { Handle } from '@sveltejs/kit';
  export function sequence(...handlers: Handle[]): Handle;
}

declare module '$env/dynamic/private' {
  export const env: Record<string, string | undefined>;
}

declare module '$lib/exponential' {
  import type { ExponentialClient } from '@exponentialcms/client';
  export const client: ExponentialClient;
  /** One client per language, as docs/i18n.md builds them. */
  export const clients: Record<string, ExponentialClient>;
}
