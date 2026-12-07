<!--
  RichText: a rich text field (ezxmltext) of Exponential as Svelte elements, from the stored XML or a parsed tree of
  @exponentialcms/richtext. No {@html}: editors' markup cannot inject script. Props and snippets: see index.d.ts.
-->
<script>
  import { parseRichText } from '@exponentialcms/richtext';
  import RichTextNodes from './RichTextNodes.svelte';

  let { xml = null, document = null, links = undefined, resolveLink = undefined, headingOffset = 0, link = undefined, embed = undefined, custom = undefined } = $props();

  const tree = $derived(document ?? parseRichText(xml));
  const options = $derived({ links, resolveLink, headingOffset, link, embed, custom });
</script>

<RichTextNodes nodes={tree.children} {options} />
