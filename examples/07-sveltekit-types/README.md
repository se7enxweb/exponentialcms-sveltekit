# 07: SvelteKit's types

**Shows:** `HandleEventLike`, `ResolveLike`, `ResolveOptionsLike`, and that every export fits SvelteKit's `Handle`,
`HandleFetch`, `RequestEvent`, `LoadEvent` and `RequestHandler`.

```bash
npm run build && npm run examples -- 07
```

The package does not import `@sveltejs/kit`: its parameters are structural types, the smallest shape it reads. In an
app, annotate with SvelteKit's own types (`import type { Handle } from '@sveltejs/kit'`, `./$types`) and they
match. This example copies SvelteKit 2's declarations, so it compiles without SvelteKit installed.
