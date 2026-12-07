<!--
  ExpImage: an <img> of one image alias of Exponential, on imageAttributes() of @exponentialcms/client (safe
  addresses only, sizes as positive integers), with a srcset of other aliases, loading="lazy" unless you say eager,
  and decoding="async". Renders nothing when the alias was not asked for or its address is not safe.
-->
<script>
  import { imageAttributes } from '@exponentialcms/client';

  let { image = null, alias, srcSetAliases = [], sizes = undefined, alt = undefined, loading = 'lazy', class: className = undefined } = $props();

  const attributes = $derived.by(() => {
    const options = { srcSetAliases };
    if (sizes) options.sizes = sizes;
    if (alt !== undefined && alt !== null) options.alt = alt;
    return imageAttributes(image, alias, options);
  });
</script>

{#if attributes}<img src={attributes.src} alt={attributes.alt} width={attributes.width} height={attributes.height} srcset={attributes.srcset} sizes={attributes.sizes} class={className} loading={loading === 'eager' ? 'eager' : 'lazy'} decoding="async" />{/if}
