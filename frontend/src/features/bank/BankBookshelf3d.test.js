import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import {
  BANK_SHELF_PAGE_SIZE,
  resolveInitialActiveIndex,
} from './bankShelfModel.js';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  buildBookshelf3dScene,
  createInitialShelf3dState,
  hitTestBookshelfScene,
  stepShelf3dState,
} from './bankShelf3dGeometry.js';
import { renderBookshelf3d } from './bankShelf3dRenderer.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const { default: BankBookshelf3dCanvas } = await import('./BankBookshelf3dCanvas.jsx');

function makeMockItems(count) {
  return Array.from({ length: count }, (_, index) => ({
    bank_item_id: `10000000-0000-4000-8000-0000000000${String(index + 1).padStart(2, '0')}`,
    display_name: `Bộ đề Đại số kiểm tra lần ${index + 1}`,
    version_count: (index % 5) + 1,
    created_at: '2026-12-01T00:00:00Z',
    metadata: {
      grade: 10 + (index % 3),
      exam_type: 'Giữa kỳ',
    },
    tags: [],
  }));
}

test('BANK_SHELF_PAGE_SIZE is 9 and resolveInitialActiveIndex picks optical center', () => {
  assert.equal(BANK_SHELF_PAGE_SIZE, 9);
  assert.equal(resolveInitialActiveIndex([]), 0);
  assert.equal(resolveInitialActiveIndex(makeMockItems(1)), 0);
  assert.equal(resolveInitialActiveIndex(makeMockItems(2)), 0);
  assert.equal(resolveInitialActiveIndex(makeMockItems(4)), 1);
  assert.equal(resolveInitialActiveIndex(makeMockItems(7)), 3);
  assert.equal(resolveInitialActiveIndex(makeMockItems(9)), 4);
});

test('all projected vertices for 1..9 books stay within 1360x380 logical bounds at every activeIndex', () => {
  for (const count of [1, 2, 4, 7, 9]) {
    const items = makeMockItems(count);
    for (let activeIndex = 0; activeIndex < count; activeIndex += 1) {
      const state = createInitialShelf3dState(activeIndex, count);
      const scene = buildBookshelf3dScene(items, state);
      assert.equal(scene.books.length, count);
      for (const book of scene.books) {
        assert.ok(book.faces.length >= 1);
        for (const face of book.faces) {
          for (const pt of face.pts2) {
            assert.ok(
              pt.x >= 0 && pt.x <= LOGICAL_WIDTH,
              `x=${pt.x} out of bounds for count=${count}, activeIndex=${activeIndex}, book=${book.index}`,
            );
            assert.ok(
              pt.y >= 0 && pt.y <= LOGICAL_HEIGHT,
              `y=${pt.y} out of bounds for count=${count}, activeIndex=${activeIndex}, book=${book.index}`,
            );
          }
        }
      }
    }
  }
});

test('flanking wings stay symmetrical around center hero when count is odd', () => {
  const items = makeMockItems(9);
  const state = createInitialShelf3dState(4, 9);
  const scene = buildBookshelf3dScene(items, state);
  const hero = scene.books.find((book) => book.index === 4);
  const innerLeft = scene.books.find((book) => book.index === 3);
  const innerRight = scene.books.find((book) => book.index === 5);

  assert.equal(hero.isHero, true);
  assert.equal(hero.yawRad, 0);
  assert.equal(hero.faces.at(-1).kind, 'frontCover');
  assert.ok(innerLeft.floorShadow.cx < hero.floorShadow.cx);
  assert.ok(innerRight.floorShadow.cx > hero.floorShadow.cx);
});

test('hitTestBookshelfScene distinguishes center Hero cover from wing books', () => {
  const items = makeMockItems(9);
  const state = createInitialShelf3dState(4, 9);
  const scene = buildBookshelf3dScene(items, state);

  const hero = scene.books.find((book) => book.index === 4);
  const heroCover = hero.faces.find((face) => face.kind === 'frontCover');
  const heroMidX = (heroCover.pts2[0].x + heroCover.pts2[2].x) / 2;
  const heroMidY = (heroCover.pts2[0].y + heroCover.pts2[2].y) / 2;
  const heroHit = hitTestBookshelfScene(scene, heroMidX, heroMidY);
  assert.deepEqual(heroHit, {
    index: 4,
    bankItemId: items[4].bank_item_id,
    isHero: true,
  });

  const leftWing = scene.books.find((book) => book.index === 2);
  const leftSpine = leftWing.faces.find((face) => face.kind === 'spine');
  const leftMidX = (leftSpine.pts2[0].x + leftSpine.pts2[2].x) / 2;
  const leftMidY = (leftSpine.pts2[0].y + leftSpine.pts2[2].y) / 2;
  const leftHit = hitTestBookshelfScene(scene, leftMidX, leftMidY);
  assert.deepEqual(leftHit, {
    index: 2,
    bankItemId: items[2].bank_item_id,
    isHero: false,
  });

  assert.equal(hitTestBookshelfScene(scene, 5, 5), null);
});

test('stepShelf3dState settles smoothly within 1.2 seconds', () => {
  let state = createInitialShelf3dState(4, 9);
  let frames = 0;
  for (let t = 0; t < 1.2; t += 1 / 60) {
    state = stepShelf3dState(state, 7, 1, { x: 0.2, y: -0.1 }, 1 / 60, 9);
    frames += 1;
    if (state.settled) break;
  }
  assert.equal(state.settled, true);
  assert.ok(frames <= 72);
  assert.equal(state.focusFloat, 7);
});

test('renderBookshelf3d draws studio halo, floor shadows, spines, pages, and Hero cover cleanly', () => {
  const counts = { clears: 0, fills: 0, ellipses: 0, texts: [], rects: 0 };
  const mockCtx = {
    setTransform() {},
    transform() {},
    clearRect() { counts.clears += 1; },
    fillRect() { counts.rects += 1; },
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    ellipse() { counts.ellipses += 1; },
    fill() { counts.fills += 1; },
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    measureText(str) { return { width: String(str).length * 7 }; },
    fillText(str) { counts.texts.push(str); },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };

  const items = makeMockItems(5);
  const scene = buildBookshelf3dScene(items, createInitialShelf3dState(2, 5));
  renderBookshelf3d(mockCtx, scene, 1200, 340, 2);

  assert.equal(counts.clears, 1);
  assert.equal(counts.ellipses, 10); // 2 floor shadow layers per book
  assert.ok(counts.fills > 15);
  assert.ok(counts.texts.some((t) => t.includes('NGÂN HÀNG ĐỀ ĐÃ DUYỆT')));
  assert.ok(counts.texts.some((t) => t.includes('mã đề')));

  // Minimal canvas context without optional methods must not throw
  const minimalCtx = {
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
  };
  renderBookshelf3d(minimalCtx, scene, 1200, 340, 1);
});

test('BankBookshelf3dCanvas paints once with 0 rAF in reduced motion and routes clicks between wing select and Hero open', async () => {
  const origGetContext = HTMLElement.prototype.getContext;
  const origRAF = globalThis.requestAnimationFrame;
  const origCAF = globalThis.cancelAnimationFrame;
  const origMatchMedia = window.matchMedia;

  let clearCount = 0;
  let rafCount = 0;

  HTMLElement.prototype.getContext = function getContext() {
    return {
      setTransform() {},
      transform() {},
      clearRect() { clearCount += 1; },
      fillRect() {},
      strokeRect() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arcTo() {},
      arc() {},
      ellipse() {},
      fill() {},
      stroke() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      measureText(str) { return { width: String(str).length * 7 }; },
      fillText() {},
      createRadialGradient() { return { addColorStop() {} }; },
    };
  };
  globalThis.requestAnimationFrame = () => {
    rafCount += 1;
    return rafCount;
  };
  globalThis.cancelAnimationFrame = () => {};
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });

  const items = makeMockItems(5);
  const selected = [];
  const opened = [];
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => {
      root.render(
        React.createElement(
          StrictMode,
          null,
          React.createElement(BankBookshelf3dCanvas, {
            items,
            activeId: items[2].bank_item_id,
            onSelectId: (id) => selected.push(id),
            onOpenItem: (id) => opened.push(id),
          }),
        ),
      );
    });

    const stage = container.querySelector('[data-testid="bank-shelf-3d-stage"]');
    const canvas = container.querySelector('[data-testid="bank-shelf-3d-canvas"]');
    assert.equal(stage.getAttribute('data-shelf-motion'), 'reduced');
    assert.equal(stage.getAttribute('data-active-bank-id'), items[2].bank_item_id);
    assert.equal(stage.getAttribute('data-book-count'), '5');
    assert.equal(rafCount, 0);
    // StrictMode mounts/cleans/remounts twice cleanly without prop double-paint
    assert.ok(clearCount <= 2);

    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT });
    const scene = buildBookshelf3dScene(items, createInitialShelf3dState(2, 5));
    const wing = scene.books.find((book) => book.index === 1);
    const wingSpine = wing.faces.find((face) => face.kind === 'spine');
    const wingX = (wingSpine.pts2[0].x + wingSpine.pts2[2].x) / 2;
    const wingY = (wingSpine.pts2[0].y + wingSpine.pts2[2].y) / 2;

    await act(async () => {
      canvas.dispatchEvent({ type: 'click', bubbles: true, clientX: wingX, clientY: wingY });
    });
    assert.deepEqual(selected, [items[1].bank_item_id]);
    assert.deepEqual(opened, []);

    const hero = scene.books.find((book) => book.index === 2);
    const heroFace = hero.faces.find((face) => face.kind === 'frontCover');
    const heroX = (heroFace.pts2[0].x + heroFace.pts2[2].x) / 2;
    const heroY = (heroFace.pts2[0].y + heroFace.pts2[2].y) / 2;

    await act(async () => {
      canvas.dispatchEvent({ type: 'click', bubbles: true, clientX: heroX, clientY: heroY });
    });
    assert.deepEqual(opened, [items[2].bank_item_id]);
  } finally {
    await act(async () => root.unmount());
    HTMLElement.prototype.getContext = origGetContext;
    globalThis.requestAnimationFrame = origRAF;
    globalThis.cancelAnimationFrame = origCAF;
    window.matchMedia = origMatchMedia;
  }
});

test('BankBookshelf3dCanvas runs rAF animation on selection change and cancels cleanly on hidden/unmount', async () => {
  const origGetContext = HTMLElement.prototype.getContext;
  const origRAF = globalThis.requestAnimationFrame;
  const origCAF = globalThis.cancelAnimationFrame;
  const origMatchMedia = window.matchMedia;

  const callbacks = new Map();
  let nextId = 1;
  let canceledCount = 0;

  HTMLElement.prototype.getContext = () => ({
    setTransform() {},
    transform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    measureText(str) { return { width: String(str).length * 7 }; },
    fillText() {},
    createRadialGradient() { return { addColorStop() {} }; },
  });
  globalThis.requestAnimationFrame = (cb) => {
    const id = nextId;
    nextId += 1;
    callbacks.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    if (callbacks.delete(id)) canceledCount += 1;
  };
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

  const items = makeMockItems(5);
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => {
      root.render(
        React.createElement(BankBookshelf3dCanvas, {
          items,
          activeId: items[2].bank_item_id,
          onSelectId: () => {},
          onOpenItem: () => {},
        }),
      );
    });
    assert.equal(callbacks.size, 0);

    // Changing activeId wakes rAF loop
    await act(async () => {
      root.render(
        React.createElement(BankBookshelf3dCanvas, {
          items,
          activeId: items[4].bank_item_id,
          onSelectId: () => {},
          onOpenItem: () => {},
        }),
      );
    });
    assert.equal(callbacks.size, 1);
  } finally {
    await act(async () => root.unmount());
    assert.ok(canceledCount >= 1);
    HTMLElement.prototype.getContext = origGetContext;
    globalThis.requestAnimationFrame = origRAF;
    globalThis.cancelAnimationFrame = origCAF;
    window.matchMedia = origMatchMedia;
  }
});
