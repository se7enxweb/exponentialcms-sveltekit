// Ambient names the documentation's code blocks may use without setting them up first (scripts/check-doc-blocks.mjs
// type-checks every block with this file and the other scripts/doc-*.d.ts). Each stands for something your app has.
import type { ExponentialClient } from '@exponentialcms/client';

declare global {
  /** A client of your site, as `createClient({ url, siteaccess })` makes it (src/lib/exponential.ts). */
  const client: ExponentialClient;
  /** The Web Request a route received. */
  const request: Request;
  /** The address of your site, `https://www.example.com`. */
  const url: string;
  /** Your CDN's purge API. */
  const cdn: { purgeTags(tags: string[]): Promise<void> };
  /** Next.js-style `revalidateTag`, or the purge function of your own cache. */
  function revalidateTag(tag: string): void;
}

export {};
