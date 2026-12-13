import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { DOMElement, ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const {
  BASE_TILT_RAD,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  REST_TILT_RAD,
  TILT_AXIS,
  TILT_SWAY_RAD,
  buildBlueprintScene,
  computeDynamicTilt,
  createInitialVisualState,
  normalizePlateCount,
  resolveVisualMode,
  stepBlueprintVisualState,
} = await import('./s03BlueprintGeometry.js');
const { renderS03BlueprintScene } = await import('./s03BlueprintRenderer.js');
const { default: S03BlueprintCanvas } = await import('./S03BlueprintCanvas.jsx');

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
    arc: () => { counters.arcs += 1; },
    ellipse: () => {},
    clip: () => { counters.clips += 1; },
    fill: () => { counters.fills += 1; },
    stroke: () => { counters.strokes += 1; },
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
  };
}

test('normalizePlateCount clamps 1..N questions into 2..10 visual plates and defaults invalid inputs to 6', () => {
  assert.equal(normalizePlateCount(null), 6);
  assert.equal(normalizePlateCount(undefined), 6);
  assert.equal(normalizePlateCount(0), 6);
  assert.equal(normalizePlateCount(-3), 6);
  assert.equal(normalizePlateCount(1), 2);
  assert.equal(normalizePlateCount(2), 2);
  assert.equal(normalizePlateCount(4), 4);
  assert.equal(normalizePlateCount(10), 10);
  assert.equal(normalizePlateCount(20), 10);
});

test('fixed oblique horizontal TILT_AXIS and computeDynamicTilt rock smoothly and settle cleanly', () => {
  assert.equal(TILT_AXIS.y, 0, 'Oblique horizontal axis lies purely in XZ plane');
  assert.ok(TILT_AXIS.x > 0.9 && TILT_AXIS.z > 0.2, 'Oblique axis angles ~16 deg off horizontal');

  const runningMin = computeDynamicTilt({ time: 7.2 * 0.75 }, 'running');
  const runningMax = computeDynamicTilt({ time: 7.2 * 0.25 }, 'running');
  assert.ok(Math.abs(runningMin - (BASE_TILT_RAD - TILT_SWAY_RAD)) < 1e-6);
  assert.ok(Math.abs(runningMax - (BASE_TILT_RAD + TILT_SWAY_RAD)) < 1e-6);

  const pendingMid = computeDynamicTilt({ time: 0 }, 'pending');
  const pendingPeak = computeDynamicTilt({ time: 8.8 * 0.25 }, 'pending');
  assert.ok(pendingPeak > pendingMid, 'Pending state rocks gently');
  assert.ok(pendingPeak - pendingMid < TILT_SWAY_RAD, 'Pending rocks more gently than running');

  assert.equal(computeDynamicTilt({ time: 1.8 }, 'failed'), REST_TILT_RAD, 'Failed locks at calm resting open angle');
  assert.equal(computeDynamicTilt({ time: 1.8, isSettled: true }, 'ready'), REST_TILT_RAD, 'Settled ready locks at resting angle');
  assert.equal(computeDynamicTilt({ time: 1.8 }, 'running', { reduced: true }), REST_TILT_RAD, 'Reduced motion locks at resting angle');
});

test('3D projection keeps all vertices inside 920x340 across both rocking extremes and max parallax, while shifting lighting', () => {
  assert.equal(LOGICAL_WIDTH, 920);
  assert.equal(LOGICAL_HEIGHT, 340);

  for (const mode of ['checking', 'pending', 'running', 'running-indeterminate', 'ready', 'failed', 'retrying']) {
    for (const time of [7.2 * 0.25, 7.2 * 0.75]) {
      for (const [py, pp] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) {
        const base = createInitialVisualState({
          status: mode === 'retrying' ? 'failed' : mode === 'running-indeterminate' ? 'running' : mode === 'checking' ? null : mode,
          ready: mode === 'ready',
          retryInProgress: mode === 'retrying',
          progressPercent: mode === 'running' ? 50 : undefined,
          measuredProgress: mode === 'running',
        });
        const state = { ...base, time, isSettled: false };
        const scene = buildBlueprintScene({
          visualState: state,
          visualMode: mode,
          plateCount: 10,
          pointerYaw: py,
          pointerPitch: pp,
        });

        const points = [
          ...scene.bed.top,
          ...scene.bed.front,
          ...scene.matQuad,
          ...scene.frontRail.top,
          ...scene.backRail.top,
          ...scene.scanner.gantryBeam.top,
          ...scene.scanner.frontPost.front,
          ...scene.scanner.backPost.front,
          ...scene.plates.flatMap((p) => [...p.topQuad, ...p.frontQuad, ...p.rightQuad, ...p.leftQuad]),
        ];

        for (const pt of points) {
          assert.ok(pt.x >= 0 && pt.x <= LOGICAL_WIDTH, `Point x=${pt.x} out of [0..${LOGICAL_WIDTH}] in mode ${mode}`);
          assert.ok(pt.y >= 0 && pt.y <= LOGICAL_HEIGHT, `Point y=${pt.y} out of [0..${LOGICAL_HEIGHT}] in mode ${mode}`);
        }
      }
    }
  }

  // Verify fixed world KEY_LIGHT shifts diffuse/specular as the rack rocks between 32 deg and 48 deg
  const stateLowTilt = {
    ...createInitialVisualState({ status: 'running', progressPercent: 50, measuredProgress: true }),
    time: 7.2 * 0.75,
  };
  const stateHighTilt = {
    ...stateLowTilt,
    time: 7.2 * 0.25,
  };
  const sceneLow = buildBlueprintScene({ visualState: stateLowTilt, visualMode: 'running', plateCount: 4 });
  const sceneHigh = buildBlueprintScene({ visualState: stateHighTilt, visualMode: 'running', plateCount: 4 });
  assert.notEqual(sceneLow.dynamicTiltRad, sceneHigh.dynamicTiltRad);
  assert.notEqual(
    sceneLow.plates[0].diffuse.toFixed(4),
    sceneHigh.plates[0].diffuse.toFixed(4),
    'Top-face lighting shifts dynamically as rack rocks around oblique horizontal axis',
  );
});

test('state machine transitions and live split-wipe clip renderer work across all modes', () => {
  assert.equal(resolveVisualMode({ status: null }), 'checking');
  assert.equal(resolveVisualMode({ status: 'pending' }), 'pending');
  assert.equal(resolveVisualMode({ status: 'running', measuredProgress: false }), 'running-indeterminate');
  assert.equal(resolveVisualMode({ status: 'running', measuredProgress: true }), 'running');
  assert.equal(resolveVisualMode({ status: 'failed' }), 'failed');
  assert.equal(resolveVisualMode({ status: 'failed', retryInProgress: true }), 'retrying');
  assert.equal(resolveVisualMode({ status: 'pending', ready: true }), 'ready');

  // Running with progress smoothly approaches target fraction and triggers live split-wipe on active plate
  let runningState = createInitialVisualState({ status: 'running', progressPercent: 0, measuredProgress: true });
  for (let i = 0; i < 40; i += 1) {
    runningState = stepBlueprintVisualState(runningState, {
      status: 'running',
      progressPercent: 35,
      measuredProgress: true,
    }, 0.03);
  }
  assert.ok(runningState.displayProgress > 0.32);
  const runningScene = buildBlueprintScene({ visualState: runningState, visualMode: 'running', plateCount: 4 });
  const sortedRunning = [...runningScene.plates].sort((a, b) => a.index - b.index);
  assert.ok(sortedRunning[0].blueprintFactor > 0.95, 'Completed early plate becomes full Blueprint');
  assert.ok(
    sortedRunning.some((p) => p.scanSplitU !== null && p.scanSplitU > 0.02 && p.scanSplitU < 0.98),
    'Active plate under scanner beam exposes scanSplitU for live split-wipe',
  );

  const runCounters = { clears: 0, fills: 0, strokes: 0, arcs: 0, clips: 0, transforms: [] };
  renderS03BlueprintScene(createMock2dContext(runCounters), runningScene);
  assert.ok(runCounters.clips >= 1, 'Live split-wipe invokes ctx.clip() on actively scanned plate');

  // Running indeterminate sweeps scanner without incrementing permanent displayProgress
  let indState = createInitialVisualState({ status: 'running', measuredProgress: false });
  const scannerSamples = [];
  for (let i = 0; i < 60; i += 1) {
    indState = stepBlueprintVisualState(indState, { status: 'running', measuredProgress: false }, 0.04);
    scannerSamples.push(indState.scannerU);
  }
  assert.equal(indState.displayProgress, 0);
  assert.ok(Math.max(...scannerSamples) - Math.min(...scannerSamples) > 0.35, 'Indeterminate mode sweeps scanner');

  // Failed state halts and jams one plate; retrying clears jam and rewinds scanner
  let failedState = runningState;
  for (let i = 0; i < 30; i += 1) {
    failedState = stepBlueprintVisualState(failedState, {
      status: 'failed',
      progressPercent: 50,
      measuredProgress: true,
    }, 0.03);
  }
  assert.ok(failedState.jamFactor > 0.9);
  const failedScene = buildBlueprintScene({ visualState: failedState, visualMode: 'failed', plateCount: 4 });
  assert.equal(failedScene.plates.filter((p) => p.jammed).length, 1, 'Failed mode tilts exact stalled plate');
  assert.equal(failedScene.scanner.beamColor, 'carmine');

  let retryState = failedState;
  for (let i = 0; i < 40; i += 1) {
    retryState = stepBlueprintVisualState(retryState, {
      status: 'failed',
      retryInProgress: true,
    }, 0.04);
  }
  assert.ok(retryState.jamFactor < 0.05, 'Retry un-jams plate');
  assert.ok(retryState.scannerU < 0.15, 'Retry rewinds scanner toward left dock');

  // Ready state runs one-shot sweep and settles
  let readyState = failedState;
  for (let i = 0; i < 80; i += 1) {
    readyState = stepBlueprintVisualState(readyState, {
      status: 'ready',
      ready: true,
      progressPercent: 100,
      measuredProgress: true,
    }, 0.03);
  }
  assert.equal(readyState.displayProgress, 1);
  assert.equal(readyState.isSettled, true, 'Ready animation settles cleanly to idle');
  const readyScene = buildBlueprintScene({ visualState: readyState, visualMode: 'ready', plateCount: 4 });
  assert.equal(readyScene.seal.active, true);
  assert.equal(readyScene.scanner.beamColor, 'moss');

  const readyCounters = { clears: 0, fills: 0, strokes: 0, arcs: 0, clips: 0, transforms: [] };
  renderS03BlueprintScene(createMock2dContext(readyCounters), readyScene);
  assert.equal(readyCounters.clears, 1);
  assert.ok(readyCounters.fills > 20);
  assert.ok(readyCounters.arcs >= 1, 'Ready seal arc rendered');
});

test('S03BlueprintCanvas scales 920x340 transform, pauses on hidden/offscreen, settles when ready, and cleans up', async (t) => {
  const counters = { clears: 0, fills: 0, strokes: 0, arcs: 0, clips: 0, transforms: [] };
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
    React.createElement(S03BlueprintCanvas, {
      status: 'running',
      ready: false,
      retryInProgress: false,
      progress: { completed: 2, total: 5 },
      questionCount: 5,
      progressPercent: 40,
    }),
  ));

  const stage = container.querySelector('[data-testid="s03-blueprint-canvas-stage"]');
  const canvas = container.querySelector('canvas');
  assert.ok(stage);
  assert.ok(canvas);
  assert.equal(stage.getAttribute('aria-hidden'), 'true');
  assert.equal(stage.getAttribute('data-blueprint-state'), 'running');
  assert.equal(stage.getAttribute('data-blueprint-plates'), '5');
  assert.ok(counters.clears > 0);
  assert.ok(counters.fills > 15);
  assert.ok(
    Math.abs(counters.transforms[0][0] - 720 / 920) < 1e-6
    && Math.abs(counters.transforms[0][3] - 266 / 340) < 1e-6,
  );
  assert.equal(activeRafs.size, 1);

  document.hidden = true;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  assert.equal(activeRafs.size, 0);
  assert.ok(cancelledIds.length > 0);

  document.hidden = false;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  assert.equal(activeRafs.size, 1);

  await act(async () => intersectionCallback([{ isIntersecting: false }]));
  assert.equal(activeRafs.size, 0);
  await act(async () => intersectionCallback([{ isIntersecting: true }]));
  assert.equal(activeRafs.size, 1);

  await act(async () => root.render(
    React.createElement(S03BlueprintCanvas, {
      status: 'ready',
      ready: true,
      retryInProgress: false,
      progress: { completed: 5, total: 5 },
      questionCount: 5,
      progressPercent: 100,
    }),
  ));
  assert.equal(stage.getAttribute('data-blueprint-state'), 'ready');

  const runNextFrame = (ts) => {
    const first = activeRafs.entries().next().value;
    if (!first) return false;
    const [id, callback] = first;
    activeRafs.delete(id);
    callback(ts);
    return true;
  };
  await act(async () => {
    for (let tMs = 100; tMs <= 2500; tMs += 40) {
      if (!runNextFrame(tMs)) break;
    }
  });
  assert.equal(activeRafs.size, 0, 'Ready animation must auto-stop rAF once settled');

  await act(async () => root.unmount());
  assert.equal(ioDisconnected, true);
});

test('prefers-reduced-motion renders still frame immediately without scheduling rAF', async (t) => {
  const counters = { clears: 0, fills: 0, strokes: 0, arcs: 0, clips: 0, transforms: [] };
  const originalGetContext = DOMElement.prototype.getContext;
  const originalRaf = window.requestAnimationFrame;
  const originalMatchMedia = window.matchMedia;
  let rafCalls = 0;

  DOMElement.prototype.getContext = function getContext(kind) {
    return kind === '2d' ? createMock2dContext(counters) : null;
  };
  window.requestAnimationFrame = () => {
    rafCalls += 1;
    return rafCalls;
  };
  window.matchMedia = (query) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    DOMElement.prototype.getContext = originalGetContext;
    window.requestAnimationFrame = originalRaf;
    window.matchMedia = originalMatchMedia;
  });

  await act(async () => root.render(
    React.createElement(S03BlueprintCanvas, {
      status: 'running',
      ready: false,
      progress: { completed: 3, total: 6 },
      questionCount: 6,
      progressPercent: 50,
    }),
  ));

  const stage = container.querySelector('[data-testid="s03-blueprint-canvas-stage"]');
  assert.equal(stage.getAttribute('data-blueprint-motion'), 'still');
  assert.equal(rafCalls, 0);
  assert.equal(counters.clears, 1);
  assert.ok(counters.fills > 15);
});

test('S03BlueprintCanvas renders cleanly without throwing when getContext returns a partial 2d stub', async (t) => {
  const originalGetContext = DOMElement.prototype.getContext;
  DOMElement.prototype.getContext = function getContext(kind) {
    return kind === '2d' ? { fillRect() {}, drawImage() {} } : null;
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    DOMElement.prototype.getContext = originalGetContext;
  });

  await act(async () => root.render(
    React.createElement(S03BlueprintCanvas, {
      status: 'running',
      ready: false,
      progress: { completed: 2, total: 5 },
      questionCount: 5,
      progressPercent: 40,
    }),
  ));

  const stage = container.querySelector('[data-testid="s03-blueprint-canvas-stage"]');
  const canvas = container.querySelector('canvas');
  assert.ok(stage);
  assert.ok(canvas);
});

test('event-driven Blueprint canvas settles idle rAF after ~900ms and wakes only on progress events or compact updates', async (t) => {
  const counters = { clears: 0, fills: 0, strokes: 0, arcs: 0, clips: 0, transforms: [] };
  const originalGetContext = DOMElement.prototype.getContext;
  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;

  const activeRafs = new Map();
  let nextRafId = 1;
  DOMElement.prototype.getContext = function getContext(kind) {
    return kind === '2d' ? createMock2dContext(counters) : null;
  };
  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    activeRafs.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    activeRafs.delete(id);
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    DOMElement.prototype.getContext = originalGetContext;
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
  });

  await act(async () => root.render(
    React.createElement(S03BlueprintCanvas, {
      compact: true,
      status: 'running',
      ready: false,
      progress: { completed: 2, total: 10 },
      questionCount: 10,
      progressPercent: 20,
    }),
  ));

  const stage = container.querySelector('[data-testid="s03-blueprint-canvas-stage"]');
  assert.equal(stage.getAttribute('data-blueprint-density'), 'compact');
  assert.equal(activeRafs.size, 1);

  const runFramesUntilSettled = async (startMs = 0) => {
    let tMs = startMs;
    await act(async () => {
      for (let i = 0; i < 60; i += 1) {
        const next = activeRafs.entries().next().value;
        if (!next) break;
        const [id, cb] = next;
        activeRafs.delete(id);
        tMs += 35;
        cb(tMs);
      }
    });
  };

  await runFramesUntilSettled(100);
  assert.equal(activeRafs.size, 0, 'Running canvas must stop rAF after ~900ms burst instead of spinning 120s');

  // New backend progress event wakes rAF cleanly, then settles again
  await act(async () => root.render(
    React.createElement(S03BlueprintCanvas, {
      compact: true,
      status: 'running',
      ready: false,
      progress: { completed: 5, total: 10 },
      questionCount: 10,
      progressPercent: 50,
    }),
  ));
  assert.equal(activeRafs.size, 1, 'Progress event re-wakes canvas for a bounded transition');
  await runFramesUntilSettled(3000);
  assert.equal(activeRafs.size, 0, 'Settled again after progress update completes');
});
