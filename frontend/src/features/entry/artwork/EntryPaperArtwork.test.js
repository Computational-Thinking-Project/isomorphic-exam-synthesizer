import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

register('../../../test-loader.mjs', import.meta.url);
const { default: BrandLogoSvg } = await import('../../../components/vector/BrandLogoSvg.jsx');
const { default: EntryPaperArtwork } = await import('./EntryPaperArtwork.jsx');

test('BrandLogoSvg renders pure vector SVG without embedded raster images', () => {
  const html = renderToStaticMarkup(createElement(BrandLogoSvg));
  assert.match(html, /<svg[^>]*viewBox="0 0 594 128"/);
  assert.doesNotMatch(html, /<image\b/i);
  assert.doesNotMatch(html, /data:image\//i);
  assert.match(html, /EXAM MIRROR/);
});

test('EntryPaperArtwork renders sharp DOM Mirror Lens without images or canvas', () => {
  const html = renderToStaticMarkup(createElement(EntryPaperArtwork, { mode: 'hero', reducedMotion: true }));
  assert.match(html, /data-paper-artwork="dom"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /<canvas\b/i);
  assert.doesNotMatch(html, /data:image\//i);
  for (const snippet of [
    'ĐỀ GỐC',
    'Gương đồng cấu - Mã 102',
    'x² - 3x + 2 = 0',
    'f(x) = (3x - 1) / (x + 4)',
  ]) {
    assert.ok(html.includes(snippet), `missing content: ${snippet}`);
  }
});
