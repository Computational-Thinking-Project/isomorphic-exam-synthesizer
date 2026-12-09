import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPaperPlayback, paperFrameAt } from './paperPlayback.js';
import {
  SOURCE_PAPER_DURATION_MS,
  SOURCE_PAPER_ENDPOINT_MS,
  SOURCE_PAPER_INDICES,
  SOURCE_PAPER_ROLL_START_MS,
  SOURCE_PAPER_SEQUENCE,
  SOURCE_PAPER_TIMESTAMPS,
} from './sourcePaperTiming.js';

const frames = Array.from({ length: SOURCE_PAPER_INDICES.length }, (_, index) => ({ index }));
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function setup({ ready = Promise.resolve(frames), startedAt = 0 } = {}) {
  const doc = new EventTarget();
  doc.hidden = false;
  let time = 0;
  let id = 0;
  const timers = new Map();
  const rafs = new Map();
  const states = [];
  const painted = [];
  const controller = createPaperPlayback({
    framesReady: ready,
    document: doc,
    now: () => time,
    startedAt,
    sequence: SOURCE_PAPER_SEQUENCE,
    onState: (state) => states.push(state),
    drawFrame: (_frame, index) => painted.push({ index, at: time }),
    setTimer: (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id; },
    clearTimer: (n) => timers.delete(n),
    requestFrame: (fn) => { rafs.set(++id, fn); return id; },
    cancelFrame: (n) => rafs.delete(n),
  });
  const advance = (delta) => {
    const until = time + delta;
    while (true) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > until) break;
      time = next[1].at;
      timers.delete(next[0]);
      next[1].fn();
    }
    time = until;
  };
  const tickAt = (at) => {
    advance(at - time);
    const callbacks = [...rafs.values()];
    rafs.clear();
    callbacks.forEach((fn) => fn(time));
  };
  const hidden = (value) => {
    doc.hidden = value;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  return { controller, timers, rafs, states, painted, doc, advance, tickAt, hidden, jumpClock: (delta) => { time += delta; } };
}

test('SOURCE_PAPER_SEQUENCE covers 93 poses, 7000ms duration, and <= 98.62ms rolling gap', () => {
  assert.equal(SOURCE_PAPER_DURATION_MS, 7000);
  assert.equal(SOURCE_PAPER_INDICES.length, 93);
  assert.equal(SOURCE_PAPER_TIMESTAMPS.length, 93);
  assert.equal(SOURCE_PAPER_TIMESTAMPS[0], 0);
  assert.equal(SOURCE_PAPER_ROLL_START_MS, 1250);
  assert.equal(SOURCE_PAPER_ENDPOINT_MS, 4600);
  assert.equal(SOURCE_PAPER_TIMESTAMPS.at(-1), 4600);

  const rollStartPos = SOURCE_PAPER_INDICES.indexOf(150);
  const rollEndPos = SOURCE_PAPER_INDICES.indexOf(225);
  assert.equal(rollEndPos - rollStartPos + 1, 76);

  let maxGap = 0;
  for (let i = rollStartPos + 1; i <= rollEndPos; i++) {
    const gap = SOURCE_PAPER_TIMESTAMPS[i] - SOURCE_PAPER_TIMESTAMPS[i - 1];
    maxGap = Math.max(maxGap, gap);
    assert.ok(gap > 0, 'Timestamps must be strictly increasing');
  }
  assert.ok(maxGap <= 98.63, `Expected max rolling gap <= 98.62ms, got ${maxGap}`);
  assert.equal(paperFrameAt(4599, SOURCE_PAPER_SEQUENCE), 91);
  assert.equal(paperFrameAt(4600, SOURCE_PAPER_SEQUENCE), 92);
  assert.equal(paperFrameAt(6999, SOURCE_PAPER_SEQUENCE), 92);
});

test('paints 93 poses across timestamps, holds endpoint cleanly from 4600..7000ms, and ends at 7000ms', async () => {
  const c = setup();
  c.controller.start();
  await flush();
  assert.equal(c.painted.length, 1);
  assert.equal(c.painted[0].index, 0);

  for (let i = 1; i < SOURCE_PAPER_TIMESTAMPS.length; i++) {
    c.tickAt(SOURCE_PAPER_TIMESTAMPS[i] + 0.01);
  }
  assert.deepEqual(c.painted.map((p) => p.index), Array.from({ length: 93 }, (_, i) => i));

  // Stable 2400ms window must not paint extra poses.
  c.tickAt(5500);
  c.tickAt(6500);
  assert.equal(c.painted.length, 93);

  c.tickAt(7000);
  assert.equal(c.states.at(-1), 'ended');
  assert.equal(c.rafs.size, 0);
  assert.equal(c.timers.size, 0);
  c.controller.dispose();
});

test('late decode, hidden tab, expiration, and fallback cleanup follow 7s navigation clock', async () => {
  const d = deferred();
  const late = setup({ ready: d.promise });
  late.controller.start();
  late.advance(1250);
  d.resolve(frames);
  await flush();
  assert.equal(late.painted[0].index, 16);
  late.advance(5750);
  assert.equal(late.states.at(-1), 'ended');
  late.controller.dispose();

  const hiddenCase = setup();
  hiddenCase.controller.start();
  await flush();
  hiddenCase.hidden(true);
  hiddenCase.jumpClock(8000);
  hiddenCase.hidden(false);
  assert.equal(hiddenCase.states.at(-1), 'ended');
  assert.equal(hiddenCase.rafs.size, 0);
  hiddenCase.controller.dispose();
});
