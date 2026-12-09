import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewReveal, sweepPaint } from './reviewArrivalReveal.js';

export const surface = () => ({
  offsetWidth: 596,
  offsetHeight: 534,
  style: {
    setProperty(name, value) { this[name] = value; },
    removeProperty(name) { delete this[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]; },
  },
});

test('mask accumulates behind the exact sweep frontier and restores all transient styles', () => {
  const paper = surface(), mirror = surface(), sweep = surface();
  const root = {
    dataset: {},
    querySelectorAll: () => [paper],
    querySelector: (selector) => (selector.includes('mirror-content') ? mirror : sweep),
  };
  const reveal = createReviewReveal(root);
  reveal.update(2380);
  assert.equal(paper.style.opacity, '0.5');
  assert.equal(mirror.style.opacity, '0');
  reveal.update(3400);
  const paint = sweepPaint(0.5, 596, 534);
  assert.equal(mirror.style.maskImage, paint.mask);
  assert.equal(sweep.style.background, paint.light);
  assert.match(paint.mask, /#000 49%, transparent 51%/);
  reveal.update(4100);
  assert.equal(mirror.style.maskImage, 'none');
  assert.equal(sweep.style.opacity, '0');
  reveal.dispose();
  reveal.update(0);
  assert.equal(paper.style.opacity, undefined);
});

function instrumentedSurface(width = 596, height = 534, log = [], label = 'el') {
  const writes = [];
  const styleBacking = {};
  const style = new Proxy({
    setProperty(name, value) {
      writes.push(name);
      log.push(`write:${label}:${name}`);
      styleBacking[name] = value;
    },
    removeProperty(name) {
      writes.push(`remove:${name}`);
      log.push(`remove:${label}:${name}`);
      delete styleBacking[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())];
    },
  }, {
    set(target, prop, value) {
      writes.push(String(prop));
      log.push(`write:${label}:${String(prop)}`);
      styleBacking[prop] = value;
      return true;
    },
    get(target, prop) {
      if (prop in target) return target[prop];
      return styleBacking[prop];
    },
  });
  return {
    writes,
    get offsetWidth() {
      log.push(`read:${label}:offsetWidth`);
      return width;
    },
    get offsetHeight() {
      log.push(`read:${label}:offsetHeight`);
      return height;
    },
    style,
  };
}

test('reveal.readGeometry preserves 596x534 fallback, performs reads before writes when uncached, and skips unchanged style writes', () => {
  const log = [];
  const zeroMirror = instrumentedSurface(0, 0, log, 'mirror');
  const paper = instrumentedSurface(596, 534, log, 'paper');
  const sweep = instrumentedSurface(596, 534, log, 'sweep');
  const rootZero = {
    dataset: {},
    querySelectorAll: () => [paper],
    querySelector: (selector) => (selector.includes('mirror-content') ? zeroMirror : sweep),
  };
  const fallbackReveal = createReviewReveal(rootZero);
  assert.deepEqual(fallbackReveal.readGeometry(), { width: 596, height: 534 });

  // Direct update without pre-read geometry still reads mirror dimensions before any style write.
  log.length = 0;
  fallbackReveal.update(3400);
  const firstWriteIdx = log.findIndex((entry) => entry.startsWith('write:'));
  const lastReadIdx = log.reduce((acc, entry, idx) => (entry.startsWith('read:') ? idx : acc), -1);
  assert.ok(firstWriteIdx > lastReadIdx && lastReadIdx >= 0, `expected reads before writes, got ${JSON.stringify(log)}`);

  // Pre-collected valid geometry prevents duplicate offsetWidth/offsetHeight reads inside update().
  log.length = 0;
  const mirror = instrumentedSurface(640, 480, log, 'mirror');
  const root = {
    dataset: {},
    querySelectorAll: () => [paper],
    querySelector: (selector) => (selector.includes('mirror-content') ? mirror : sweep),
  };
  const reveal = createReviewReveal(root);
  const geom = reveal.readGeometry();
  assert.deepEqual(geom, { width: 640, height: 480 });

  log.length = 0;
  reveal.update(200, geom);
  assert.equal(log.some((entry) => entry.startsWith('read:')), false);
  const initialWrites = log.length;
  assert.ok(initialWrites > 0);

  // Another tick inside 0..2200 leaves all opacities/masks/sweep paints identical: zero style writes.
  paper.writes.length = 0;
  mirror.writes.length = 0;
  sweep.writes.length = 0;
  reveal.update(500, geom);
  assert.deepEqual(paper.writes, []);
  assert.deepEqual(mirror.writes, []);
  assert.deepEqual(sweep.writes, []);
  assert.equal(root.dataset.reviewSceneTime, '500');

  // Identical rounded timestamp skips even dataset update.
  let datasetWrites = 0;
  const watchedRoot = {
    dataset: new Proxy(root.dataset, {
      set(target, prop, value) {
        datasetWrites += 1;
        target[prop] = value;
        return true;
      },
    }),
    querySelectorAll: root.querySelectorAll,
    querySelector: root.querySelector,
  };
  const watchedReveal = createReviewReveal(watchedRoot);
  watchedReveal.update(4100, geom);
  const writesAt4100 = datasetWrites;
  paper.writes.length = 0;
  mirror.writes.length = 0;
  sweep.writes.length = 0;
  watchedReveal.update(4100.2, geom);
  assert.equal(datasetWrites, writesAt4100);
  assert.deepEqual(paper.writes, []);
  assert.deepEqual(mirror.writes, []);
  assert.deepEqual(sweep.writes, []);

  // Steady plateau at 4400 writes neither mask nor opacity again, and dispose cleans up cleanly.
  watchedReveal.update(4400, geom);
  assert.deepEqual(paper.writes, []);
  assert.deepEqual(mirror.writes, []);
  assert.deepEqual(sweep.writes, []);
  watchedReveal.dispose();
  assert.equal(paper.style.opacity, undefined);
  assert.equal(mirror.style.maskImage, undefined);
  assert.equal(sweep.style.background, undefined);
});

test('reveal recomputes sweepPaint when mirror geometry changes mid-sweep even at identical progress', () => {
  let w = 600, h = 500;
  const log = [];
  const paper = instrumentedSurface(596, 534, log, 'paper');
  const sweep = instrumentedSurface(600, 500, log, 'sweep');
  const styleBacking = {};
  const mirror = {
    get offsetWidth() {
      log.push('read:mirror:offsetWidth');
      return w;
    },
    get offsetHeight() {
      log.push('read:mirror:offsetHeight');
      return h;
    },
    style: new Proxy({
      setProperty(name, value) { styleBacking[name] = value; },
      removeProperty(name) { delete styleBacking[name]; },
    }, {
      set(t, p, v) { log.push(`write:mirror:${String(p)}`); styleBacking[p] = v; return true; },
      get(t, p) { return p in t ? t[p] : styleBacking[p]; },
    }),
  };
  const root = {
    dataset: {},
    querySelectorAll: () => [paper],
    querySelector: (selector) => (selector.includes('mirror-content') ? mirror : sweep),
  };
  const reveal = createReviewReveal(root);
  reveal.update(3400, reveal.readGeometry());
  assert.equal(mirror.style.maskImage, sweepPaint(0.5, 600, 500).mask);

  // Dimension change (e.g., zoom/container resize) recomputes angle/mask/light cleanly.
  w = 480;
  h = 640;
  log.length = 0;
  reveal.update(3400, reveal.readGeometry());
  assert.equal(mirror.style.maskImage, sweepPaint(0.5, 480, 640).mask);
  assert.equal(sweep.style.background, sweepPaint(0.5, 480, 640).light);
  const firstWrite = log.findIndex((entry) => entry.startsWith('write:'));
  const lastRead = log.reduce((acc, entry, idx) => (entry.startsWith('read:') ? idx : acc), -1);
  assert.ok(lastRead >= 0 && firstWrite > lastRead);
  reveal.dispose();
});
