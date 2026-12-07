<!--
  RichTextNodes: renders nodes of the tree of @exponentialcms/richtext (blocks or inlines) as Svelte elements, and
  itself for their children. No HTML string is inserted anywhere ({@html} is never used): text is text, attribute
  values are escaped by Svelte, and link addresses keep a safe scheme only (safeHref). RichText.svelte uses it.
-->
<script module>
  import { hrefFromLinks, safeHref } from '@exponentialcms/richtext';

  const ALIGN = /^(left|right|center|justify)$/;

  /**
   * The props of a link (href already passed through safeHref, target only for _blank, title only when set), or
   * null when the link renders as its text only.
   */
  export function linkProps(attributes, options) {
    let resolved = options.resolveLink ? options.resolveLink(attributes) : undefined;
    if (resolved === undefined) {
      resolved = hrefFromLinks(attributes, options.links);
    }
    const raw = resolved === undefined ? (attributes.href ?? null) : resolved;
    const href = safeHref(raw && attributes.anchor && !raw.includes('#') ? `${raw}#${attributes.anchor}` : raw);
    if (href === null) {
      return null;
    }
    const props = { href };
    if (attributes.target === '_blank') props.target = '_blank';
    if (attributes.title) props.title = attributes.title;
    return props;
  }

  /** h1 to h6: the level plus a finite, whole offset, clamped. */
  export function headingTag(level, offset) {
    const by = typeof offset === 'number' && Number.isFinite(offset) ? Math.trunc(offset) : 0;
    return `h${Math.min(6, Math.max(1, level + by))}`;
  }

  /** The class of an aligned paragraph (text-left, text-right, text-center, text-justify), or undefined. */
  export function alignClass(align) {
    return align && ALIGN.test(align) ? `text-${align}` : undefined;
  }
</script>

<script>
  import Self from './RichTextNodes.svelte';

  let { nodes = [], options = {} } = $props();
</script>

{#each nodes as node, i (i)}{#if node.type === 'text'}{node.value}{:else if node.type === 'strong'}<strong><Self nodes={node.children} {options} /></strong>{:else if node.type === 'emphasis'}<em><Self nodes={node.children} {options} /></em>{:else if node.type === 'break'}<br />{:else if node.type === 'anchor'}{#if node.name}<!-- svelte-ignore a11y_consider_explicit_label, a11y_missing_attribute: a named anchor, a link target and not a link --><a id={node.name}></a>{/if}{:else if node.type === 'link'}{@const link = linkProps(node.attributes, options)}{#snippet children()}<Self nodes={node.children} {options} />{/snippet}{#if link === null}{@render children()}{:else if options.link}{@render options.link({ ...link, children })}{:else}<a href={link.href} target={link.target} rel={link.target ? 'noopener noreferrer' : undefined} title={link.title}>{@render children()}</a>{/if}{:else if node.type === 'embed'}{#if options.embed}{@render options.embed({ attributes: node.attributes, inline: node.inline === true })}{/if}{:else if node.type === 'custom'}{#snippet children()}<Self nodes={node.children} {options} />{/snippet}{#if options.custom}{@render options.custom({ name: node.name, attributes: node.attributes, inline: node.inline === true, children })}{:else}<svelte:element this={node.inline ? 'span' : 'div'} data-custom={node.name}>{@render children()}</svelte:element>{/if}{:else if node.type === 'paragraph'}<p class={alignClass(node.align)}><Self nodes={node.children} {options} /></p>{:else if node.type === 'heading'}<svelte:element this={headingTag(node.level, options.headingOffset)} id={node.anchor}><Self nodes={node.children} {options} /></svelte:element>{:else if node.type === 'list'}<svelte:element this={node.ordered ? 'ol' : 'ul'}>{#each node.items as item, j (j)}<li><Self nodes={item} {options} /></li>{/each}</svelte:element>{:else if node.type === 'table'}<table>{#if node.caption}<caption>{node.caption}</caption>{/if}<tbody>{#each node.rows as row, r (r)}<tr>{#each row as cell, k (k)}<svelte:element this={cell.header ? 'th' : 'td'} colspan={cell.colspan} rowspan={cell.rowspan}><Self nodes={cell.children} {options} /></svelte:element>{/each}</tr>{/each}</tbody></table>{:else if node.type === 'literal'}<pre>{node.value}</pre>{/if}{/each}
