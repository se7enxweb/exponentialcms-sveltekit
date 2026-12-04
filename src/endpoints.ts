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

export const PREVIEW_COOKIE = 'exp_preview';

/** A RequestHandler of +server.ts (structural: no import of @sveltejs/kit). */
export type RequestHandlerLike = (event: { request: Request; url: URL }) => Promise<Response>;

/** The POST handler of the webhook route: checks the signature, then calls invalidate with the tags of the event. */
export function exponentialWebhookHandler(options: WebhookReceiverOptions): RequestHandlerLike {
  const receive = createWebhookReceiver(options);
  return async ({ request }) => webhookResponse(await receive(request));
}

/**
 * A path on this site to go to: absolute paths only, never another host. Control characters and backslashes are
 * refused (browsers drop the one and read the other as a slash, which turns /\t/evil.com into another host).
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
 * The GET handler of the preview route: checks the token with the site, keeps it in an HttpOnly cookie and redirects
 * to the page (only a path of this site). The token comes from the mutation createPreviewToken (@exponentialcms/write).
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

/** The preview token of a request (event.cookies of SvelteKit), or undefined; only a well-formed token is returned. */
export function previewTokenOf(event: { cookies: { get(name: string): string | undefined } }, cookieName = PREVIEW_COOKIE): string | undefined {
  const token = event.cookies.get(cookieName);
  return token && /^[\w.-]+$/.test(token) ? token : undefined;
}
