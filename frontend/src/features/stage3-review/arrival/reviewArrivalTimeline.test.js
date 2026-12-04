import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewSceneClock, reviewSceneProgress } from './reviewArrivalTimeline.js';

test('left and mirror use independent visible-time reveal milestones', () => {
  assert.equal(reviewSceneProgress(4999).paper, 0);
  assert.equal(reviewSceneProgress(5000).handoff, true);
  assert.equal(reviewSceneProgress(5359).paperReadable, false);
  assert.equal(reviewSceneProgress(5360).paperReadable, true);
  assert.equal(reviewSceneProgress(7100).mirror, 0);
  assert.equal(reviewSceneProgress(8000).mirror, .5);
  assert.equal(reviewSceneProgress(8900).mirrorReadable, true);
  assert.equal(reviewSceneProgress(9999).complete, false);
  assert.equal(reviewSceneProgress(10000).complete, true);
});

test('clock pauses hidden, resumes remaining time and cancels all callbacks exactly once', () => {
  let now = 0, nextId = 0, ended = 0;
  const frames = new Map(), listeners = new Set(), ticks = [];
  const doc = { hidden: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  const clock = createReviewSceneClock({ document: doc, now: () => now,
    requestFrame: fn => { frames.set(++nextId, fn); return nextId; }, cancelFrame: id => frames.delete(id),
    onTick: value => ticks.push(value), onEnd: () => ended++ });
  const step = ms => { now += ms; const jobs = [...frames.values()]; frames.clear(); jobs.forEach(fn => fn()); };
  clock.start(); clock.start(); step(5000);
  doc.hidden = true; [...listeners].forEach(fn => fn()); step(100000);
  assert.equal(ticks.at(-1), 5000);
  doc.hidden = false; [...listeners].forEach(fn => fn()); step(4000);
  assert.equal(ticks.at(-1), 9000);
  step(1000); step(1000); clock.dispose();
  assert.equal(ended, 1);
  assert.equal(frames.size + listeners.size, 0);
});
