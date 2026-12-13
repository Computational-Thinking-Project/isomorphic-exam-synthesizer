import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const {
  default: LibraryPaperLayer,
  LIBRARY_SHELF_TRANSITION_MS,
  bananaEaseProgress,
} = await import('./LibraryPaperLayer.jsx');
const { ROUTE_ENTER_DURATION_MS } = await import('../motion/RouteTransitionStage.jsx');

test('LibraryPaperLayer renders Warm Wooden Archival Bookshelf DOM with blank spine labels', () => {
  const html = renderToStaticMarkup(createElement(LibraryPaperLayer, { hostRef: { current: null }, transition: null }));
  assert.match(html, /data-library-artwork="dom"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /<canvas\b/i);
  assert.doesNotMatch(html, /data:image\//i);
  assert.doesNotMatch(html, /x²\s*-\s*5x\s*\+\s*6\s*=\s*0/);
  assert.doesNotMatch(html, /f\(x\)/);
  assert.ok(!html.includes('THƯ VIỆN ĐỀ'), 'unexpected THƯ VIỆN ĐỀ nameplate');
  assert.doesNotMatch(html, /lbs-nameplate/);
  assert.match(html, /lbs-cover-dots/);
  assert.equal((html.match(/class="lbs-binder-slot\b/g) || []).length, 7);
  assert.equal((html.match(/class="lbs-slot-incoming\b/g) || []).length, 1);
  assert.ok(html.includes('lbs-binder-slot--leaned'));
  for (const code of ['GỐC', '101', '102', '103', '201', '202', '203', '301']) {
    assert.ok(!html.includes(code), `unexpected spine title: ${code}`);
  }
});

test('LibraryPaperLayer transition duration is 1180ms and follows monotone 3-phase Banana morph curve', () => {
  assert.equal(LIBRARY_SHELF_TRANSITION_MS, 1180);
  assert.equal(bananaEaseProgress(0), 0);
  assert.ok(Math.abs(bananaEaseProgress(0.30) - 0.20) < 1e-9);
  assert.ok(Math.abs(bananaEaseProgress(0.68) - 0.82) < 1e-9);
  assert.equal(bananaEaseProgress(1), 1);

  let previous = -1;
  for (let i = 0; i <= 40; i += 1) {
    const value = bananaEaseProgress(i / 40);
    assert.ok(value >= previous, `expected monotone curve at step ${i}`);
    previous = value;
  }
});

test('LibraryPaperLayer attaches and cleans up data-route-enter-dir unless GSAP shelf transition is active', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const prevMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false });

  const container = document.createElement('div');
  document.appendChild(container);
  const root = createRoot(container);

  try {
    await act(async () => {
      root.render(createElement(LibraryPaperLayer, {
        hostRef: { current: null },
        transition: null,
        routeEnterDir: 'backward',
      }));
    });

    const artwork = container.querySelector('.library-paper');
    assert.ok(artwork);
    assert.equal(artwork.getAttribute('data-route-enter-dir'), 'backward');

    await act(async () => {
      t.mock.timers.tick(ROUTE_ENTER_DURATION_MS - 1);
    });
    assert.equal(artwork.getAttribute('data-route-enter-dir'), 'backward');

    await act(async () => {
      t.mock.timers.tick(1);
    });
    assert.equal(artwork.getAttribute('data-route-enter-dir'), null);

    // Active S01->S02 GSAP transition suppresses routeEnterDir
    await act(async () => {
      root.render(createElement(LibraryPaperLayer, {
        hostRef: { current: null },
        transition: { key: 's01-s02', instant: false, paper: { left: 0, top: 0, width: 500, height: 280 } },
        routeEnterDir: 'backward',
      }));
    });
    assert.equal(artwork.getAttribute('data-route-enter-dir'), null);
  } finally {
    await act(async () => {
      root.unmount();
    });
    container.parentNode?.removeChild(container);
    window.matchMedia = prevMatchMedia;
    t.mock.timers.reset();
  }
});
