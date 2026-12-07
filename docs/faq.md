# FAQ

**What this is.** Short answers to common questions about `@exponentialcms/sveltekit`. **When to use it.** Before
opening an issue.

Quick example, the minimum: one hook and one query.

```ts
import type { Handle } from '@sveltejs/kit';
import { exponentialHandle } from '@exponentialcms/sveltekit';
export const handle: Handle = exponentialHandle();
```

**Do I need this package to use Exponential with SvelteKit?**
No: `@exponentialcms/client` works in any load. This package adds the page's cache tags, the webhook route, previews,
and the safe `event.fetch` use.

**Does it depend on `@sveltejs/kit`?**
No. Its types are structural and accept SvelteKit's. It works with any SvelteKit 2 version.

**Does it cache anything?**
No. It tags pages for your CDN and purges through your `invalidate`.

**Why are the visitor's cookies not sent?**
An answer that depended on them would be cached as a public page. Send credentials explicitly through the client.

**Can I use it in `+page.ts`?**
Yes. `exponentialQuery()` works in universal loads; add `exponentialHandleFetch()` so their tags reach the header.

**Can I use it in `+server.ts` API routes?**
`exponentialQuery()` works there; the hook tags the route's response with what it collected.

**Fastly, Akamai, Netlify?**
Set `header` (and `separator`). See [configuration.md](configuration.md).

**Static sites?**
Prerendered pages need a rebuild on change; see [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md#prerendering).

**Why do previewed pages lose their tags?**
They are private (`no-store`); tags on them would be meaningless.

**Is there a preview exit route?**
Yes: `exponentialPreviewExitHandler()`, see [previews.md](previews.md#leaving-the-preview).

**Svelte 4 or 5?**
The hooks and routes work with both (they have no Svelte code). The components (`RichText`, `ExpImage`) are Svelte 5
components (snippets, runes), see [components.md](components.md).

**Which versions?**
Node 20+, SvelteKit 2, `@exponentialcms/client` ^1, Exponential 6.
