import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const { default: Stage3VariantMirrorCard } = await import('./Stage3VariantMirrorCard.jsx');

function attachLayoutMetrics(container, rectsByVersion) {
  const buttons = container.querySelectorAll('button');
  for (const btn of buttons) {
    const version = Number(btn.getAttribute('data-review-version'));
    const rect = rectsByVersion[version];
    if (!rect) continue;
    Object.defineProperties(btn, {
      offsetLeft: { configurable: true, get: () => rect.x },
      offsetTop: { configurable: true, get: () => rect.y },
      offsetWidth: { configurable: true, get: () => rect.w },
      offsetHeight: { configurable: true, get: () => rect.h },
    });
  }
}

function buildTabs(activeVersion) {
  return [1, 2, 3].map((vIdx) => React.createElement(
    'button',
    {
      key: vIdx,
      type: 'button',
      role: 'tab',
      'data-review-version': vIdx,
      'aria-selected': activeVersion === vIdx,
    },
    `Mã đề #${100 + vIdx}`,
  ));
}

test('Stage3VariantMirrorCard tracks active tab pill coordinates and activates transition after initial mount', async (t) => {
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
  });

  const rects = {
    1: { x: 20, y: 12, w: 120, h: 36 },
    2: { x: 148, y: 12, w: 132, h: 36 },
    3: { x: 288, y: 12, w: 124, h: 36 },
  };

  await act(async () => {
    root.render(React.createElement(
      Stage3VariantMirrorCard,
      { questionNo: 1, versionIndex: 1, tabs: buildTabs(1) },
      React.createElement('p', null, 'Nội dung câu 1'),
    ));
  });

  attachLayoutMetrics(container, rects);

  // Trigger resize observer/listener equivalent by updating to versionIndex 1 once layout metrics are attached,
  // or simulate ResizeObserver if present in environment. Verify re-render positions slider cleanly.
  await act(async () => {
    root.render(React.createElement(
      Stage3VariantMirrorCard,
      { questionNo: 1, versionIndex: 1, tabs: buildTabs(1) },
      React.createElement('p', null, 'Nội dung câu 1'),
    ));
  });

  const tablist = container.querySelector('[role="tablist"]');
  const slider = container.querySelector('.stage3-version-slider');
  assert.equal(tablist.getAttribute('data-slider-ready'), 'true');
  assert.equal(tablist.getAttribute('data-slider-animated'), 'false');
  assert.equal(slider.style.transform, 'translate3d(20px, 12px, 0)');
  assert.equal(slider.style.width, '120px');
  assert.equal(slider.style.height, '36px');

  await act(async () => {
    root.render(React.createElement(
      Stage3VariantMirrorCard,
      { questionNo: 1, versionIndex: 2, tabs: buildTabs(2) },
      React.createElement('p', null, 'Nội dung câu 1'),
    ));
  });

  assert.equal(tablist.getAttribute('data-slider-ready'), 'true');
  assert.equal(tablist.getAttribute('data-slider-animated'), 'true');
  assert.equal(slider.style.transform, 'translate3d(148px, 12px, 0)');
  assert.equal(slider.style.width, '132px');
  assert.equal(slider.style.height, '36px');
});

test('Stage3VariantMirrorCard keeps data-slider-ready="false" when layout dimensions are zero (fallback)', async (t) => {
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
  });

  await act(async () => {
    root.render(React.createElement(
      Stage3VariantMirrorCard,
      { questionNo: 1, versionIndex: 2, tabs: buildTabs(2) },
      React.createElement('p', null, 'Nội dung câu 1'),
    ));
  });

  const tablist = container.querySelector('[role="tablist"]');
  const slider = container.querySelector('.stage3-version-slider');
  assert.equal(tablist.getAttribute('data-slider-ready'), 'false');
  assert.equal(tablist.getAttribute('data-slider-animated'), 'false');
  assert.equal(slider.style.transform, undefined);
});
