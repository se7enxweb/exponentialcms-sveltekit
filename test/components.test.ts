// The Svelte components (src/components), compiled for the server by scripts/compile-svelte.mjs (npm pretest) and
// rendered with svelte/server, as SvelteKit renders a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from 'svelte/server';
import type { Component } from 'svelte';
import { parseRichText } from '@exponentialcms/richtext';
import type { ExpImageProps, RichTextProps } from '../src/components/index.js';

type AnyComponent = Component<Record<string, unknown>>;

async function load(name: string): Promise<AnyComponent> {
  const module = (await import(new URL(`../svelte/${name}.svelte.js`, import.meta.url).href)) as { default: AnyComponent };
  return module.default;
}

/** The markup of a component, without Svelte's hydration comments. */
async function html(name: string, props: RichTextProps | ExpImageProps | Record<string, unknown>): Promise<string> {
  const component = await load(name);
  return render(component, { props: props as Record<string, unknown> }).body.replace(/<!--[\s\S]*?-->/g, '');
}

const XML =
  '<section><header>Title</header>' +
  '<paragraph align="center">a &lt;script&gt;alert(1)&lt;/script&gt; <strong>bold</strong> <emphasize>em</emphasize>' +
  '<line>one</line><line>two</line></paragraph>' +
  '<paragraph><link href="javascript:alert(1)">bad</link> <link href="https://example.com/" target="_blank" title="Ex">ext</link>' +
  ' <link node_id="60">node</link> <anchor name="top"/></paragraph>' +
  '<ul><li><paragraph>item</paragraph></li></ul>' +
  '<table><tr><th><paragraph>h</paragraph></th><td colspan="2"><paragraph>c</paragraph></td></tr></table>' +
  '<literal class="code">&lt;b&gt;x&lt;/b&gt;</literal>' +
  '<embed object_id="12" size="medium"/>' +
  '<custom name="factbox"><paragraph>fact</paragraph></custom>' +
  '</section>';

test('RichText renders the tree as elements: text and attributes escaped, unsafe links lose their href', async () => {
  const out = await html('RichText', { xml: XML, resolveLink: (l: { nodeId?: number }) => (l.nodeId ? `/node/${l.nodeId}` : undefined) });
  assert.match(out, /<h1>Title<\/h1>/);
  assert.match(out, /<p class="text-center">a &lt;script>alert\(1\)&lt;\/script> <strong>bold<\/strong> <em>em<\/em>/);
  assert.doesNotMatch(out, /<script/);
  assert.match(out, /one<br\/?>two/);
  assert.doesNotMatch(out, /javascript:/, 'a javascript: link keeps only its text');
  assert.match(out, /<p>bad /);
  assert.match(out, /<a href="https:\/\/example.com\/" target="_blank" rel="noopener noreferrer" title="Ex">ext<\/a>/);
  assert.match(out, /<a href="\/node\/60">node<\/a>/);
  assert.match(out, /<a id="top"><\/a>/);
  assert.match(out, /<ul><li><p>item<\/p><\/li><\/ul>/);
  assert.match(out, /<table><tbody><tr><th><p>h<\/p><\/th><td colspan="2"><p>c<\/p><\/td><\/tr><\/tbody><\/table>/);
  assert.match(out, /<pre>&lt;b>x&lt;\/b><\/pre>/);
  assert.doesNotMatch(out, /figure/, 'no embed snippet: the embed is left out');
  assert.match(out, /<div data-custom="factbox"><p>fact<\/p><\/div>/);
});

test('RichText takes the links of the GraphQL answer, and resolveLink wins over them', async () => {
  const xml = '<section><paragraph><link node_id="60">team</link> <link node_id="61">secret</link> <link href="/x" anchor_name="part">x</link></paragraph></section>';
  const links = [{ nodeId: 60, href: '/about-us' }, { nodeId: 61, href: null }];
  assert.equal(await html('RichText', { xml, links }), '<p><a href="/about-us">team</a> secret <a href="/x#part">x</a></p>');
  assert.equal(
    await html('RichText', { xml, links, resolveLink: (l: { nodeId?: number }) => (l.nodeId === 60 ? '/news' : undefined) }),
    '<p><a href="/news">team</a> secret <a href="/x#part">x</a></p>',
  );
  assert.equal(await html('RichText', { xml, resolveLink: () => null }), '<p>team secret x</p>', 'null: text only');
});

test('RichText keeps headings h1 to h6 whatever the offset, and a parsed tree wins over xml', async () => {
  const xml = '<section><header>T</header></section>';
  assert.equal(await html('RichText', { xml, headingOffset: 1 }), '<h2>T</h2>');
  assert.equal(await html('RichText', { xml, headingOffset: 99 }), '<h6>T</h6>');
  assert.equal(await html('RichText', { xml, headingOffset: -9 }), '<h1>T</h1>');
  assert.equal(await html('RichText', { xml, headingOffset: Number.NaN }), '<h1>T</h1>');
  assert.equal(await html('RichText', { xml, headingOffset: 1.7 }), '<h2>T</h2>');
  assert.equal(await html('RichText', { xml: '<section><paragraph>xml</paragraph></section>', document: parseRichText('<section><paragraph>tree</paragraph></section>') }), '<p>tree</p>');
  assert.equal(await html('RichText', { xml: null }), '');
  assert.equal(await html('RichText', { xml: '' }), '');
});

test('RichText renders links, embeds and custom tags through the snippets of the page', async () => {
  const out = await html('Harness', { xml: XML, links: [{ nodeId: 60, href: '/about-us' }] });
  assert.match(out, /<a class="router" href="\/about-us">node<\/a>/);
  assert.match(out, /<a class="router" href="https:\/\/example.com\/" title="Ex">ext<\/a>/);
  assert.doesNotMatch(out, /javascript:/, 'the link snippet never sees an unsafe address');
  assert.match(out, /<figure data-object="12" data-inline="false"><\/figure>/);
  assert.match(out, /<aside data-tag="factbox" data-inline="false"><p>fact<\/p><\/aside>/);
});

const IMAGE = {
  alt: 'Harbour "at night"',
  variations: [
    { alias: 'small', url: '/s.jpg', width: 300, height: 200 },
    { alias: 'large', url: '/l.jpg', width: 1200, height: 800 },
    { alias: 'evil', url: 'javascript:alert(1)', width: 10, height: 10 },
    { alias: 'odd', url: '/o.jpg', width: -1, height: 1.5 },
  ],
};

test('ExpImage renders a lazy <img> with width, height, srcset and sizes; nothing for an unsafe or missing alias', async () => {
  const out = await html('ExpImage', { image: IMAGE, alias: 'large', srcSetAliases: ['small', 'large', 'evil'], sizes: '100vw', class: 'hero' });
  assert.match(out, /^<img [^>]*\/?>$/);
  assert.match(out, /src="\/l.jpg"/);
  assert.match(out, /alt="Harbour &quot;at night&quot;"/);
  assert.match(out, /width="1200"/);
  assert.match(out, /height="800"/);
  assert.match(out, /srcset="\/s.jpg 300w, \/l.jpg 1200w"/);
  assert.match(out, /sizes="100vw"/);
  assert.match(out, /class="hero"/);
  assert.match(out, /loading="lazy"/);
  assert.match(out, /decoding="async"/);
  assert.equal(await html('ExpImage', { image: IMAGE, alias: 'evil' }), '');
  assert.equal(await html('ExpImage', { image: IMAGE, alias: 'none' }), '');
  assert.equal(await html('ExpImage', { image: null, alias: 'large' }), '');
});

test('ExpImage: eager loading, the alt fallback, no srcset without aliases, sizes only as positive integers', async () => {
  const eager = await html('ExpImage', { image: { variations: IMAGE.variations }, alias: 'small', alt: 'fallback', loading: 'eager', sizes: '50vw' });
  assert.match(eager, /loading="eager"/);
  assert.match(eager, /alt="fallback"/);
  assert.doesNotMatch(eager, /srcset|sizes/, 'sizes only with a srcset');
  const odd = await html('ExpImage', { image: IMAGE, alias: 'odd' });
  assert.doesNotMatch(odd, /width=|height=/);
  assert.match(await html('ExpImage', { image: { variations: IMAGE.variations }, alias: 'small' }), /alt=""/);
});
