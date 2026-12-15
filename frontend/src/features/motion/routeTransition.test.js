import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { computeRouteTransition, resolveRouteDescriptor } from './routeTransitionOrder.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const { MemoryRouter, Route, Routes, useNavigate } = await import('react-router-dom');
const {
  default: RouteTransitionStage,
  peekRouteEnterDirection,
  resetRouteTransitionSnapshot,
} = await import('./RouteTransitionStage.jsx');

const h = React.createElement;

function setReducedMotion(matches) {
  window.matchMedia = () => ({ matches });
}

test('computeRouteTransition computes workflow progress and nav directions with opt-outs', () => {
  assert.equal(resolveRouteDescriptor('/session/s1/stage3')?.order, 3);
  assert.equal(resolveRouteDescriptor('/bank/b1')?.isDetail, true);

  // Workflow forward & backward
  assert.deepEqual(
    computeRouteTransition('/session/s1/stage2', '/session/s1/stage3'),
    { enabled: true, dir: 1 },
  );
  assert.deepEqual(
    computeRouteTransition('/session/s1/stage3', '/session/s1/stage3/preview'),
    { enabled: true, dir: 1 },
  );
  assert.deepEqual(
    computeRouteTransition('/session/s1/stage3/preview', '/session/s1/export'),
    { enabled: true, dir: 1 },
  );
  assert.deepEqual(
    computeRouteTransition('/session/s1/export', '/session/s1/stage3/preview'),
    { enabled: true, dir: -1 },
  );
  assert.deepEqual(
    computeRouteTransition('/session/s1/stage3', '/session/s1/stage2'),
    { enabled: true, dir: -1 },
  );
  assert.deepEqual(
    computeRouteTransition('/session/s1/stage2', '/session/s1/stage1'),
    { enabled: true, dir: -1 },
  );

  // Top nav forward & backward
  assert.deepEqual(
    computeRouteTransition('/dashboard', '/bank'),
    { enabled: true, dir: 1 },
  );
  assert.deepEqual(
    computeRouteTransition('/bank', '/bank/item-1'),
    { enabled: true, dir: 1 },
  );
  assert.deepEqual(
    computeRouteTransition('/bank/item-1', '/bank'),
    { enabled: true, dir: -1 },
  );
  assert.deepEqual(
    computeRouteTransition('/bank', '/statistics'),
    { enabled: true, dir: 1 },
  );
  assert.deepEqual(
    computeRouteTransition('/settings', '/dashboard'),
    { enabled: true, dir: -1 },
  );

  // Opt-out for bespoke choreography & same route
  assert.equal(
    computeRouteTransition('/session/s1/stage2', '/session/s1/stage3', { s05ReviewArrival: { token: 1 } }).enabled,
    false,
  );
  assert.deepEqual(
    computeRouteTransition('/bank', '/bank/item-1', { bankDossierOpen: { bankItemId: 'item-1' } }),
    { enabled: false, dir: 1, reason: 'bank-dossier-open' },
  );
  assert.equal(computeRouteTransition('/dashboard', '/session/s1/stage1').enabled, false);
  assert.equal(computeRouteTransition('/session/s1/stage1', '/session/s1/stage2').enabled, false);
  assert.equal(computeRouteTransition('/session/s1/stage3', '/session/s1/stage3').enabled, false);
});

function ShellWrapper({ onReady }) {
  const navigate = useNavigate();
  onReady?.(navigate);
  return h(RouteTransitionStage);
}

test('RouteTransitionStage renders exiting + entering directional slots and cleans up exiting slot', async () => {
  const container = document.createElement('div');
  document.appendChild(container);
  setReducedMotion(false);
  resetRouteTransitionSnapshot();

  const root = createRoot(container);
  let navigateFn;

  try {
    await act(async () => {
      root.render(
        h(
          MemoryRouter,
          { initialEntries: ['/session/s1/stage2'] },
          h(
            Routes,
            null,
            h(
              Route,
              { element: h(ShellWrapper, { onReady: (fn) => { navigateFn = fn; } }) },
              h(Route, { path: '/session/:id/stage1', element: h('div', { 'data-screen': 's1' }, 'S03') }),
              h(Route, { path: '/session/:id/stage2', element: h('div', { 'data-screen': 's2' }, 'S04') }),
              h(Route, { path: '/session/:id/stage3', element: h('div', { 'data-screen': 's3' }, 'S06') }),
              h(Route, { path: '/session/:id/stage3/preview', element: h('div', { 'data-screen': 's3p' }, 'S07') }),
            ),
          ),
        ),
      );
    });

    const stage = container.querySelector('.route-transition-stage');
    assert.ok(stage);
    assert.equal(stage.getAttribute('data-route-transitioning'), null);

    // Forward: stage2 -> stage3
    await act(async () => {
      navigateFn('/session/s1/stage3');
    });
    assert.equal(stage.getAttribute('data-route-transitioning'), 'true');
    assert.equal(stage.getAttribute('data-transition-dir'), 'forward');
    const exiting = stage.querySelector('.route-transition-slot-exiting');
    const active = stage.querySelector('.route-transition-slot-active');
    assert.ok(exiting);
    assert.equal(exiting.getAttribute('data-transition-dir'), 'forward');
    assert.equal(exiting.getAttribute('aria-hidden'), 'true');
    assert.ok(exiting.textContent.includes('S04'));
    assert.equal(active.getAttribute('data-transition-dir'), 'forward');
    assert.ok(active.textContent.includes('S06'));

    // Backward: stage3 -> stage2
    await act(async () => {
      navigateFn('/session/s1/stage2');
    });
    assert.equal(stage.getAttribute('data-transition-dir'), 'backward');
    assert.equal(stage.querySelector('.route-transition-slot-exiting').getAttribute('data-transition-dir'), 'backward');
    assert.equal(stage.querySelector('.route-transition-slot-active').getAttribute('data-transition-dir'), 'backward');

    // Wait for exit + enter cleanup
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 620));
    });
    assert.equal(stage.querySelector('.route-transition-slot-exiting'), null);
    assert.equal(stage.getAttribute('data-route-transitioning'), null);
    assert.equal(stage.querySelector('.route-transition-slot-active').getAttribute('data-transition-dir'), null);

    // Search-only change on same pathname should not trigger transition
    await act(async () => {
      navigateFn('/session/s1/stage2?q=test');
    });
    assert.equal(stage.getAttribute('data-route-transitioning'), null);

    // prefers-reduced-motion disables transition
    setReducedMotion(true);
    await act(async () => {
      navigateFn('/session/s1/stage3/preview');
    });
    assert.equal(stage.getAttribute('data-route-transitioning'), null);
    assert.equal(stage.querySelector('.route-transition-slot-exiting'), null);
  } finally {
    await act(async () => {
      root.unmount();
    });
    container.parentNode?.removeChild(container);
    resetRouteTransitionSnapshot();
  }
});

test('peekRouteEnterDirection infers backward entry to /dashboard after leaving /bank or /statistics', async () => {
  const container = document.createElement('div');
  document.appendChild(container);
  setReducedMotion(false);
  resetRouteTransitionSnapshot();

  assert.equal(peekRouteEnterDirection('/dashboard'), null);

  const root = createRoot(container);
  let navigateFn;

  try {
    await act(async () => {
      root.render(
        h(
          MemoryRouter,
          { initialEntries: ['/bank'] },
          h(
            Routes,
            null,
            h(
              Route,
              { element: h(ShellWrapper, { onReady: (fn) => { navigateFn = fn; } }) },
              h(Route, { path: '/bank', element: h('div', null, 'Bank') }),
              h(Route, { path: '/statistics', element: h('div', null, 'Stats') }),
            ),
          ),
        ),
      );
    });

    assert.equal(peekRouteEnterDirection('/dashboard'), 'backward');
    assert.equal(peekRouteEnterDirection('/bank'), null);

    await act(async () => {
      navigateFn('/statistics');
    });
    assert.equal(peekRouteEnterDirection('/dashboard'), 'backward');

    setReducedMotion(true);
    assert.equal(peekRouteEnterDirection('/dashboard'), null);
  } finally {
    setReducedMotion(false);
    await act(async () => {
      root.unmount();
    });
    container.parentNode?.removeChild(container);
    resetRouteTransitionSnapshot();
  }
});
