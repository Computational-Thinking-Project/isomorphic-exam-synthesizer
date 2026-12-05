import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

register('../../test-loader.mjs', import.meta.url);
const { default: LibraryPaperLayer } = await import('./LibraryPaperLayer.jsx');

test('LibraryPaperLayer renders Warm Wooden Archival Bookshelf DOM with blank spine labels', () => {
  const html = renderToStaticMarkup(createElement(LibraryPaperLayer, { hostRef: { current: null }, transition: null }));
  assert.match(html, /data-library-artwork="dom"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /<canvas\b/i);
  assert.doesNotMatch(html, /data:image\//i);
  assert.doesNotMatch(html, /x²\s*-\s*5x\s*\+\s*6\s*=\s*0/);
  assert.doesNotMatch(html, /f\(x\)/);
  assert.ok(html.includes('THƯ VIỆN ĐỀ'), 'missing THƯ VIỆN ĐỀ nameplate');
  for (const code of ['GỐC', '101', '102', '103', '201', '202', '203', '301']) {
    assert.ok(!html.includes(code), `unexpected spine title: ${code}`);
  }
});
