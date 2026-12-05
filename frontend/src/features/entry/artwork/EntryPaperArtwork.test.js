import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  LOGICAL_H,
  LOGICAL_W,
  computeCanvasBackingSize,
  computeLensY,
} from './entryPaperCanvas.js';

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

test('EntryPaperArtwork renders Mirror Lens static SVG fallback in SSR/non-canvas environments', () => {
  const html = renderToStaticMarkup(createElement(EntryPaperArtwork, { mode: 'hero', reducedMotion: true }));
  assert.match(html, /data-paper-artwork="vector"/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /<svg[^>]*viewBox="0 0 960 540"/);
  assert.doesNotMatch(html, /<image\b/i);
  assert.doesNotMatch(html, /data:image\//i);
  assert.match(html, /ĐỀ GỐC/);
  assert.match(html, /Gương đồng cấu - Mã 102/);
  for (const layer of ['shadow', 'stack-back', 'sheet-original', 'mirror-lens', 'mirror-glint']) {
    assert.ok(html.includes(`data-paper-layer="${layer}"`), `missing layer ${layer}`);
  }
});

test('computeCanvasBackingSize scales by DPR up to 3x and rejects invalid sizes', () => {
  assert.equal(computeCanvasBackingSize(0, 540, 2), null);
  assert.equal(computeCanvasBackingSize(960, Number.NaN, 2), null);
  const dpr1 = computeCanvasBackingSize(960, 540, 1);
  assert.deepEqual(dpr1, { width: 960, height: 540, dpr: 1, scaleX: 1, scaleY: 1 });
  const dpr2 = computeCanvasBackingSize(800, 450, 2);
  assert.equal(dpr2.width, 1600);
  assert.equal(dpr2.height, 900);
  assert.ok(Math.abs(dpr2.scaleX - 1600 / LOGICAL_W) < 1e-10);
  assert.ok(Math.abs(dpr2.scaleY - 900 / LOGICAL_H) < 1e-10);
  const dprClamped = computeCanvasBackingSize(960, 540, 4.5);
  assert.equal(dprClamped.dpr, 3);
  assert.equal(dprClamped.width, 2880);
  assert.equal(dprClamped.height, 1620);
});

test('computeLensY clamps progress to [0, 1] and increases monotonically across questions', () => {
  const yStart = computeLensY(0);
  const yMid = computeLensY(0.5);
  const yEnd = computeLensY(1);
  assert.equal(computeLensY(-1), yStart);
  assert.equal(computeLensY(2), yEnd);
  assert.ok(yStart < yMid && yMid < yEnd);
});
