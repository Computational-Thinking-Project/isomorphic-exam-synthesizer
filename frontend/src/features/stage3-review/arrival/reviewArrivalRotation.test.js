import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewRotation, reviewRotationAt } from './reviewArrivalRotation.js';

test('CSS 3D arrival rotates both cards smoothly from outer edges into flat resting cards', () => {
  const make = () => ({
    style: {
      setProperty(name, value) { this[name] = value; },
      removeProperty(name) { delete this[name]; },
    },
  });
  const paper = make(), mirror = make();
  const rotation = createReviewRotation({
    root: { querySelector: (selector) => (selector.includes('paper') ? paper : mirror) },
    viewportWidth: 1536,
  });

  assert.ok(reviewRotationAt(0).paper > 90);
  assert.ok(reviewRotationAt(0).mirror < -90);
  assert.deepEqual(reviewRotationAt(2200), { time: 2200, x: 0, paper: 0, mirror: 0, opacity: 1 });

  rotation.update(200);
  assert.match(paper.style.transform, /rotateY\(102deg\)/);
  assert.match(mirror.style.transform, /rotateY\(-90deg\)/);
  assert.equal(Number(paper.style['--review-back-opacity']), 1);
  assert.ok(Number(mirror.style['--review-mirror-back-opacity']) > 0);

  rotation.update(2200);
  assert.equal(paper.style.transform, undefined);
  assert.equal(mirror.style.transform, undefined);
  assert.equal(paper.style['--review-back-opacity'], undefined);
  assert.equal(mirror.style['--review-mirror-back-opacity'], undefined);
  assert.equal(mirror.style['--review-glint-x'], undefined);

  rotation.update(500);
  assert.match(paper.style.transform, /rotateY\(/);
  rotation.dispose();
  rotation.update(0);
  assert.equal(paper.style.transform, undefined);
  assert.equal(mirror.style.opacity, undefined);
});
