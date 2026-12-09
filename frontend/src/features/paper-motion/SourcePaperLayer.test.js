import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

register('../../test-loader.mjs', import.meta.url);
const {
  default: SourcePaperLayer,
  SOURCE_TRAY_TRANSITION_MS,
  computeFolderDrop,
} = await import('./SourcePaperLayer.jsx');

test('SourcePaperLayer renders Warm Wooden Archival Desk Intake Tray DOM in static mode', () => {
  const html = renderToStaticMarkup(createElement(SourcePaperLayer, {
    hostRef: { current: null },
    transition: null,
  }));

  assert.equal(SOURCE_TRAY_TRANSITION_MS, 1050);
  assert.match(html, /data-source-artwork="dom"/);
  assert.match(html, /data-source-paper-still/);
  assert.match(html, /data-source-paper-phase="still"/);
  assert.doesNotMatch(html, /data-source-transitioning="true"/);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /<canvas\b/i);
  assert.doesNotMatch(html, /<svg\b/i);
  assert.ok(!html.includes('TIẾP NHẬN ĐỀ'), 'unexpected TIẾP NHẬN ĐỀ nameplate');
  assert.match(html, /class="sit-tray"/);
  assert.equal((html.match(/class="sit-folder-slot\b/g) || []).length, 5);
  assert.match(html, /sit-folder--cobalt/);
  assert.match(html, /sit-folder--incoming/);
  assert.match(html, /class="sit-sheet"/);
  assert.doesNotMatch(html, /sit-nameplate/);
});

test('SourcePaperLayer enters transitioning state when pointer transition is requested', () => {
  const html = renderToStaticMarkup(createElement(SourcePaperLayer, {
    hostRef: { current: null },
    transition: { key: 'tx-1', instant: false, startedAt: 0 },
  }));

  assert.match(html, /data-source-artwork="dom"/);
  assert.match(html, /data-source-paper=""|data-source-paper(?:[\s>])/);
  assert.match(html, /data-source-paper-phase="playing"/);
  assert.match(html, /data-source-transitioning="true"/);
  assert.doesNotMatch(html, /data-source-paper-still/);
});

test('computeFolderDrop computes Wave Press downward slide offsets across stacked folders', () => {
  assert.equal(computeFolderDrop(2, null), 0);
  assert.equal(computeFolderDrop(0, 2), 0);
  assert.equal(computeFolderDrop(1, 2), 0);
  assert.equal(computeFolderDrop(2, 2), 18);
  assert.equal(computeFolderDrop(3, 2), 8);
  assert.equal(computeFolderDrop(4, 2), 3);
  assert.equal(computeFolderDrop(4, 4), 18);
});
