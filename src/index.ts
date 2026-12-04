/**
 * @exponentialcms/sveltekit: SvelteKit integration for the Exponential CMS. Queries in load functions with SvelteKit's
 * fetch and the purge tags of the page in one header, the webhook route that drops cached pages when content
 * changes, and draft previews.
 */

export { TAGS_LOCAL, cacheTagsOf, exponentialHandle, exponentialHandleFetch, exponentialQuery, isApiHeader } from './load.js';
export type { ExponentialHandleOptions, HandleEventLike, QueryEventLike, ResolveLike, ResolveOptionsLike } from './load.js';
export {
  PREVIEW_COOKIE,
  exponentialPreviewExitHandler,
  exponentialPreviewHandler,
  exponentialWebhookHandler,
  previewTokenOf,
  safeRedirectPath,
} from './endpoints.js';
export type { PreviewExitOptions, PreviewHandlerOptions, RequestHandlerLike } from './endpoints.js';
