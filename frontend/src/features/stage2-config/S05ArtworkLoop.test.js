import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment, DOMElement } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { default: Artwork } = await import('./S05ArtworkLoop.jsx');

function createMock2dContext(counters) {
  const gradStub = { addColorStop: () => {} };
  return {
    save: () => {},
    restore: () => {},
    setTransform: (...args) => { counters.transforms.push(args); },
    clearRect: () => { counters.clears += 1; },
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    fill: () => { counters.fills += 1; },
    stroke: () => {},
    fillRect: () => {},
    clip: () => {},
    translate: () => {},
    scale: () => {},
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
  };
}

test('3D canvas loop uses 960x540 logical transform, pauses on hidden or offscreen IntersectionObserver, resumes, and cleans up', async (t) => {
  const counters = { clears: 0, fills: 0, transforms: [] };
  const originalGetContext = DOMElement.prototype.getContext;
  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;
  const originalIO = globalThis.IntersectionObserver;

  const activeRafs = new Map();
  let nextRafId = 1;
  let cancelledIds = [];
  let intersectionCallback = null;
  let ioDisconnected = false;

  DOMElement.prototype.getContext = function getContext(kind) {
    return kind === '2d' ? createMock2dContext(counters) : null;
  };
  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    activeRafs.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    cancelledIds.push(id);
    activeRafs.delete(id);
  };
  globalThis.IntersectionObserver = class MockIntersectionObserver {
    constructor(cb) {
      intersectionCallback = cb;
    }
    observe() {}
    disconnect() {
      ioDisconnected = true;
    }
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    DOMElement.prototype.getContext = originalGetContext;
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
    globalThis.IntersectionObserver = originalIO;
    document.hidden = false;
  });

  await act(async () => root.render(
    React.createElement(
      React.StrictMode,
      null,
      React.createElement(Artwork, { numVersions: 4, generationMode: 'ai_generation' }),
    ),
  ));

  const wrapper = container.querySelector('.s05-artwork');
  const canvas = container.querySelector('canvas');
  assert.ok(wrapper);
  assert.ok(canvas);
  assert.match(canvas.getAttribute('class') || '', /s05-canvas/);
  assert.equal(container.querySelector('video'), null);
  assert.equal(container.querySelector('img'), null);
  assert.equal(wrapper.getAttribute('data-artwork-kind'), 'canvas-3d-loop');
  assert.equal(wrapper.getAttribute('data-artwork-versions'), '4');
  assert.equal(wrapper.getAttribute('data-artwork-mode'), 'ai_generation');
  assert.ok(counters.clears > 0, 'Initial frame should paint on 2D canvas');
  assert.ok(counters.fills > 10, 'Initial frame should draw studio floor + mirror + 3D paper slices');
  assert.ok(
    Math.abs(counters.transforms[0][0] - 560 / 960) < 1e-6 &&
      Math.abs(counters.transforms[0][3] - 315 / 540) < 1e-6,
    'Canvas transform must scale logical 960x540 space to backing buffer',
  );
  assert.equal(activeRafs.size, 1, 'Should have exactly 1 active rAF handle');

  // Hide document -> cancels rAF
  document.hidden = true;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  assert.equal(activeRafs.size, 0, 'Hidden tab must cancel rAF loop');
  assert.ok(cancelledIds.length > 0);

  // Resume document -> re-schedules rAF
  document.hidden = false;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  assert.equal(activeRafs.size, 1, 'Visible tab must resume rAF loop');

  // Scroll outside viewport -> cancels rAF; back into viewport -> resumes rAF
  assert.equal(typeof intersectionCallback, 'function');
  await act(async () => intersectionCallback([{ isIntersecting: false }]));
  assert.equal(activeRafs.size, 0, 'Offscreen artwork must cancel rAF loop');
  await act(async () => intersectionCallback([{ isIntersecting: true }]));
  assert.equal(activeRafs.size, 1, 'Visible intersecting artwork must resume rAF loop');

  const firstClearCount = counters.clears;
  const runNextFrame = (ts) => {
    const first = activeRafs.entries().next().value;
    if (!first) return;
    const [id, callback] = first;
    activeRafs.delete(id);
    callback(ts);
  };
  await act(async () => {
    runNextFrame(100);
    runNextFrame(116);
  });
  assert.ok(counters.clears > firstClearCount, 'rAF tick must advance phase and repaint');
  assert.equal(activeRafs.size, 1);

  // Unmount cancels remaining rAF and disconnects IntersectionObserver
  await act(async () => root.unmount());
  assert.equal(activeRafs.size, 0);
  assert.equal(ioDisconnected, true);
});

test('reduced motion and paused states render a single still 3D frame without scheduling rAF', async (t) => {
  const counters = { clears: 0, fills: 0, transforms: [] };
  const originalGetContext = DOMElement.prototype.getContext;
  const originalRaf = window.requestAnimationFrame;
  let rafCalls = 0;

  DOMElement.prototype.getContext = function getContext(kind) {
    return kind === '2d' ? createMock2dContext(counters) : null;
  };
  window.requestAnimationFrame = () => {
    rafCalls += 1;
    return rafCalls;
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    DOMElement.prototype.getContext = originalGetContext;
    window.requestAnimationFrame = originalRaf;
  });

  for (const props of [
    { reduced: true, numVersions: 2, generationMode: 'shuffle_only' },
    { paused: true, numVersions: 2, generationMode: 'shuffle_only' },
  ]) {
    const clearsBefore = counters.clears;
    await act(async () => root.render(React.createElement(Artwork, props)));
    const wrapper = container.querySelector('.s05-artwork');
    assert.ok(container.querySelector('canvas'));
    assert.equal(wrapper.getAttribute('data-artwork-kind'), 'canvas-3d-still');
    assert.equal(wrapper.getAttribute('data-artwork-versions'), '2');
    assert.equal(wrapper.getAttribute('data-artwork-mode'), 'shuffle_only');
    assert.ok(counters.clears > clearsBefore, 'Static mode must still draw the 3D frame once');
    assert.equal(rafCalls, 0, 'Static mode must not schedule continuous animation');
  }
});
