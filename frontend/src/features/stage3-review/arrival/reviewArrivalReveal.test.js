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
