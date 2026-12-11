# Changelog

## 1.0.3 (2026-12-10)

- Updated: Published from GitHub Actions with npm provenance: the package page on npmjs.com links the commit
  and the workflow run that built this version. The code is the same as in 1.0.2.

## 1.0.2 (2026-12-09)

The first release on npm. The GitHub tag v1.0.0 marks an earlier state of this work and was never published
to npm; everything since the start of the package is listed here.

- Added: `RichText` and `ExpImage`, Svelte 5 components in the new entry `@exponentialcms/sveltekit/components`
  (shipped as `.svelte` source under the `svelte` export condition, typed by `src/components/index.d.ts`). `RichText`
  renders a rich text field from its XML or a parsed tree as Svelte elements, never with `{@html}`: link addresses
  pass `safeHref`, the `links` of the GraphQL answer and a `resolveLink` give the addresses of links into the site,
  `_blank` links get `rel="noopener noreferrer"`, headings stay h1 to h6 whatever `headingOffset`, and snippets render
  links, embeds and custom tags. `ExpImage` renders an image alias with width, height, `srcset`, `sizes`,
  `loading="lazy"` (or eager) and `decoding="async"`, and nothing for an unsafe address. The same components as
  `@exponentialcms/react` and `@exponentialcms/vue` have; the tests compile them with Svelte 5.60 and render them
  with `svelte/server`. New optional peer dependencies: `svelte` ^5.0.0 and `@exponentialcms/richtext` ^1.0.0.
- Updated: The README follows the common layout of the packages (install with peers, quick start, API reference,
  configuration, errors, runtime compatibility with what CI really tests, security, related packages); the docs
  recommend the `RichText` component instead of `{@html}`, and name Exponential 6.0.15 or later (main).
- Updated: CI fails on a failing release gate (`gates-blocking: true`).
- Updated: The license expression is `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`, in that order everywhere.
  LICENSING.md explains the choice, the texts are in the root (LICENSE-*) and in LICENSES/ with REUSE.toml, so
  GitHub and npm both detect the licenses.
- Added: CONTRIBUTING.md, and the release workflow: a tag `v<version>` on main publishes the package to npm with
  provenance after the release gates (metadata, license, docs, npm pack contents, publint, Are the types wrong?).
- Updated: The preview route is the client's handler: 503 when the site cannot be asked (401 only when it refuses the
  token), GET and HEAD only, `maxAgeSeconds`, `cookieName` and the new `path` option checked, tokens up to 4096
  characters.
- Added: `exponentialPreviewExitHandler()`, which drops the preview cookie and redirects to a path of this site.
- Updated: `exponentialHandle()` tags no private, cookie-setting or non-2xx answer, makes a preview private with the
  client's `makePrivate()` (no CDN cache header, `Vary: Cookie`), takes a `tagPrefix`, and refuses a `maxTags` that is
  not a positive integer.
- Updated: The tests run against the current client, whose webhook receiver limits the body and verifies the raw bytes.
- Updated: documentation: a guide per topic, deep dives on hooks and loads, revalidation and previews, an API
  reference generated from TSDoc with an example for every export, and 8 runnable examples; CI type-checks every
  code block of the documentation and runs the examples.
- Added: `exponentialQuery()`, `exponentialHandle()` and `exponentialHandleFetch()` (queries with `event.fetch` and no
  cookies, the purge tags of server and universal loads in one header of the page, drafts kept private), and
  `exponentialWebhookHandler()`, `exponentialPreviewHandler()` and `previewTokenOf()`.
