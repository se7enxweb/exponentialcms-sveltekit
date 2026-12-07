<!-- RichText with every snippet a page can pass: link, embed, custom. -->
<script>
  import RichText from '../../src/components/RichText.svelte';

  let { xml, links = undefined } = $props();
</script>

<RichText {xml} {links}>
  {#snippet link({ href, title, children })}<a class="router" {href} {title}>{@render children()}</a>{/snippet}
  {#snippet embed({ attributes, inline })}<figure data-object={attributes.objectId} data-inline={inline}></figure>{/snippet}
  {#snippet custom({ name, inline, children })}<aside data-tag={name} data-inline={inline}>{@render children()}</aside>{/snippet}
</RichText>
