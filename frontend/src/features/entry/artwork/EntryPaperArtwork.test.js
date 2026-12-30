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

test('EntryPaperArtwork renders sharp DOM Mirror Lens with paperclip and without macOS dots or clutter pills', () => {
  const html = renderToStaticMarkup(createElement(EntryPaperArtwork, { mode: 'hero', reducedMotion: true }));
  assert.match(html, /data-paper-artwork="dom"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /<canvas\b/i);
  assert.doesNotMatch(html, /data:image\//i);
  assert.doesNotMatch(html, /epa-dots/);
  assert.doesNotMatch(html, /epa-divider/);
  assert.match(html, /epa-clip--back/);
  assert.match(html, /epa-clip--front/);
  assert.match(html, /epa-lens-glass/);
  assert.doesNotMatch(html, /epa-lens-frame/);
  assert.doesNotMatch(html, /epa-lens-pill/);
  for (const removed of [
    'ĐỀ GỐC',
    'MÃ 102',
    'Toán Đại số',
    'Biến thể đồng cấu',
    '3 câu mẫu',
    'Đã duyệt cấu trúc',
    'Gương đồng cấu - Mã 102',
  ]) {
    assert.ok(!html.includes(removed), `unexpected removed label: ${removed}`);
  }
  for (const snippet of [
    'x² - 3x + 2 = 0',
    'f(x) = (3x - 1) / (x + 4)',
  ]) {
    assert.ok(html.includes(snippet), `missing content: ${snippet}`);
  }
});
