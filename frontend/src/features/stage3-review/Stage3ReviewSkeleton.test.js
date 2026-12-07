import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const { default: Stage3ReviewSkeleton } = await import('./Stage3ReviewSkeleton.jsx');

test('Stage3ReviewSkeleton renders full 2-card skeleton without spinner on direct entry (arrivalPending=false)', async (t) => {
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
  });

  await act(async () => {
    root.render(React.createElement(Stage3ReviewSkeleton, { arrivalPending: false }));
  });

  const main = container.querySelector('main');
  assert.equal(main.getAttribute('data-s06-loading'), 'static');

  const status = container.querySelector('[role="status"]');
  assert.ok(status);
  assert.equal(status.getAttribute('aria-busy'), 'true');
  assert.ok(status.textContent.includes('Đang tải chi tiết đề thi'));

  const comparison = container.querySelector('[data-s06-skeleton-cards]');
  assert.equal(comparison.getAttribute('data-s06-skeleton-cards'), 'visible');
  assert.ok(container.querySelector('.stage3-session-header'));
  assert.ok(container.querySelector('.stage3-question-nav'));
  assert.ok(container.querySelector('.stage3-paper-card'));
  assert.ok(container.querySelector('.stage3-mirror-pose'));
  assert.ok(container.querySelector('.stage3-skeleton-footer'));
  assert.equal(container.querySelectorAll('.animate-spin').length, 0);
});

test('Stage3ReviewSkeleton keeps comparison cards empty while preserving top chrome on S05 arrival (arrivalPending=true)', async (t) => {
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
  });

  await act(async () => {
    root.render(React.createElement(Stage3ReviewSkeleton, { arrivalPending: true }));
  });

  const main = container.querySelector('main');
  assert.equal(main.getAttribute('data-s06-loading'), 'arrival');

  const status = container.querySelector('[role="status"]');
  assert.ok(status);
  assert.equal(status.getAttribute('aria-busy'), 'true');

  const comparison = container.querySelector('[data-s06-skeleton-cards]');
  assert.equal(comparison.getAttribute('data-s06-skeleton-cards'), 'hidden');
  assert.ok(container.querySelector('.stage3-session-header'));
  assert.ok(container.querySelector('.stage3-question-nav'));
  assert.equal(container.querySelectorAll('.stage3-paper-card').length, 0);
  assert.equal(container.querySelectorAll('.stage3-mirror-pose').length, 0);
  assert.equal(container.querySelectorAll('.stage3-skeleton-footer').length, 0);
});
