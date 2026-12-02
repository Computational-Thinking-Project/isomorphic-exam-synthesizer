import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConfigCache } from './configMotionPlayback.js';
import { createConfigVideoPlayback } from './configVideoPlayback.js';

function createFakeDoc() {
  const listeners = new Map();
  return {
    hidden: false,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn({ type });
    },
  };
}

function createFakeVideo({ rejectPlay = false } = {}) {
  const listeners = new Map();
  return {
    readyState: 2,
    currentTime: 0,
    paused: true,
    pauseCalled: 0,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn({ type });
    },
    play() {
      if (rejectPlay) return Promise.reject(new Error('Autoplay blocked'));
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
      this.pauseCalled += 1;
    },
  };
}

test('config cache evicts a pending start poster at terminal and ignores its late completion', async () => {
  const pending = new Map(), closed = [], stats = [];
  const cache = createConfigCache({ 0: 'start', 224: 'end' }, {
    decodeFrame: url => new Promise(resolve => pending.set(url, resolve)),
    onStats: value => stats.push(value),
  });
  cache.retain([0, 224]); await Promise.resolve();
  cache.retain([224]);
  assert.equal(cache.size, 1);
  assert.equal(stats.at(-1).pending, 1);
  cache.dispose();
  assert.equal(stats.at(-1).pending, 0);
  pending.get('start')({ close: () => closed.push('start') });
  pending.get('end')({ close: () => closed.push('end') });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(closed.sort(), ['end','start']);
  assert.equal(cache.size, 0);
});

test('createConfigCache enforces cap 2 and closes released bitmaps cleanly', async () => {
  const closed = [];
  const urls = Array.from({ length: 225 }, (_, i) => (i === 0 || i === 224 ? `/frame-${i}.webp` : undefined));
  const statsLog = [];

  const cache = createConfigCache(urls, {
    capacity: 2,
    decodeFrame: async (url) => ({
      url,
      close() {
        closed.push(url);
      },
    }),
    onStats: (s) => statsLog.push(s),
  });

  cache.retain([0, 224]);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(cache.size, 2);
  assert.equal(cache.get(0).url, '/frame-0.webp');
  assert.equal(cache.get(224).url, '/frame-224.webp');

  cache.retain([224]);
  assert.deepEqual(closed, ['/frame-0.webp']);
  assert.equal(cache.size, 1);

  cache.dispose();
  assert.deepEqual(closed, ['/frame-0.webp', '/frame-224.webp']);
  assert.equal(cache.size, 0);
});

test('createConfigVideoPlayback tracks clock, visibility pause/resume, settle and finish', () => {
  const doc = createFakeDoc();
  const video = createFakeVideo();
  let time = 1000;
  let rafId = 0;
  const rafs = new Map();
  const timers = new Map();
  let timerId = 0;
  const drawn = [];
  const states = [];
  let finished = 0;

  const ctrl = createConfigVideoPlayback({
    video,
    startedAt: 1000,
    draw: (_v, slot, elapsed) => drawn.push({ slot, elapsed }),
    onState: (s) => states.push(s),
    onFinish: () => {
      finished += 1;
    },
    now: () => time,
    document: doc,
    requestFrame: (cb) => {
      const id = ++rafId;
      rafs.set(id, cb);
      return id;
    },
    cancelFrame: (id) => rafs.delete(id),
    setTimer: (cb) => {
      const id = ++timerId;
      timers.set(id, cb);
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  });

  ctrl.start();
  assert.equal(video.paused, false);
  const firstRaf = [...rafs.values()][0];
  rafs.clear();
  time = 1500;
  video.currentTime = 0.5;
  firstRaf();
  assert.equal(drawn[0].slot, 15);
  assert.deepEqual(states, ['playing']);

  // Hide tab pauses video; restore seeks and resumes if within 7.5s
  doc.hidden = true;
  doc.emit('visibilitychange');
  assert.equal(video.paused, true);
  assert.equal(states.at(-1), 'paused');

  time = 5000;
  doc.hidden = false;
  doc.emit('visibilitychange');
  assert.equal(video.currentTime, 4);
  assert.equal(video.paused, false);

  // Settle stops playback early (e.g., modal opens) and triggers onFinish once
  ctrl.settle();
  assert.equal(finished, 1);
  assert.equal(states.at(-1), 'ended');
  ctrl.settle();
  assert.equal(finished, 1);
});

test('createConfigVideoPlayback triggers fallback on rejected play or visibility return past deadline', async () => {
  const doc = createFakeDoc();
  const videoFail = createFakeVideo({ rejectPlay: true });
  const states = [];
  let finishReasons = [];

  const ctrlFail = createConfigVideoPlayback({
    video: videoFail,
    startedAt: 0,
    draw: () => {},
    onState: (s) => states.push(s),
    onFinish: (reason) => finishReasons.push(reason),
    now: () => 0,
    document: doc,
    requestFrame: () => 1,
    cancelFrame: () => {},
    setTimer: () => 1,
    clearTimer: () => {},
  });
  ctrlFail.start();
  await Promise.resolve();
  assert.equal(states.at(-1), 'fallback');

  // Return past 7.5s deadline settles cleanly
  const videoLate = createFakeVideo();
  let time = 0;
  let endedCount = 0;
  const ctrlLate = createConfigVideoPlayback({
    video: videoLate,
    startedAt: 0,
    draw: () => {},
    onState: () => {},
    onFinish: () => {
      endedCount += 1;
    },
    now: () => time,
    document: doc,
    requestFrame: () => 1,
    cancelFrame: () => {},
    setTimer: () => 1,
    clearTimer: () => {},
  });
  doc.hidden = true;
  ctrlLate.start();
  time = 10500;
  doc.hidden = false;
  doc.emit('visibilitychange');
  assert.equal(endedCount, 1);
  ctrlLate.dispose();
});
