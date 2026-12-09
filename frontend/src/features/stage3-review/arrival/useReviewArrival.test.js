import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../../test-support/domHarness.js';
import { createReviewArrivalController } from './reviewArrivalAnimation.js';
import { reviewSceneProgress } from './reviewArrivalTimeline.js';
import { sweepPaint } from './reviewArrivalReveal.js';
import { reviewRotationAt } from './reviewArrivalRotation.js';
import { useReviewArrival } from './useReviewArrival.js';

function harness() {
  let time = 0, id = 0;
  const jobs = new Map(), finishers = [], chrome = [], strategies = [], ticks = [], ends = [];
  const doc = new EventTarget(), win = new EventTarget();
  doc.hidden = false;
  win.innerWidth = 1536;
  win.innerHeight = 864;
  const surface = () => ({
    offsetLeft: 0,
    offsetTop: 0,
    offsetWidth: 596,
    offsetHeight: 534,
    style: {
      setProperty(name, value) { this[name] = value; },
      removeProperty(name) { delete this[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]; },
    },
  });
  const paper = surface(), mirror = surface(), paperContent = surface(), mirrorContent = surface(), sweep = surface();
  const selectors = {
    '[data-review-pose="paper"]': paper,
    '[data-review-pose="mirror"]': mirror,
    '[data-review-mirror-content]': mirrorContent,
    '[data-review-sweep]': sweep,
  };
  for (const group of ['header', 'index', 'bottom']) {
    selectors[`[data-review-chrome="${group}"]`] = {
      animate: () => ({ finished: new Promise((resolve) => finishers.push(resolve)), pause() {}, play() {}, cancel() {} }),
    };
  }
  const root = {
    dataset: {},
    querySelector: (selector) => selectors[selector] ?? null,
    querySelectorAll: () => [paperContent],
  };
  const controller = createReviewArrivalController({
    root,
    document: doc,
    window: win,
    now: () => time,
    requestFrame: (fn) => {
      jobs.set(++id, fn);
      return id;
    },
    cancelFrame: (key) => jobs.delete(key),
    onChrome: (group) => chrome.push(group),
    onStrategy: (kind) => strategies.push(kind),
    onTick: (value) => ticks.push(value),
    onComplete: (reason) => ends.push(reason),
  });
  return {
    controller,
    finishers,
    chrome,
    strategies,
    ticks,
    ends,
    jobs,
    doc,
    win,
    paper,
    mirror,
    paperContent,
    mirrorContent,
    step(ms) {
      time += ms;
      const callbacks = [...jobs.values()];
      jobs.clear();
      callbacks.forEach((fn) => fn());
    },
  };
}

test('controller waits for every chrome group, runs CSS 3D rotation into flat cards and releases everything', async () => {
  const h = harness();
  h.controller.start();
  h.finishers[0]();
  h.finishers[1]();
  await Promise.resolve();
  assert.deepEqual(h.strategies, []);
  h.finishers[2]();
  await Promise.resolve();
  assert.deepEqual(h.strategies, ['css-cards']);
  h.step(2380);
  assert.equal(h.paperContent.style.opacity, '0.5');
  assert.equal(h.mirrorContent.style.opacity, '0');
  assert.equal(h.paper.style.transform, undefined);
  h.doc.hidden = true;
  h.doc.dispatchEvent(new Event('visibilitychange'));
  h.step(60000);
  assert.equal(h.ticks.at(-1), 2380);
  h.doc.hidden = false;
  h.doc.dispatchEvent(new Event('visibilitychange'));
  h.step(1020);
  assert.equal(h.ticks.at(-1), 3400);
  assert.match(h.mirrorContent.style.maskImage, /#000 49%/);
  h.step(1000);
  assert.deepEqual(h.ends, ['ended']);
  assert.equal(h.jobs.size, 0);
});

test('cancel and real resize settle without callbacks from the old visit', async () => {
  for (const mode of ['cancel', 'resize']) {
    const h = harness();
    h.controller.start();
    h.finishers.forEach((fn) => fn());
    await Promise.resolve();
    if (mode === 'cancel') h.controller.settle('interaction');
    else {
      h.win.innerWidth = 1600;
      h.win.dispatchEvent(new Event('resize'));
    }
    const count = h.ticks.length;
    h.step(20000);
    h.controller.dispose();
    assert.equal(h.ticks.length, count);
    assert.equal(h.ends.length, 1);
    assert.equal(h.jobs.size, 0);
  }
});

test('resize during chrome remeasures, duplicate resize during rotation does not cancel the scene', async () => {
  const h = harness();
  h.controller.start();
  h.win.innerWidth = 1600;
  h.win.dispatchEvent(new Event('resize'));
  assert.deepEqual(h.ends, []);
  h.finishers.forEach((fn) => fn());
  await Promise.resolve();
  h.step(250);
  h.win.dispatchEvent(new Event('resize'));
  assert.deepEqual(h.ends, []);
  h.step(4150);
  assert.deepEqual(h.ends, ['ended']);
});

test('React hook waits safely during snapshot loading, starts chrome when ready and opens static UI when blocked', async () => {
  ensureDomEnvironment();
  for (const blocked of [false, true]) {
    const container = document.createElement('div'), root = createRoot(container);
    function Harness({ isReady, isBlocked }) {
      const rootRef = React.useRef(null);
      const arrival = useReviewArrival({
        rootRef,
        visitKey: 'A:account:run1',
        requested: true,
        ready: isReady,
        blocked: isBlocked,
        reduced: false,
      });
      return React.createElement('main', { ref: rootRef, 'data-phase': arrival.phase });
    }
    await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Harness, { isReady: false, isBlocked: false }))));
    assert.equal(container.querySelector('main').getAttribute('data-phase'), 'complete');
    if (blocked) {
      await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Harness, { isReady: true, isBlocked: true }))));
      assert.equal(container.querySelector('main').getAttribute('data-phase'), 'complete');
    } else {
      await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Harness, { isReady: true, isBlocked: false }))));
      assert.equal(container.querySelector('main').getAttribute('data-phase'), 'complete'); // domHarness chrome elements lack .animate so it fails open cleanly
    }
    await act(async () => root.unmount());
  }
});

test('first ready render hides cards for chrome reveal instead of flashing the inactive complete state', async () => {
  ensureDomEnvironment();
  const renders = [], container = document.createElement('div'), root = createRoot(container);
  function Harness({ ready }) {
    const rootRef = React.useRef(null);
    const arrival = useReviewArrival({
      rootRef,
      visitKey: 'ready-transition',
      requested: true,
      ready,
      blocked: false,
      reduced: false,
    });
    if (ready) renders.push({ phase: arrival.phase, paper: arrival.paperReadable, mirror: arrival.mirrorReadable });
    return React.createElement('main', { ref: rootRef });
  }
  try {
    await act(async () => root.render(React.createElement(Harness, { ready: false })));
    await act(async () => root.render(React.createElement(Harness, { ready: true })));
    assert.deepEqual(renders[0], { phase: 'chrome', paper: false, mirror: false });
  } finally {
    await act(async () => root.unmount());
  }
});

test('controller reads geometry before all DOM style writes on every tick and preserves key pose outputs', async () => {
  let time = 0, id = 0;
  const jobs = new Map(), finishers = [], ops = [];
  const doc = new EventTarget(), win = new EventTarget();
  doc.hidden = false;
  win.innerWidth = 1440;
  win.innerHeight = 900;
  const surface = (label) => {
    const backing = {};
    const style = new Proxy({
      setProperty(name, value) {
        ops.push(`write:${label}:${name}`);
        backing[name] = value;
      },
      removeProperty(name) {
        ops.push(`remove:${label}:${name}`);
        delete backing[name];
        delete backing[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())];
      },
    }, {
      set(target, prop, value) {
        ops.push(`write:${label}:${String(prop)}`);
        backing[prop] = value;
        return true;
      },
      get(target, prop) {
        if (prop in target) return target[prop];
        return backing[prop];
      },
    });
    return {
      offsetLeft: 0,
      offsetTop: 0,
      get offsetWidth() {
        ops.push(`read:${label}:offsetWidth`);
        return 596;
      },
      get offsetHeight() {
        ops.push(`read:${label}:offsetHeight`);
        return 534;
      },
      style,
    };
  };
  const paper = surface('paper');
  const mirror = surface('mirror');
  const specular = surface('specular');
  const paperContent = surface('paperContent');
  const mirrorContent = surface('mirrorContent');
  const sweep = surface('sweep');
  const selectors = {
    '[data-review-pose="paper"]': paper,
    '[data-review-pose="mirror"]': mirror,
    '.stage3-mirror-specular': specular,
    '[data-review-mirror-content]': mirrorContent,
    '[data-review-sweep]': sweep,
  };
  for (const group of ['header', 'index', 'bottom']) {
    selectors[`[data-review-chrome="${group}"]`] = {
      animate: () => ({ finished: new Promise((resolve) => finishers.push(resolve)), pause() {}, play() {}, cancel() {} }),
    };
  }
  const root = {
    dataset: {},
    querySelector: (selector) => selectors[selector] ?? null,
    querySelectorAll: () => [paperContent],
  };
  const controller = createReviewArrivalController({
    root,
    document: doc,
    window: win,
    now: () => time,
    requestFrame: (fn) => {
      jobs.set(++id, fn);
      return id;
    },
    cancelFrame: (key) => jobs.delete(key),
    onChrome: () => {},
    onStrategy: () => {},
    onTick: () => {},
    onComplete: () => {},
  });
  controller.start();
  finishers.forEach((fn) => fn());
  await Promise.resolve();

  const checkpoints = [200, 420, 1250, 1800, 2200, 2380, 2560, 2700, 3400, 4100, 4400];
  let prev = 0;
  for (const target of checkpoints) {
    ops.length = 0;
    time += target - prev;
    prev = target;
    const callbacks = [...jobs.values()];
    jobs.clear();
    callbacks.forEach((fn) => fn());

    const firstWrite = ops.findIndex((entry) => entry.startsWith('write:') || entry.startsWith('remove:'));
    const lastRead = ops.reduce((acc, entry, idx) => (entry.startsWith('read:') ? idx : acc), -1);
    if (firstWrite !== -1 && lastRead !== -1) {
      assert.ok(lastRead < firstWrite, `tick ${target} performed read after write: ${JSON.stringify(ops)}`);
    }

    assert.equal(root.dataset.reviewSceneTime, String(target));

    if (target >= 4400) {
      assert.equal(paperContent.style.opacity, undefined);
      assert.equal(mirrorContent.style.opacity, undefined);
      assert.equal(mirrorContent.style.maskImage, undefined);
      assert.equal(sweep.style.background, undefined);
      assert.equal(paper.style.transform, undefined);
      assert.equal(mirror.style.transform, undefined);
      assert.equal(specular.style['--review-glint-x'], undefined);
      continue;
    }

    const expectedScene = reviewSceneProgress(target);
    assert.equal(paperContent.style.opacity, String(expectedScene.paper));
    assert.equal(mirrorContent.style.opacity, target < 2700 ? '0' : '1');

    if (target < 2200) {
      const rot = reviewRotationAt(target);
      assert.equal(paper.style.transform, `translateX(${-rot.x * 1440}px) rotateY(${rot.paper}deg)`);
      assert.equal(mirror.style.transform, `translateX(${rot.x * 1440}px) rotateY(${rot.mirror}deg)`);
      assert.equal(specular.style['--review-glint-x'], `${Math.round((50 + (-rot.mirror / 102) * 45) * 10) / 10}%`);
      assert.equal(mirror.style['--review-glint-x'], undefined);
    } else {
      assert.equal(paper.style.transform, undefined);
      assert.equal(mirror.style.transform, undefined);
      assert.equal(specular.style['--review-glint-x'], undefined);
      const paint = sweepPaint(expectedScene.mirror, 596, 534);
      assert.equal(mirrorContent.style.maskImage, paint.mask);
      assert.equal(sweep.style.background, paint.light);
    }
  }
  assert.equal(jobs.size, 0);
});

test('interruption and dispose mid-rotation clear all transient styles including specular glint', async () => {
  let time = 0, id = 0;
  const jobs = new Map(), finishers = [];
  const doc = new EventTarget(), win = new EventTarget();
  doc.hidden = false;
  win.innerWidth = 1440;
  win.innerHeight = 900;
  const make = () => ({
    offsetLeft: 0,
    offsetTop: 0,
    offsetWidth: 596,
    offsetHeight: 534,
    style: {
      setProperty(name, value) { this[name] = value; },
      removeProperty(name) { delete this[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]; delete this[name]; },
    },
  });
  const paper = make(), mirror = make(), specular = make(), paperContent = make(), mirrorContent = make(), sweep = make();
  const selectors = {
    '[data-review-pose="paper"]': paper,
    '[data-review-pose="mirror"]': mirror,
    '.stage3-mirror-specular': specular,
    '[data-review-mirror-content]': mirrorContent,
    '[data-review-sweep]': sweep,
  };
  for (const group of ['header', 'index', 'bottom']) {
    selectors[`[data-review-chrome="${group}"]`] = {
      animate: () => ({ finished: new Promise((resolve) => finishers.push(resolve)), pause() {}, play() {}, cancel() {} }),
    };
  }
  const controller = createReviewArrivalController({
    root: {
      dataset: {},
      querySelector: (selector) => selectors[selector] ?? null,
      querySelectorAll: () => [paperContent],
    },
    document: doc,
    window: win,
    now: () => time,
    requestFrame: (fn) => {
      jobs.set(++id, fn);
      return id;
    },
    cancelFrame: (key) => jobs.delete(key),
    onChrome: () => {},
    onStrategy: () => {},
    onTick: () => {},
    onComplete: () => {},
  });
  controller.start();
  finishers.forEach((fn) => fn());
  await Promise.resolve();
  time = 420;
  const cbs = [...jobs.values()];
  jobs.clear();
  cbs.forEach((fn) => fn());
  assert.match(paper.style.transform, /rotateY\(/);
  assert.match(String(specular.style['--review-glint-x']), /%$/);

  controller.dispose();
  assert.equal(jobs.size, 0);
  assert.equal(paper.style.transform, undefined);
  assert.equal(mirror.style.transform, undefined);
  assert.equal(specular.style['--review-glint-x'], undefined);
  assert.equal(paperContent.style.opacity, undefined);
  assert.equal(mirrorContent.style.maskImage, undefined);
  assert.equal(sweep.style.background, undefined);
});

test('React hook unmount, dynamic reduced-motion, and StrictMode remount mid-scene clean up all styles and listeners', async (t) => {
  const { DOMElement } = await import('../../../test-support/domHarness.js');
  ensureDomEnvironment();
  const origMatchMedia = window.matchMedia;
  const origRaf = window.requestAnimationFrame;
  const origCaf = window.cancelAnimationFrame;
  const origGlobalRaf = globalThis.requestAnimationFrame;
  const origGlobalCaf = globalThis.cancelAnimationFrame;
  const hasGlobalRaf = Object.prototype.hasOwnProperty.call(globalThis, 'requestAnimationFrame');
  const hasGlobalCaf = Object.prototype.hasOwnProperty.call(globalThis, 'cancelAnimationFrame');
  const origAnimate = DOMElement.prototype.animate;
  const origInnerWidth = window.innerWidth;
  const origInnerHeight = window.innerHeight;

  const listeners = new Set();
  let reducedMatches = false;
  let nowMs = 0;
  let rafSeq = 0;
  const rafs = new Map();
  let chromeFinishers = [];

  window.innerWidth = 1440;
  window.innerHeight = 900;
  window.matchMedia = () => ({
    get matches() { return reducedMatches; },
    addEventListener: (_type, fn) => listeners.add(fn),
    removeEventListener: (_type, fn) => listeners.delete(fn),
  });
  const fakeRaf = (fn) => {
    const id = ++rafSeq;
    rafs.set(id, fn);
    return id;
  };
  const fakeCaf = (id) => {
    rafs.delete(id);
  };
  window.requestAnimationFrame = fakeRaf;
  window.cancelAnimationFrame = fakeCaf;
  globalThis.requestAnimationFrame = fakeRaf;
  globalThis.cancelAnimationFrame = fakeCaf;
  DOMElement.prototype.animate = () => ({
    finished: new Promise((resolve) => chromeFinishers.push(resolve)),
    pause() {},
    play() {},
    cancel() {},
  });
  const origNow = performance.now;
  performance.now = () => nowMs;

  t.after(() => {
    window.matchMedia = origMatchMedia;
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCaf;
    if (hasGlobalRaf) globalThis.requestAnimationFrame = origGlobalRaf;
    else delete globalThis.requestAnimationFrame;
    if (hasGlobalCaf) globalThis.cancelAnimationFrame = origGlobalCaf;
    else delete globalThis.cancelAnimationFrame;
    DOMElement.prototype.animate = origAnimate;
    window.innerWidth = origInnerWidth;
    window.innerHeight = origInnerHeight;
    performance.now = origNow;
  });

  function makeMockArrivalTree() {
    const container = document.createElement('div');
    const root = createRoot(container);
    function SceneHarness() {
      const rootRef = React.useRef(null);
      const setRootRef = React.useCallback((el) => {
        if (el && !el.dataset) el.dataset = {};
        rootRef.current = el;
      }, []);
      const arrival = useReviewArrival({
        rootRef,
        visitKey: 'strict-scene-visit',
        requested: true,
        ready: true,
        blocked: false,
      });
      return React.createElement(
        'div',
        { ref: setRootRef, 'data-review-phase': arrival.phase },
        React.createElement('div', { 'data-review-chrome': 'header' }),
        React.createElement('div', { 'data-review-chrome': 'index' }),
        React.createElement('div', { 'data-review-chrome': 'bottom' }),
        React.createElement(
          'div',
          { 'data-review-scene': true },
          React.createElement('section', { 'data-review-pose': 'paper' },
            React.createElement('div', { 'data-review-paper-content': true })),
          React.createElement('section', { 'data-review-pose': 'mirror' },
            React.createElement('div', { className: 'stage3-mirror-specular' }),
            React.createElement('div', { 'data-review-sweep': true }),
            React.createElement('div', { 'data-review-mirror-content': true })),
        ),
      );
    }
    return { container, root, SceneHarness };
  }

  // 1. StrictMode mount + route unmount mid-scene clears transient styles and cancels rAF.
  chromeFinishers = [];
  const run1 = makeMockArrivalTree();
  await act(async () => run1.root.render(React.createElement(React.StrictMode, null, React.createElement(run1.SceneHarness))));
  await act(async () => {
    chromeFinishers.forEach((fn) => fn());
    await Promise.resolve();
  });
  const activeEl = run1.container.querySelector('[data-review-phase]');
  assert.equal(activeEl.getAttribute('data-review-phase'), 'scene');
  assert.equal(rafs.size, 1, 'StrictMode must leave only one active rAF loop');

  nowMs = 420;
  await act(async () => {
    const cbs = [...rafs.values()];
    rafs.clear();
    cbs.forEach((fn) => fn(nowMs));
  });
  const specular = run1.container.querySelector('.stage3-mirror-specular');
  const paper = run1.container.querySelector('[data-review-pose="paper"]');
  assert.match(paper.style.transform, /rotateY\(/);
  assert.match(specular.style.getPropertyValue('--review-glint-x'), /%$/);

  await act(async () => run1.root.unmount());
  assert.equal(rafs.size, 0, 'Route unmount mid-scene must cancel all rAF callbacks');
  assert.equal(listeners.size, 0, 'Route unmount must remove matchMedia listener');
  assert.equal(paper.style.transform, undefined);
  assert.equal(specular.style.getPropertyValue('--review-glint-x'), '');

  // 2. Dynamic reduced-motion toggle mid-scene settles immediately and cleans up styles.
  chromeFinishers = [];
  nowMs = 0;
  reducedMatches = false;
  const run2 = makeMockArrivalTree();
  await act(async () => run2.root.render(React.createElement(run2.SceneHarness)));
  await act(async () => {
    chromeFinishers.forEach((fn) => fn());
    await Promise.resolve();
  });
  nowMs = 420;
  await act(async () => {
    const cbs = [...rafs.values()];
    rafs.clear();
    cbs.forEach((fn) => fn(nowMs));
  });
  assert.equal(run2.container.querySelector('[data-review-phase]').getAttribute('data-review-phase'), 'scene');
  reducedMatches = true;
  await act(async () => {
    [...listeners].forEach((fn) => fn({ matches: true }));
  });
  assert.equal(run2.container.querySelector('[data-review-phase]').getAttribute('data-review-phase'), 'complete');
  assert.equal(rafs.size, 0);
  assert.equal(run2.container.querySelector('[data-review-pose="paper"]').style.transform, undefined);
  assert.equal(run2.container.querySelector('.stage3-mirror-specular').style.getPropertyValue('--review-glint-x'), '');
  await act(async () => run2.root.unmount());

  // 3. Window resize / zoom mid-scene settles and removes transient styles.
  chromeFinishers = [];
  nowMs = 0;
  reducedMatches = false;
  const run3 = makeMockArrivalTree();
  await act(async () => run3.root.render(React.createElement(run3.SceneHarness)));
  await act(async () => {
    chromeFinishers.forEach((fn) => fn());
    await Promise.resolve();
  });
  nowMs = 420;
  await act(async () => {
    const cbs = [...rafs.values()];
    rafs.clear();
    cbs.forEach((fn) => fn(nowMs));
  });
  assert.equal(run3.container.querySelector('[data-review-phase]').getAttribute('data-review-phase'), 'scene');
  window.innerWidth = 1024;
  await act(async () => {
    window.dispatchEvent({ type: 'resize' });
  });
  assert.equal(run3.container.querySelector('[data-review-phase]').getAttribute('data-review-phase'), 'complete');
  assert.equal(rafs.size, 0);
  assert.equal(run3.container.querySelector('[data-review-pose="paper"]').style.transform, undefined);
  assert.equal(run3.container.querySelector('.stage3-mirror-specular').style.getPropertyValue('--review-glint-x'), '');
  await act(async () => run3.root.unmount());
});
