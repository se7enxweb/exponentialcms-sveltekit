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
 *
 *   // a load function of the page: the draft while the cookie is there
 *   const token = previewTokenOf(event);
 *   const data = token ? await client.request(PREVIEW_QUERY, { token }) : await exponentialQuery(event, client, PAGE_QUERY);
 */

import { createWebhookReceiver, webhookResponse, type ExponentialClient, type WebhookReceiverOptions } from '@exponentialcms/client';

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
 * const options: PreviewHandlerOptions = { client, maxAgeSeconds: 900, cookieName: 'exp_preview', secure: true };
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
}

/**
 * The GET handler of the preview route (`/api/preview?token=<token>&to=/path`): checks the token with the site
 * (`preview(token:)`), keeps it in an `HttpOnly`, `SameSite=Lax` cookie (`Path=/`) and redirects (307) to the path, a
 * path of this site only. 400 without a well-formed token (letters, digits, `_ . -`), 401 when the site refuses it or
 * cannot be asked. Every answer is `Cache-Control: no-store`.
 *
 * @param options - See {@link PreviewHandlerOptions}.
 * @throws TypeError for a cookie name with other characters than letters, digits, `_` and `-`.
 *
 * @example
 * ```ts
 * import { exponentialPreviewHandler } from '@exponentialcms/sveltekit';
 * import { client } from '$lib/exponential';
 *
 * // src/routes/api/preview/+server.ts
 * export const GET = exponentialPreviewHandler({ client });
 * ```
 */
export function exponentialPreviewHandler(options: PreviewHandlerOptions): RequestHandlerLike {
  const cookie = options.cookieName ?? PREVIEW_COOKIE;
  if (!/^[\w-]+$/.test(cookie)) {
    throw new TypeError('the cookie name may hold letters, digits, _ and - only');
  }
  const refuse = (text: string, status: number) => new Response(text, { status, headers: { 'Cache-Control': 'no-store' } });
  const maxAge = Math.max(1, Math.floor(options.maxAgeSeconds ?? 600));
  return async ({ url }) => {
    const token = url.searchParams.get('token');
    if (!token || !/^[\w.-]+$/.test(token)) {
      return refuse('a preview token is needed', 400);
    }
    try {
      const data = await options.client.request<{ preview: { id: number } | null }>(
        'query ExponentialPreviewCheck($token: String!) { preview(token: $token) { id } }',
        { token },
      );
      if (!data.preview) {
        return refuse('the preview token is not valid', 401);
      }
    } catch {
      return refuse('the preview token is not valid or has expired', 401);
    }
    const secure = (options.secure ?? url.protocol === 'https:') ? '; Secure' : '';
    return new Response(null, {
      status: 307,
      headers: {
        Location: safeRedirectPath(url.searchParams.get('to')),
        'Set-Cookie': `${cookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
        'Cache-Control': 'no-store',
      },
    });
  };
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
  return token && /^[\w.-]+$/.test(token) ? token : undefined;
}
