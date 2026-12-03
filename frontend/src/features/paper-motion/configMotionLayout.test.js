import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CONFIG_DURATION_MS,
  configCamera,
  configEndRect,
  configFrameAt,
  createConfigPainter,
  sourceConfigRect,
} from './configMotionLayout.js';
import { fitSourcePaperRect } from './sourcePaperLayout.js';

test('configFrameAt clamps elapsed time across 225 timeline slots', () => {
  assert.equal(CONFIG_DURATION_MS, 7500);
  assert.equal(configFrameAt(-50), 0);
  assert.equal(configFrameAt(0), 0);
  assert.equal(configFrameAt(5000), 150);
  assert.equal(configFrameAt(7467), 224);
  assert.equal(configFrameAt(7499), 224);
  assert.equal(configFrameAt(7500), 224);
  assert.equal(configFrameAt(15000), 224);
});

test('sourceConfigRect registers both {x,y} and fitSourcePaperRect {left,top} to 1440x810 frame and rejects invalid rects', () => {
  const full = sourceConfigRect({ x: 0, y: 565, width: 1440 });
  assert.deepEqual(full, { x: 0, y: 137, width: 1440, height: 810 });

  const half = sourceConfigRect({ x: 40, y: 314, width: 720 });
  assert.deepEqual(half, { x: 40, y: 100, width: 720, height: 405 });

  // Regression for SourcePaperLayer onRect({ left, top, width, height }):
  const sourceRect = fitSourcePaperRect({ width: 1440, height: 915, safeTop: 120 });
  const mappedFromLeftTop = sourceConfigRect(sourceRect);
  assert.ok(mappedFromLeftTop, 'Must map {left, top, width, height} without returning null or NaN');
  assert.equal(Number.isFinite(mappedFromLeftTop.x), true);
  assert.equal(Number.isFinite(mappedFromLeftTop.y), true);
  assert.equal(mappedFromLeftTop.x, sourceRect.left);

  assert.equal(sourceConfigRect(null), null);
  assert.equal(sourceConfigRect({ left: 0, top: 100, width: 0 }), null);
  assert.equal(sourceConfigRect({ x: Number.NaN, y: 100, width: 1440 }), null);
});

test('configEndRect covers 1440x915, 1366x650 and 1920x1080 desktops while protecting 64px header', () => {
  for (const [width, height] of [
    [1440, 915],
    [1366, 650],
    [1920, 1080],
  ]) {
    const rect = configEndRect(width, height);
    assert.ok(rect.width >= width - 0.01);
    assert.ok(rect.height >= height - 0.01);
    assert.ok(rect.x <= 0.01);
    const scale = rect.width / 1440;
    assert.ok(rect.y >= 64 - 105 * scale - 0.01);
  }
});

test('configCamera smoothly interpolates start placement into configEndRect and guards malformed start rects', () => {
  const start = { x: 0, y: 137, width: 1440, height: 810, viewportWidth: 1440, viewportHeight: 915 };
  const t0 = configCamera(1440, 915, 0, start);
  const tMid = configCamera(1440, 915, 625, start);
  const tEnd = configCamera(1440, 915, 1250, start);
  const end = configEndRect(1440, 915);

  assert.equal(t0.y, 137);
  assert.deepEqual(tEnd, end);
  assert.equal(tMid.y, (137 + end.y) / 2);

  // Malformed start rect (e.g. undefined/NaN x or y) must fall back to configEndRect instead of propagating NaN
  const corrupted = { x: undefined, y: Number.NaN, width: 1440, height: 810, viewportWidth: 1440, viewportHeight: 915 };
  assert.deepEqual(configCamera(1440, 915, 0, corrupted), end);
  assert.deepEqual(configCamera(1440, 915, 7500, corrupted), end);
});

test('createConfigPainter draws gutters without reading back GPU pixels and rejects NaN geometry before resizing canvas', () => {
  const ops = [];
  const ctx = {
    fillStyle: '',
    fillRect: (...args) => ops.push(['fillRect', ...args]),
    drawImage: (...args) => ops.push(['drawImage', ...args]),
    getImageData: () => {
      throw new Error('Unexpected GPU readback');
    },
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: (type, opts) => {
      assert.equal(type, '2d');
      assert.deepEqual(opts, { alpha: false });
      return ctx;
    },
  };
  const painter = createConfigPainter(canvas);

  assert.throws(
    () => painter({ width: 1440, height: 810 }, { x: undefined, y: Number.NaN, width: 1440, height: 810 }, 1440, 915),
    /Invalid config paint geometry/,
  );
  assert.equal(canvas.width, 0, 'Must not clear/resize canvas to opaque black when rect is invalid');
  assert.equal(ops.length, 0);

  painter({ width: 1440, height: 810 }, { x: 0, y: 137, width: 1440, height: 810 }, 1440, 915);
  assert.equal(canvas.width, 1440);
  assert.equal(canvas.height, 915);
  assert.equal(ops[0][0], 'fillRect');
  assert.equal(ops.filter((op) => op[0] === 'drawImage').length, 2);
});
