/**
 * Server routes for SvelteKit: the endpoint of Exponential's webhooks and the draft preview route.
 *
 *   // src/routes/api/revalidate/+server.ts
 *   import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';
 *   import { env } from '$env/dynamic/private';
 *   export const POST = exponentialWebhookHandler({ secret: env.EXPONENTIAL_WEBHOOK_SECRET,
 *                                                   invalidate: (tags) => cdn.purgeTags(tags) });
 *
 *   // src/routes/api/preview/+server.ts: /api/preview?token=<preview token>&to=/path
 *   export const GET = exponentialPreviewHandler({ client });
 *   // src/routes/api/preview/exit/+server.ts: /api/preview/exit?to=/path
 *   export const GET = exponentialPreviewExitHandler();
 *
 *   // a load function of the page: the draft while the cookie is there
 *   const token = previewTokenOf(event);
 *   const data = token ? await client.request(PREVIEW_QUERY, { token }) : await exponentialQuery(event, client, PAGE_QUERY);
 */

import {
  createPreviewExitHandler,
  createPreviewHandler,
  createWebhookReceiver,
  webhookResponse,
  type ExponentialClient,
  type WebhookReceiverOptions,
} from '@exponentialcms/client';

/**
 * The default name of the preview cookie: `exp_preview`.
 *
 * @example
 * ```ts
 * import type { RequestEvent } from '@sveltejs/kit';
 * import { PREVIEW_COOKIE } from '@exponentialcms/sveltekit';
 *
 * const inPreview = (event: RequestEvent) => event.cookies.get(PREVIEW_COOKIE) !== undefined;
 * ```
 */
export const PREVIEW_COOKIE = 'exp_preview';

/**
 * A `+server.ts` request handler, as the route helpers return it (structural; SvelteKit's `RequestHandler` accepts
 * it).
 *
 * @example
 * ```ts
 * import type { RequestHandler } from '@sveltejs/kit';
 * import { exponentialWebhookHandler, type RequestHandlerLike } from '@exponentialcms/sveltekit';
 *
 * const handler: RequestHandlerLike = exponentialWebhookHandler({ secret: 'secret', invalidate: () => undefined });
 * export const POST: RequestHandler = handler;
 * ```
 */
export type RequestHandlerLike = (event: { request: Request; url: URL }) => Promise<Response>;

/**
 * The POST handler of the webhook route: `createWebhookReceiver()` of `@exponentialcms/client` as a `+server.ts`
 * handler, so it behaves like the client version the app installs. It verifies the signature and the timestamp,
 * drops a delivery it has handled before, and calls `invalidate` with the event's cache tags. Answers 204, 200
 * (duplicate), 400, 401 or 405; current client versions also read at most `maxBodyBytes` (413 beyond) and verify
 * over the raw bytes.
 *
 * @param options - The receiver's options (`secret`, `invalidate`, `tagPrefix`, `onEvent`, `toleranceSeconds`,
 *   `rememberDeliveries`, `maxBodyBytes`).
 * @throws TypeError when the secret is empty.
 *
 * @example
 * ```ts
 * import { env } from '$env/dynamic/private';
 * import { exponentialWebhookHandler } from '@exponentialcms/sveltekit';
 *
 * // src/routes/api/revalidate/+server.ts
 * export const POST = exponentialWebhookHandler({
 *   secret: env['EXPONENTIAL_WEBHOOK_SECRET'] ?? '',
 *   invalidate: (tags) => cdn.purgeTags(tags),
 * });
 * ```
 */
export function exponentialWebhookHandler(options: WebhookReceiverOptions): RequestHandlerLike {
  const receive = createWebhookReceiver(options);
  return async ({ request }) => webhookResponse(await receive(request));
}

/**
 * A path on this site to redirect to: absolute paths only, never another host. Control characters and backslashes
 * are refused, and dot segments are resolved first (`/..//evil.com` is `//evil.com`, refused). Anything refused
 * gives `/`.
 *
 * @param to - The requested target.
 *
 * @example
 * ```ts
 * import { safeRedirectPath } from '@exponentialcms/sveltekit';
 *
 * safeRedirectPath('/news?page=2');         // '/news?page=2'
 * safeRedirectPath('//evil.example');       // '/'
 * safeRedirectPath('https://evil.example'); // '/'
 * ```
 */
export function safeRedirectPath(to: string | null): string {
  // eslint-disable-next-line no-control-regex -- control characters are what is refused here
  if (!to || !to.startsWith('/') || /[\u0000-\u001f\u007f\\]/.test(to)) {
    return '/';
  }
  const base = 'https://same.invalid';
  let url: URL;
  try {
    url = new URL(to, base);
  } catch {
    return '/';
  }
  if (url.origin !== base) {
    return '/';
  }
  // dot segments collapse (/..//evil.com is //evil.com): a result that starts like another host is refused too
  const out = url.pathname + url.search + url.hash;
  return out.startsWith('//') || out.startsWith('/\\') ? '/' : out;
}

/**
 * The options of {@link exponentialPreviewHandler}.
 *
 * @example
 * ```ts
 * import type { PreviewHandlerOptions } from '@exponentialcms/sveltekit';
 *
 * const options: PreviewHandlerOptions = { client, maxAgeSeconds: 900, cookieName: 'exp_preview', secure: true, path: '/' };
 * ```
 */
export interface PreviewHandlerOptions {
  /** Checks the token: a client of the site (a preview needs no sign-in). */
  client: Pick<ExponentialClient, 'request'>;
  /** Seconds the cookie lives (default 600; the token's own expiry still applies). */
  maxAgeSeconds?: number;
  /** The cookie name (default exp_preview). */
  cookieName?: string;
  /** The Secure flag of the cookie (default: when the request is https; set true behind a proxy that ends TLS). */
  secure?: boolean;
  /** The cookie's Path (default /): an absolute path of letters, digits, `_ . / -`. */
  path?: string;
}

/**
 * The GET handler of the preview route (`/api/preview?token=<token>&to=/path`): checks the token with the site
 * (`preview(token:)`), keeps it in an `HttpOnly`, `SameSite=Lax` cookie and redirects (307) to the path, a path of this
 * site only. It is the client's `createPreviewHandler()` as a `+server.ts` handler. Answers: 400 without a well-formed
 * token (letters, digits, `_ . -`, at most 4096 characters), 401 when the site refuses the token, 503 when the site
 * cannot be asked (network, 5xx, rate limit, timeout), 405 for a method other than GET and HEAD. Every answer is
 * `Cache-Control: no-store`.
 *
 * @param options - See {@link PreviewHandlerOptions}.
 * @throws TypeError for a cookie name with other characters than letters, digits, `_` and `-`, a cookie path that is
 *   not an absolute path of letters, digits, `_ . / -`, or a `maxAgeSeconds` that is not a finite number.
 *
 * @example
 * ```ts
 * import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';
 * import { client } from '$lib/exponential';
 *
 * // src/routes/api/preview/+server.ts
 * export const GET = exponentialPreviewHandler({ client });
 * export const HEAD = GET;
 * ```
 */
export function exponentialPreviewHandler(options: PreviewHandlerOptions): RequestHandlerLike {
  const handle = createPreviewHandler({
    client: options.client,
    ...(options.maxAgeSeconds === undefined ? {} : { maxAgeSeconds: options.maxAgeSeconds }),
    ...(options.cookieName === undefined ? {} : { cookieName: options.cookieName }),
    ...(options.secure === undefined ? {} : { secure: options.secure }),
    ...(options.path === undefined ? {} : { path: options.path }),
  });
  return async ({ request }) => handle(request);
}

/**
 * The options of {@link exponentialPreviewExitHandler}: the cookie it drops, as given to
 * {@link exponentialPreviewHandler}.
 *
 * @example
 * ```ts
 * import type { PreviewExitOptions } from '@exponentialcms/sveltekit';
 *
 * const options: PreviewExitOptions = { cookieName: 'exp_preview', path: '/' };
 * ```
 */
export interface PreviewExitOptions {
  /** The cookie name (default exp_preview). */
  cookieName?: string;
  /** The cookie's Path (default /). */
  path?: string;
}

/**
 * The GET handler that ends a preview (`/api/preview/exit?to=/path`): drops the preview cookie (`Max-Age=0`) and
 * redirects (307) to the path, a path of this site only. 405 for a method other than GET and HEAD. Every answer is
 * `Cache-Control: no-store`.
 *
 * @param options - See {@link PreviewExitOptions}.
 * @throws TypeError for an invalid cookie name or path, as {@link exponentialPreviewHandler}.
 *
 * @example
 * ```ts
 * import { exponentialPreviewExitHandler } from '@exponentialcms/sveltekit';
 *
 * // src/routes/api/preview/exit/+server.ts
 * export const GET = exponentialPreviewExitHandler();
 * ```
 */
export function exponentialPreviewExitHandler(options: PreviewExitOptions = {}): RequestHandlerLike {
  const exit = createPreviewExitHandler({
    ...(options.cookieName === undefined ? {} : { cookieName: options.cookieName }),
    ...(options.path === undefined ? {} : { path: options.path }),
  });
  return async ({ request }) =>
    request.method === 'GET' || request.method === 'HEAD'
      ? exit(request)
      : new Response('GET only', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' } });
}

/**
 * The preview token of a request's cookie (`event.cookies`), or `undefined`; only a well-formed token is returned.
 * Query `preview(token:)` with it to read the draft.
 *
 * @param event - Anything with SvelteKit's `cookies`.
 * @param cookieName - Default `exp_preview`.
 *
 * @example
 * ```ts
 * import type { RequestEvent } from '@sveltejs/kit';
 * import { exponentialQuery, previewTokenOf } from '@exponentialcms/sveltekit';
 *
 * export async function load(event: RequestEvent) {
 *   const token = previewTokenOf(event);
 *   return token
 *     ? client.request('query Draft($token: String!) { preview(token: $token) { name } }', { token })
 *     : exponentialQuery(event, client, '{ node(urlAlias: "news") { name } }');
 * }
 * ```
 */
export function previewTokenOf(event: { cookies: { get(name: string): string | undefined } }, cookieName = PREVIEW_COOKIE): string | undefined {
  const token = event.cookies.get(cookieName);
  return token && /^[\w.-]{1,4096}$/.test(token) ? token : undefined;
}
