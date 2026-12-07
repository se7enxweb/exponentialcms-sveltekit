/**
 * @exponentialcms/sveltekit/components: Svelte 5 components for the content of Exponential, `RichText` and
 * `ExpImage`. They ship as `.svelte` source (the `svelte` export condition) that your SvelteKit app compiles.
 */

import type { Component, Snippet } from 'svelte';
import type { ImageValueLike } from '@exponentialcms/client';
import type { EmbedAttributes, LinkAttributes, RichTextDocument, RichTextLink } from '@exponentialcms/richtext';

/**
 * What the `link` snippet of `RichText` receives: `href` already checked by `safeHref` (http, https, mailto, tel, a
 * path or an anchor), `target` only for `_blank`, `title` only when the link has one, and the link text as the
 * `children` snippet.
 *
 * @example
 * ```ts
 * import type { RichTextLinkSnippetProps } from '@exponentialcms/sveltekit/components';
 *
 * // {#snippet link({ href, title, children })}<a {href} {title} data-sveltekit-preload-data>{@render children()}</a>{/snippet}
 * const external = (p: RichTextLinkSnippetProps): boolean => p.target === '_blank';
 * ```
 */
export interface RichTextLinkSnippetProps {
  href: string;
  target?: string;
  title?: string;
  children: Snippet;
}

/**
 * What the `embed` snippet of `RichText` receives: the attributes of the embedded object (`objectId`, `nodeId`,
 * `view`, `size`, `align`, `raw`) and whether it stands inside a paragraph.
 *
 * @example
 * ```ts
 * import type { RichTextEmbedSnippetProps } from '@exponentialcms/sveltekit/components';
 *
 * // {#snippet embed({ attributes, inline })}<EmbeddedObject id={attributes.objectId} {inline} />{/snippet}
 * const objectOf = (p: RichTextEmbedSnippetProps): number | undefined => p.attributes.objectId;
 * ```
 */
export interface RichTextEmbedSnippetProps {
  attributes: EmbedAttributes;
  inline: boolean;
}

/**
 * What the `custom` snippet of `RichText` receives: the name and attributes of the custom tag, whether it is inline,
 * and its content as the `children` snippet.
 *
 * @example
 * ```ts
 * import type { RichTextCustomSnippetProps } from '@exponentialcms/sveltekit/components';
 *
 * // {#snippet custom({ name, inline, children })}<aside class="tag-{name}">{@render children()}</aside>{/snippet}
 * const isFactbox = (p: RichTextCustomSnippetProps): boolean => p.name === 'factbox' && !p.inline;
 * ```
 */
export interface RichTextCustomSnippetProps {
  name: string;
  attributes: Record<string, string>;
  inline: boolean;
  children: Snippet;
}

/**
 * The props of `RichText`: the stored XML (`xml`) or a parsed tree (`document`, which wins), the `links` of the
 * GraphQL answer, a `resolveLink` of yours, a `headingOffset`, and the `link`, `embed` and `custom` snippets.
 *
 * @example
 * ```ts
 * import type { RichTextProps } from '@exponentialcms/sveltekit/components';
 *
 * const props: RichTextProps = {
 *   xml: '<section><paragraph>See <link node_id="60">about us</link>.</paragraph></section>',
 *   links: [{ nodeId: 60, href: '/about-us' }],
 *   headingOffset: 1,
 * };
 * ```
 */
export interface RichTextProps {
  /** The stored XML (the field `xml` of RichText); `null`, `undefined` or `''` render nothing. */
  xml?: string | null | undefined;
  /** A tree of `parseRichText()`; wins over `xml`. */
  document?: RichTextDocument | null | undefined;
  /**
   * The links of the field as the GraphQL API answers them (`body { xml links { urlId nodeId objectId href anchor } }`,
   * Exponential 6.0.15 and later): a link `resolveLink` does not resolve takes its address from here; `href: null`
   * renders the text without a link.
   */
  links?: readonly RichTextLink[] | null | undefined;
  /** The address of a link into the site (url_id, node_id, object_id); undefined: `links`, then its href; null: no link. */
  resolveLink?: ((attributes: LinkAttributes) => string | null | undefined) | undefined;
  /** Added to every heading level (the page has its own h1), at most h6 (default 0). */
  headingOffset?: number | undefined;
  /** A link of yours (your own classes, preload attributes); default: `<a>`, with `rel="noopener noreferrer"` for `_blank`. */
  link?: Snippet<[RichTextLinkSnippetProps]> | undefined;
  /** An embedded object (an image, a video); default: nothing. */
  embed?: Snippet<[RichTextEmbedSnippetProps]> | undefined;
  /** A custom tag; default: `<div data-custom>` or `<span data-custom>` with its content. */
  custom?: Snippet<[RichTextCustomSnippetProps]> | undefined;
}

/**
 * The props of `ExpImage`.
 *
 * @example
 * ```ts
 * import type { ExpImageProps } from '@exponentialcms/sveltekit/components';
 *
 * const props: ExpImageProps = { image: null, alias: 'i1200', srcSetAliases: ['i480', 'i1200'], sizes: '100vw', loading: 'eager', class: 'hero', alt: 'Photo' };
 * ```
 */
export interface ExpImageProps {
  /** The Image value of the query: `image { alt variations(aliases: ["i480", "i1200"]) { alias url width height } }`. */
  image: ImageValueLike | null | undefined;
  /** The alias to show (one of the variations asked for). */
  alias: string;
  /** Aliases for `srcset`, by width (the variations asked for). */
  srcSetAliases?: string[] | undefined;
  /** The `sizes` attribute; used only with a srcset. */
  sizes?: string | undefined;
  /** Alternative text when the image has none (default `''`, decorative). */
  alt?: string | null | undefined;
  /** `lazy` (default) or `eager` (an image above the fold). */
  loading?: 'lazy' | 'eager' | undefined;
  /** The class of the `<img>`. */
  class?: string | undefined;
}

/**
 * Renders a rich text field (`ezxmltext`) as Svelte elements, built from the tree of `@exponentialcms/richtext`:
 * no `{@html}` anywhere, so editors' markup cannot inject script. Link addresses pass `safeHref` (`javascript:` and
 * the like become plain text), `target="_blank"` links get `rel="noopener noreferrer"`, headings move by
 * `headingOffset` and stay h1 to h6, embeds and custom tags render through your snippets. Ask the query for the
 * field's `xml`, and for its `links` to get the addresses of links into the site from the server.
 *
 * @example
 * ```ts
 * import { RichText, type RichTextProps } from '@exponentialcms/sveltekit/components';
 * import type { Component } from 'svelte';
 *
 * // <RichText xml={data.page.body.xml} links={data.page.body.links} headingOffset={1}>
 * //   {#snippet embed({ attributes })}<EmbeddedObject id={attributes.objectId} />{/snippet}
 * // </RichText>
 * const component: Component<RichTextProps> = RichText;
 * ```
 */
export declare const RichText: Component<RichTextProps>;

/**
 * An `<img>` of one image alias, with its width and height, a `srcset` of other aliases by width, `loading="lazy"`
 * (unless you say `eager`) and `decoding="async"`, on `imageAttributes()` of `@exponentialcms/client`. Renders
 * nothing when the alias was not asked for or its address is not safe (`javascript:`, `data:`, another host by `//`).
 *
 * @example
 * ```ts
 * import { ExpImage, type ExpImageProps } from '@exponentialcms/sveltekit/components';
 * import type { Component } from 'svelte';
 *
 * // <ExpImage image={data.page.image} alias="i1200" srcSetAliases={['i480', 'i1200']} sizes="(min-width: 800px) 50vw, 100vw" />
 * const component: Component<ExpImageProps> = ExpImage;
 * ```
 */
export declare const ExpImage: Component<ExpImageProps>;
