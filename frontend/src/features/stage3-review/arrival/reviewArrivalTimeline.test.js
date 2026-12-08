import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewSceneClock, reviewSceneProgress } from './reviewArrivalTimeline.js';

test('left and mirror use independent visible-time reveal milestones', () => {
  assert.equal(reviewSceneProgress(2199).paper, 0);
  assert.equal(reviewSceneProgress(2200).handoff, true);
  assert.equal(reviewSceneProgress(2559).paperReadable, false);
  assert.equal(reviewSceneProgress(2560).paperReadable, true);
  assert.equal(reviewSceneProgress(2700).mirror, 0);
  assert.equal(reviewSceneProgress(3400).mirror, 0.5);
  assert.equal(reviewSceneProgress(4100).mirrorReadable, true);
  assert.equal(reviewSceneProgress(4399).complete, false);
  assert.equal(reviewSceneProgress(4400).complete, true);
});

test('clock pauses hidden, resumes remaining time and cancels all callbacks exactly once', () => {
  let now = 0, nextId = 0, ended = 0;
  const frames = new Map(), listeners = new Set(), ticks = [];
  const doc = {
    hidden: false,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
  const clock = createReviewSceneClock({
    document: doc,
    now: () => now,
    requestFrame: (fn) => {
      frames.set(++nextId, fn);
      return nextId;
    },
    cancelFrame: (id) => frames.delete(id),
    onTick: (value) => ticks.push(value),
    onEnd: () => ended++,
  });
  const step = (ms) => {
    now += ms;
    const jobs = [...frames.values()];
    frames.clear();
    jobs.forEach((fn) => fn());
  };
  clock.start();
  clock.start();
  step(2200);
  doc.hidden = true;
  [...listeners].forEach((fn) => fn());
  step(100000);
  assert.equal(ticks.at(-1), 2200);
  doc.hidden = false;
  [...listeners].forEach((fn) => fn());
  step(1500);
  assert.equal(ticks.at(-1), 3700);
  step(700);
  step(700);
  clock.dispose();
  assert.equal(ended, 1);
  assert.equal(frames.size + listeners.size, 0);
});
