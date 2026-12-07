# Components: rich text and images

**What this is.** The two Svelte 5 components of `@exponentialcms/sveltekit/components`: `RichText`, which renders a
rich text field (`ezxmltext`) as Svelte elements, and `ExpImage`, which renders an image alias as an `<img>` with its
size, a `srcset` and lazy loading. **When to use it.** On every page that shows a rich text or an image field. They
are the Svelte counterparts of `RichText` and `ExpImage` of `@exponentialcms/react` and `ExpRichText` and `ExpImage`
of `@exponentialcms/vue`, with the same props and the same output.

## Install

The components need two more packages than the load functions: Svelte 5 (every SvelteKit 2 app has it) and the rich
text parser.

```sh
npm i @exponentialcms/sveltekit @exponentialcms/client @exponentialcms/richtext
```

They ship as `.svelte` source under the `svelte` export condition, so your app compiles them with
`vite-plugin-svelte` (part of SvelteKit). Nothing to configure. Tested with Svelte 5.60 (server rendering, as in
SvelteKit's SSR).

## The query

Ask for the field's `xml` and `links` (the addresses of links into the site, resolved by the server with the reader's
rights, Exponential 6.0.15 or later), and for the image aliases you show:

```graphql
query ($alias: String!) {
  node(urlAlias: $alias) {
    name
    ... on article {
      body { xml links { urlId nodeId objectId href anchor } }
      image { alt variations(aliases: ["i480", "i1200"]) { alias url width height } }
    }
  }
}
```

## RichText

```svelte
<script>
  import { RichText, ExpImage } from '@exponentialcms/sveltekit/components';
  let { data } = $props();
</script>

<h1>{data.page.name}</h1>
<ExpImage image={data.page.image} alias="i1200" srcSetAliases={['i480', 'i1200']} sizes="(min-width: 800px) 50vw, 100vw" loading="eager" />
<RichText xml={data.page.body.xml} links={data.page.body.links} headingOffset={1} />
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `xml` | `string \| null` | `null` | The stored XML; empty renders nothing. |
| `document` | `RichTextDocument \| null` | `null` | A tree of `parseRichText()`; wins over `xml`. |
| `links` | `RichTextLink[] \| null` | none | The field's `links` from the API: the address of each link into the site; `href: null` renders the text only. |
| `resolveLink` | `(attributes) => string \| null \| undefined` | none | Your address of a link; `undefined` falls back to `links`, then to the link's `href`; `null` renders the text only. |
| `headingOffset` | `number` | `0` | Added to each heading level (the page has its own `h1`); the result stays `h1` to `h6`. |
| `link` | snippet `({ href, target?, title?, children })` | `<a>` | Your link element; `href` is already checked. |
| `embed` | snippet `({ attributes, inline })` | nothing | An embedded object (`objectId`, `nodeId`, `view`, `size`, `align`, `raw`). |
| `custom` | snippet `({ name, attributes, inline, children })` | `<div data-custom>` / `<span data-custom>` | A custom tag. |

Snippets render what only your app knows:

```svelte
<RichText xml={body.xml} links={body.links}>
  {#snippet link({ href, title, children })}
    <a {href} {title} data-sveltekit-preload-data>{@render children()}</a>
  {/snippet}
  {#snippet embed({ attributes, inline })}
    <EmbeddedObject id={attributes.objectId} {inline} />
  {/snippet}
  {#snippet custom({ name, inline, children })}
    {#if name === 'factbox' && !inline}<aside class="factbox">{@render children()}</aside>{:else}{@render children()}{/if}
  {/snippet}
</RichText>
```

What it renders: paragraphs (`<p>`, aligned ones with `class="text-left|right|center|justify"`), headings, lists,
tables (`<th>`/`<td>` with `colspan`/`rowspan`), literal blocks (`<pre>`), bold, italic, line breaks, anchors, links,
embeds and custom tags.

## ExpImage

| Prop | Type | Default | Description |
|---|---|---|---|
| `image` | `ImageValueLike \| null` | (required) | The Image value of the query. |
| `alias` | `string` | (required) | The alias for `src`. |
| `srcSetAliases` | `string[]` | `[]` | Aliases for `srcset`, by width. |
| `sizes` | `string` | none | The `sizes` attribute, written only with a `srcset`. |
| `alt` | `string` | `''` | Alternative text when the image has none. |
| `loading` | `'lazy' \| 'eager'` | `'lazy'` | `eager` for the image above the fold. |
| `class` | `string` | none | The class of the `<img>`. |

`decoding="async"` is always set. `width` and `height` are written when the server sent positive whole numbers, so
the browser reserves the space before the image arrives.

## Security

Neither component uses `{@html}`. Text is text, Svelte escapes every attribute value, and link and image addresses
keep a safe scheme only: `javascript:`, `data:` and schemes hidden by control characters become plain text (links) or
no image at all. `target="_blank"` links get `rel="noopener noreferrer"`. What your snippets render is yours.

If you prefer one HTML string (an RSS feed, an e-mail), `toHtml()` of `@exponentialcms/richtext` escapes every text and
attribute, and its output may go to `{@html}`.

## In TypeScript

The types come with the package (`src/components/index.d.ts`): `RichTextProps`, `ExpImageProps` and the props of each
snippet.

```ts
import { ExpImage, RichText, type ExpImageProps, type RichTextProps } from '@exponentialcms/sveltekit/components';
import type { Component } from 'svelte';

const body: RichTextProps = { xml: '<section><paragraph>Hello</paragraph></section>', headingOffset: 1 };
const hero: ExpImageProps = { image: null, alias: 'i1200', loading: 'eager' };
const components: [Component<RichTextProps>, Component<ExpImageProps>] = [RichText, ExpImage];
```
