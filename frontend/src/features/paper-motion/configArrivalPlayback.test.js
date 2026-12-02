import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG_MEDIA_WAIT_MS, createConfigArrivalPlayback } from './configArrivalPlayback.js';

function events(target = {}) {
  const listeners = new Map();
  return Object.assign(target, {
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
    emit(name) { for (const fn of [...listeners.get(name) ?? []]) fn({ type: name }); },
    listeners() { return [...listeners.values()].reduce((n, set) => n + set.size, 0); },
  });
}
function fixture(options = {}) {
  let time = 0, id = 0;
  const rafs = new Map(), timers = new Map(), paints = [], reports = [], retained = [];
  const frames = new Map([[0, { slot: 0 }], [224, { slot: 224 }]]);
  const cache = { failed: false, get: slot => frames.get(slot), retain: slots => retained.push(slots) };
  const doc = events({ hidden: false });
  const video = events({ readyState: 1, currentTime: 0, seeking: false, plays: 0,
    play() { this.plays++; return options.rejectPlay ? Promise.reject(Error('blocked')) : Promise.resolve(); }, pause() {} });
  let releases = 0, hides = 0;
  const ctrl = createConfigArrivalPlayback({ cache, video, startedAt: 0, requested: true,
    now: () => time, document: doc,
    draw: (frame, slot, elapsed) => paints.push({ frame, slot, elapsed }), hide: () => hides++, releaseVideo: () => releases++,
    report: value => reports.push(value),
    requestFrame: fn => { rafs.set(++id, fn); return id; }, cancelFrame: key => rafs.delete(key),
    setTimer: (fn, ms) => { timers.set(++id, { fn, at: time + ms }); return id; }, clearTimer: key => timers.delete(key),
    ...options,
  });
  const tick = value => {
    time = value;
    for (const [key, timer] of [...timers]) if (timer.at <= time && timers.has(key)) { timers.delete(key); timer.fn(); }
    const batch = [...rafs.values()]; rafs.clear(); batch.forEach(fn => fn());
  };
  return { ctrl, cache, frames, doc, video, paints, reports, retained, timers, rafs, tick,
    get releases() { return releases; }, get hides() { return hides; } };
}

test('cold media keeps first pose, joins once at elapsed time, and finishes on original 7.5s deadline', () => {
  const f = fixture(); f.ctrl.start();
  assert.equal(f.reports.at(-1).phase, 'waiting-media'); assert.equal(f.paints.at(-1).slot, 0);
  f.tick(400); f.video.readyState = 2; f.video.emit('loadeddata');
  assert.equal(f.video.currentTime, .4);
  f.video.emit('canplay'); f.video.emit('seeked'); f.ctrl.notify();
  f.tick(416);
  assert.equal(f.video.plays, 1); assert.equal(f.reports.at(-1).phase, 'playing');
  assert.equal(f.paints.at(-1).elapsed, 416);
  f.tick(7500);
  assert.equal(f.releases, 1); assert.equal(f.paints.at(-1).slot, 224);
  assert.deepEqual(f.retained.at(-1), [224]); assert.equal(f.timers.size, 0);
  assert.equal(f.video.listeners(), 0); assert.equal(f.doc.listeners(), 0);
});
test('trimmed scene stops at 7.5s, keeps frame 224 and cannot replay the discarded tail', () => {
  const f = fixture(); f.video.readyState = 2; f.ctrl.start(); f.tick(16);
  f.video.currentTime = 7.499; f.tick(7499);
  assert.equal(f.ctrl.terminal, false);
  assert.equal(f.paints.at(-1).slot, 224);
  f.tick(7500);
  assert.equal(f.ctrl.terminal, true);
  assert.equal(f.paints.at(-1).slot, 224);
  assert.equal(f.paints.at(-1).elapsed, 7500);
  assert.equal(f.releases, 1);
  f.video.emit('ended'); f.ctrl.notify(); f.ctrl.resize(); f.tick(10000);
  assert.equal(f.video.plays, 1);
  assert.equal(f.releases, 1);
  assert.ok(f.paints.every(paint => paint.slot <= 224));
});

test('returning from a hidden tab after 7.5s settles instead of resuming the removed tail', () => {
  const f = fixture(); f.video.readyState = 2; f.ctrl.start(); f.tick(16);
  f.doc.hidden = true; f.doc.emit('visibilitychange'); f.tick(7600);
  f.doc.hidden = false; f.doc.emit('visibilitychange');
  assert.equal(f.ctrl.terminal, true);
  assert.equal(f.video.plays, 1);
  assert.equal(f.paints.at(-1).slot, 224);
  assert.equal(f.video.listeners(), 0);
});

test('seeking frames are never painted as video before seek completion', () => {
  const f = fixture(); f.ctrl.start(); f.tick(500);
  f.video.readyState = 2; f.video.seeking = true; f.video.emit('canplay'); f.tick(600);
  assert.equal(f.paints.at(-1).slot, 0);
  f.video.seeking = false; f.video.emit('seeked'); f.tick(620);
  assert.equal(f.paints.at(-1).frame, f.video); assert.equal(f.paints.at(-1).elapsed, 620);
  f.ctrl.dispose();
});
test('grace expiration is terminal even when late readiness or modal settle arrives', () => {
  const f = fixture(); f.ctrl.start(); f.tick(CONFIG_MEDIA_WAIT_MS);
  assert.equal(f.ctrl.reason, 'media_wait_timeout'); assert.equal(f.paints.at(-1).slot, 224);
  f.video.readyState = 4; f.video.emit('canplay'); f.ctrl.notify(); f.ctrl.settle();
  assert.equal(f.video.plays, 0); assert.equal(f.paints.at(-1).slot, 224);
  assert.equal(f.releases, 1);
});
test('video ready but seek still pending at grace selects endpoint', () => {
  const f = fixture(); f.video.readyState = 2; f.video.seeking = true; f.ctrl.start();
  f.tick(CONFIG_MEDIA_WAIT_MS);
  assert.equal(f.ctrl.reason, 'media_wait_timeout'); assert.equal(f.paints.at(-1).slot, 224);
});
test('missing first poster commits static and later decode cannot rewind the route', () => {
  const f = fixture(); f.frames.delete(0); f.ctrl.start();
  assert.equal(f.ctrl.reason, 'start_poster_missing');
  f.frames.set(0, { slot: 0 }); f.video.readyState = 4; f.ctrl.notify();
  assert.ok(f.paints.every(paint => paint.slot === 224)); assert.equal(f.video.plays, 0);
});
test('cold posters wait on the captured source bridge then join the same video epoch', () => {
  let bridges = 0;
  const f = fixture({ drawBridge: () => { bridges++; return true; } });
  f.frames.clear(); f.ctrl.start();
  assert.equal(f.ctrl.terminal, false);
  assert.equal(f.reports.at(-1).phase, 'waiting-assets');
  assert.ok(bridges > 0); assert.equal(f.paints.length, 0);
  f.tick(300); f.video.readyState = 2; f.video.emit('canplay'); f.tick(316);
  assert.equal(f.video.plays, 1); assert.equal(f.video.currentTime, .3);
  assert.equal(f.paints.at(-1).frame, f.video);
  assert.equal(f.reports.at(-1).phase, 'playing'); f.ctrl.dispose();
});
test('a decoded video can start without either poster or a source bridge', () => {
  const f = fixture(); f.frames.clear(); f.video.readyState = 2;
  f.ctrl.start(); f.tick(16);
  assert.equal(f.video.plays, 1); assert.equal(f.paints.at(-1).frame, f.video);
  f.ctrl.dispose();
});
test('endpoint decode is optional for playback and cannot restart an already playing video', () => {
  for (const readyAt of [300, 1600]) {
    const f = fixture(); f.frames.delete(224); f.video.readyState = 2; f.ctrl.start();
    f.tick(16); assert.equal(f.video.plays, 1);
    f.tick(readyAt); f.frames.set(224, { slot: 224 }); f.ctrl.notify(); f.tick(readyAt + 16);
    assert.equal(f.video.plays, 1); assert.equal(f.reports.at(-1).phase, 'playing');
    f.ctrl.dispose();
  }
});
test('modal settle while waiting stays terminal after asynchronous media events', () => {
  const f = fixture(); f.ctrl.start(); f.ctrl.settle();
  f.video.readyState = 4; f.video.emit('loadeddata'); f.ctrl.notify();
  assert.equal(f.ctrl.reason, 'modal_settled'); assert.equal(f.video.plays, 0);
  assert.equal(f.paints.at(-1).slot, 224);
});
test('cancelled route/account owner never paints after cache/media completion', () => {
  const f = fixture(); f.ctrl.start(); f.ctrl.dispose();
  const before = f.paints.length;
  f.video.readyState = 4; f.video.emit('loadeddata'); f.ctrl.notify(); f.ctrl.resize(); f.tick(900);
  assert.equal(f.paints.length, before); assert.equal(f.video.listeners(), 0);
  assert.equal(f.doc.listeners(), 0); assert.equal(f.releases, 1);
});
test('hidden waiting route expires without paint or renewed deadline on return', () => {
  const f = fixture(); f.ctrl.start(); f.doc.hidden = true; f.doc.emit('visibilitychange');
  const before = f.paints.length; f.tick(2000);
  assert.equal(f.paints.length, before); assert.equal(f.ctrl.reason, 'media_wait_timeout');
  f.doc.hidden = false; f.video.readyState = 4; f.doc.emit('visibilitychange'); f.ctrl.notify();
  assert.equal(f.video.plays, 0); assert.equal(f.paints.at(-1).slot, 224);
});
test('playing scene pauses while hidden and seeks current epoch when returned', () => {
  const f = fixture(); f.video.readyState = 2; f.ctrl.start(); f.tick(16);
  f.doc.hidden = true; f.doc.emit('visibilitychange'); f.tick(4000);
  f.doc.hidden = false; f.doc.emit('visibilitychange');
  assert.equal(f.video.currentTime, 4); f.tick(4016);
  assert.equal(f.reports.at(-1).phase, 'playing'); f.ctrl.dispose();
});
test('resize keeps current epoch and does not create a new player', () => {
  const f = fixture(); f.video.readyState = 2; f.ctrl.start(); f.tick(16);
  f.video.currentTime = .3; f.tick(300); f.ctrl.resize();
  assert.equal(f.paints.at(-1).elapsed, 300); assert.equal(f.video.plays, 1); f.ctrl.dispose();
});
test('play rejection and media failures have distinct reasons and always release', async () => {
  const f = fixture({ rejectPlay: true }); f.video.readyState = 2; f.ctrl.start(); await Promise.resolve();
  assert.equal(f.ctrl.reason, 'play_rejected'); assert.equal(f.releases, 1);
  const broken = fixture(); broken.ctrl.start(); broken.video.emit('error');
  assert.equal(broken.ctrl.reason, 'decode_error'); assert.equal(broken.releases, 1);
});
test('poster cache failure does not discard an independently playable video', () => {
  const f = fixture(); f.ctrl.start(); f.cache.failed = true;
  f.video.readyState = 2; f.ctrl.notify(); f.tick(16);
  assert.equal(f.video.plays, 1); assert.equal(f.reports.at(-1).phase, 'playing'); f.ctrl.dispose();
});
test('cold source bridge expires once and late media cannot resurrect it after modal or timeout', () => {
  for (const modal of [false, true]) {
    let bridges = 0;
    const f = fixture({ drawBridge: () => { bridges++; return true; } }); f.frames.clear(); f.ctrl.start();
    if (modal) f.ctrl.settle(); else f.tick(1250);
    const count = bridges; f.video.readyState = 2; f.video.emit('canplay'); f.ctrl.notify(); f.tick(1600);
    assert.equal(bridges, count); assert.equal(f.video.plays, 0); assert.equal(f.releases, 1);
    assert.equal(f.ctrl.reason, modal ? 'modal_settled' : 'media_wait_timeout');
  }
});
test('static branches never play and use a reason independent of previous navigation', () => {
  for (const reason of ['keyboard','direct','reduced','source_not_settled','invalid_geometry']) {
    const f = fixture({ requested: false, reason }); f.video.readyState = 4; f.ctrl.start();
    assert.equal(f.video.plays, 0); assert.equal(f.ctrl.reason, reason); assert.equal(f.paints.at(-1).slot, 224);
  }
});
test('expired navigation cannot start a late scene and a stall does not extend duration', () => {
  const f = fixture(); f.tick(11000); f.ctrl.start();
  assert.equal(f.ctrl.reason, 'deadline'); assert.equal(f.video.plays, 0);
  const stalled = fixture(); stalled.video.readyState = 2; stalled.ctrl.start(); stalled.tick(16);
  stalled.video.emit('stalled');
  assert.equal(stalled.reports.at(-1).phase, 'buffering');
  stalled.video.readyState = 1; stalled.tick(1000);
  assert.equal(stalled.reports.at(-1).phase, 'buffering'); stalled.tick(7500);
  assert.equal(stalled.ctrl.terminal, true); assert.equal(stalled.paints.at(-1).slot, 224);
});
