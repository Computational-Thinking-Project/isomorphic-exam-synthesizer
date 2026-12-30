import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitLibraryPaper, fitLibraryLanding, mountLibraryPlacement } from './libraryPaperLayout.js';
import { PAPER_FOLD_MOTION, foldMoveKeyframes } from './paperTiming.js';

test('Library poster fits below controls and before the list; landing registers its left edge and paper foot', () => {
  for (const [width, height] of [[1366, 650], [1440, 915], [1920, 1080], [1366, 450]]) {
    const left = Math.max(0, (width - 1440) / 2) + 72;
    const paper = fitLibraryPaper({ width, height, columnLeft: left, columnWidth: 512, listLeft: left + 560, safeTop: 240 });
    const scale = paper.width / 1440;
    assert.ok(paper.left + 652 * scale <= left + 560 - 16 + .001);
    assert.ok(paper.top + 60 * scale >= 240 + 24 - .001);
    assert.ok(paper.top + paper.height <= height - 14);
    const landing = fitLibraryLanding(paper), oldScale = landing.width / 960;
    assert.ok(Math.abs(landing.left - (paper.left + 110 * scale)) < .001);
    assert.ok(Math.abs(landing.top + 507 * oldScale - (paper.top + 294 * scale)) < .001);
  }
  assert.equal(fitLibraryPaper({ width: 100, height: 100, columnLeft: 0, columnWidth: 50, listLeft: 60, safeTop: 99 }), null);
  assert.equal(fitLibraryPaper({ width: 1366, height: 420, columnLeft: 72, columnWidth: 512, listLeft: 632, safeTop: 310 }), null);
  assert.equal(fitLibraryPaper({ width: NaN }), null);
  assert.deepEqual(PAPER_FOLD_MOTION.map((p) => [p.at, p.progress]), [[0,0],[150,.05],[650,.7],[950,.97],[1100,1]]);
});

test('Layout uses the visible host after a banner, ignores unchanged observer delivery, and never replays on resize', () => {
  let resize, animated = 0, cancelled = 0, disconnected = false;
  const events = new Map();
  const host = { clientWidth: 1440, clientHeight: 915, getBoundingClientRect: () => ({ top: 60 }), querySelector: (s) => nodes[s] };
  const column = { offsetParent: host, offsetLeft: 72, offsetTop: 124, offsetWidth: 512, offsetHeight: 700 };
  const controls = { ...column, offsetHeight: 130 };
  const list = { ...column, offsetLeft: 632, offsetWidth: 736 };
  const nodes = { '[data-library-column]': column, '[data-library-controls]': controls, '[data-library-list]': list };
  const win = { innerHeight: 915, addEventListener: (key, fn) => events.set(key, fn), removeEventListener: (key) => events.delete(key) };
  const element = { style: {}, animate() { animated++; return { cancel() { cancelled++; } }; } };
  class Observer { constructor(fn) { resize = fn; } observe() {} disconnect() { disconnected = true; } }
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const dispose = mountLibraryPlacement({ host, element, landing: true, Observer, win, doc,
    transition: { startedAt: 0, paper: { left: -100, top: 300, width: 960, height: 540 } }, now: () => 100, keyframes: foldMoveKeyframes });
  assert.equal(animated, 1); resize(); assert.equal(cancelled, 0);
  controls.offsetHeight = 430; resize(); assert.equal(animated, 1); assert.equal(cancelled, 1);
  controls.offsetHeight = 1000; resize(); assert.equal(element.style.visibility, 'hidden');
  controls.offsetHeight = 100; resize(); assert.equal(element.style.visibility, 'visible'); assert.equal(animated, 1);
  dispose(); assert.equal(disconnected, true); assert.equal(events.size, 0);
});
