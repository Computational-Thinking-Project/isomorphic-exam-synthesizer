import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fitSourcePaperRect,
  fitSourceTrayRect,
  mountSourcePaperPlacement,
  sourcePlacementKeyframes,
} from './sourcePaperLayout.js';
import { fitLibraryPaper } from './libraryPaperLayout.js';

test('fitSourcePaperRect anchors left=0, respects 36vh desired height and safeTop clearance', () => {
  for (const [width, height] of [[1366, 650], [1440, 915], [1920, 1080]]) {
    const rect = fitSourcePaperRect({ width, height, safeTop: 320 });
    assert.equal(rect.left, 0);
    assert.ok(rect.top >= 320 + 12 - 0.001);
    assert.ok(rect.top + rect.height <= height - 14 + 0.001);
    assert.ok(rect.height <= height * 0.36 + 0.001);
    assert.ok(rect.width <= width + 0.001);
  }
  assert.equal(fitSourcePaperRect({ width: 0, height: 900 }), null);
  assert.equal(fitSourcePaperRect({ width: NaN, height: 900 }), null);
});

test('sourcePlacementKeyframes locks horizontal x=0 at 912.5ms and finishes cleanly at 1250ms', () => {
  const previous = fitLibraryPaper({
    width: 1440,
    height: 915,
    columnLeft: 72,
    columnWidth: 512,
    listLeft: 632,
    safeTop: 240,
  });
  const target = fitSourcePaperRect({ width: 1440, height: 915, safeTop: 360 });
  const keyframes = sourcePlacementKeyframes(previous, target);

  assert.equal(keyframes[0].offset, 0);
  assert.equal(keyframes.at(-1).offset, 1);
  assert.equal(keyframes.at(-1).transform, 'none');

  const edgeLockFrame = keyframes.find((frame) => Math.abs(frame.offset - 912.5 / 1250) < 1e-6);
  assert.ok(edgeLockFrame, 'Expected keyframe exactly at 912.5ms');
  assert.match(edgeLockFrame.transform, /^translate\(0px,/);
});

test('mountSourcePaperPlacement animates on initial arrival, ignores unchanged observer, and never replays on resize', () => {
  let resize;
  let animated = 0;
  let cancelled = 0;
  let disconnected = false;
  const events = new Map();
  const controls = { offsetParent: null, offsetLeft: 64, offsetTop: 28, offsetHeight: 340, offsetWidth: 420 };
  const host = {
    clientWidth: 1440,
    clientHeight: 915,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector: (selector) => (selector === '[data-source-controls]' ? controls : null),
  };
  controls.offsetParent = host;
  const win = {
    innerHeight: 915,
    addEventListener: (key, fn) => events.set(key, fn),
    removeEventListener: (key) => events.delete(key),
  };
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const element = {
    style: {},
    animate() {
      animated += 1;
      return {
        cancel() { cancelled += 1; },
        pause() {},
        play() {},
      };
    },
  };
  class Observer {
    constructor(fn) { resize = fn; }
    observe() {}
    disconnect() { disconnected = true; }
  }

  const rects = [];
  const dispose = mountSourcePaperPlacement({
    host,
    element,
    requested: true,
    previousRect: { left: 40, top: 480, width: 820, height: 199 },
    startedAt: 0,
    now: () => 120,
    Observer,
    win,
    doc,
    onRect: (rect) => rects.push(rect),
  });

  assert.equal(animated, 1);
  assert.equal(rects.length, 1);
  resize();
  assert.equal(cancelled, 0);

  controls.offsetHeight = 620;
  resize();
  assert.equal(animated, 1);
  assert.equal(cancelled, 1);
  assert.equal(rects.length, 2);

  host.clientWidth = 0;
  resize();
  assert.equal(element.style.visibility, 'hidden');

  host.clientWidth = 1440;
  controls.offsetHeight = 340;
  resize();
  assert.equal(element.style.visibility, 'visible');
  assert.equal(animated, 1);

  dispose();
  assert.equal(disconnected, true);
  assert.equal(events.size, 0);
});

test('fitSourceTrayRect aligns flush with left controls column and hides when vertical room < 88px', () => {
  const controlsRect = { left: 64, top: 28, width: 420, height: 520 };
  const rect = fitSourceTrayRect({ hostWidth: 1440, hostHeight: 915, controlsRect });
  assert.equal(rect.left, 64);
  assert.equal(rect.width, 420);
  assert.ok(rect.top >= controlsRect.top + controlsRect.height + 16 - 0.001);
  assert.ok(rect.height >= 112 && rect.height <= 205);

  // Tight short viewport hides tray cleanly to prevent overlap.
  const tight = fitSourceTrayRect({ hostWidth: 1366, hostHeight: 650, controlsRect: { left: 48, top: 24, width: 390, height: 540 } });
  assert.equal(tight, null);
});
