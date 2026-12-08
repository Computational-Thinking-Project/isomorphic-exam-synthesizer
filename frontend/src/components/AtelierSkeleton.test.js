import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../test-support/domHarness.js';

ensureDomEnvironment();
register('../test-loader.mjs', import.meta.url);

const { createRoot } = await import('react-dom/client');
const { SkeletonBlock, SkeletonText, SkeletonRegion } = await import('./AtelierSkeleton.jsx');

async function renderIntoDom(element) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

describe('AtelierSkeleton primitives', () => {
  it('SkeletonBlock renders aria-hidden span with expected CSS geometry', async () => {
    const view = await renderIntoDom(
      React.createElement(SkeletonBlock, { width: 120, height: 24, radius: 12, className: 'custom-sk' }),
    );
    try {
      const span = view.container.querySelector('span');
      assert.ok(span);
      assert.equal(span.getAttribute('aria-hidden'), 'true');
      assert.match(span.getAttribute('class') || '', /atelier-skeleton-block/);
      assert.match(span.getAttribute('class') || '', /custom-sk/);
      assert.equal(span.style.width, '120px');
      assert.equal(span.style.height, '24px');
      assert.equal(span.style.borderRadius, '12px');
    } finally {
      await view.unmount();
    }
  });

  it('SkeletonText renders exact line count inside aria-hidden container', async () => {
    const view = await renderIntoDom(
      React.createElement(SkeletonText, { lines: ['60%', '90%', '40%'], height: 14, gap: 10 }),
    );
    try {
      const wrapper = view.container.querySelector('.atelier-skeleton-text');
      assert.ok(wrapper);
      assert.equal(wrapper.getAttribute('aria-hidden'), 'true');
      const blocks = view.container.querySelectorAll('.atelier-skeleton-block');
      assert.equal(blocks.length, 3);
      assert.equal(blocks[0].style.width, '60%');
      assert.equal(blocks[1].style.width, '90%');
      assert.equal(blocks[2].style.width, '40%');
    } finally {
      await view.unmount();
    }
  });

  it('SkeletonRegion exposes accessible status + aria-busy and hides decorative skeleton markup', async () => {
    const view = await renderIntoDom(
      React.createElement(
        SkeletonRegion,
        { label: 'Đang tải danh sách đề…' },
        React.createElement(SkeletonBlock, { width: '50%', height: 20 }),
      ),
    );
    try {
      const region = view.container.querySelector('[role="status"]');
      assert.ok(region);
      assert.equal(region.getAttribute('aria-busy'), 'true');
      assert.equal(region.getAttribute('aria-live'), 'polite');
      assert.match(region.textContent, /Đang tải danh sách đề…/);
      const hiddenWrapper = region.querySelector('[aria-hidden="true"]');
      assert.ok(hiddenWrapper);
    } finally {
      await view.unmount();
    }
  });
});
