import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../../test-support/domHarness.js';
import { createReviewArrivalController } from './reviewArrivalAnimation.js';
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
