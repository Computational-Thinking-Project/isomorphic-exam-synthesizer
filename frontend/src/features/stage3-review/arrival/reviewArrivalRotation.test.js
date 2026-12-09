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

test('rotation scopes --review-glint-x to .stage3-mirror-specular, skips unchanged writes, and clears transient styles once after handoff', () => {
  const makeTracked = () => {
    const writes = [];
    const removals = [];
    const backing = {};
    const style = new Proxy({
      setProperty(name, value) {
        writes.push(name);
        backing[name] = value;
      },
      removeProperty(name) {
        removals.push(name);
        delete backing[name];
      },
    }, {
      set(target, prop, value) {
        writes.push(String(prop));
        backing[prop] = value;
        return true;
      },
      get(target, prop) {
        if (prop in target) return target[prop];
        return backing[prop];
      },
    });
    return { style, writes, removals };
  };

  const paper = makeTracked(), mirror = makeTracked(), specular = makeTracked();
  const selectors = {
    '[data-review-pose="paper"]': paper,
    '[data-review-pose="mirror"]': mirror,
    '.stage3-mirror-specular': specular,
  };
  const rotation = createReviewRotation({
    root: { querySelector: (selector) => selectors[selector] ?? null },
    viewportWidth: 1440,
  });

  rotation.update(420);
  assert.equal(mirror.style['--review-glint-x'], undefined);
  assert.match(String(specular.style['--review-glint-x']), /%$/);

  // Repeated tick with identical time produces zero writes on any node.
  paper.writes.length = 0;
  mirror.writes.length = 0;
  specular.writes.length = 0;
  rotation.update(420);
  assert.deepEqual(paper.writes, []);
  assert.deepEqual(mirror.writes, []);
  assert.deepEqual(specular.writes, []);

  // Crossing handoff clears transient styles (including --review-glint-x on specular) exactly once.
  rotation.update(2200);
  assert.equal(specular.style['--review-glint-x'], undefined);
  assert.ok(paper.removals.length > 0 && mirror.removals.length > 0 && specular.removals.length === 1);

  paper.removals.length = 0;
  mirror.removals.length = 0;
  specular.removals.length = 0;
  rotation.update(2380);
  rotation.update(3400);
  rotation.update(4400);
  assert.deepEqual(paper.removals, []);
  assert.deepEqual(mirror.removals, []);
  assert.deepEqual(specular.removals, []);

  // Reversing back below handoff re-applies styles cleanly and dispose() clears them again.
  rotation.update(1250);
  assert.match(paper.style.transform, /rotateY\(/);
  assert.match(String(specular.style['--review-glint-x']), /%$/);
  rotation.dispose();
  assert.equal(paper.style.transform, undefined);
  assert.equal(specular.style['--review-glint-x'], undefined);
  assert.ok(paper.removals.length > 0 && specular.removals.length > 0);
});
