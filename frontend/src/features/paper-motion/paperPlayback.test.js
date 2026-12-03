import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaperPlayback, loadPaperFrames, paintPaperFrame } from './paperPlayback.js';
import { PAPER_TRANSITION_MS, PAPER_VIDEO_FRAMES } from './paperTiming.js';

const frames = Array.from({ length: PAPER_VIDEO_FRAMES }, (_, index) => ({ index }));
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
function setup({ ready = Promise.resolve(frames), draw, startedAt, sequence } = {}) {
  const doc = new EventTarget(); doc.hidden = false;
  let time = 0, id = 0;
  const timers = new Map(), rafs = new Map(), states = [], painted = [];
  const controller = createPaperPlayback({ framesReady: ready, document: doc, now: () => time, startedAt, sequence,
    onState: state => states.push(state), drawFrame: (frame, index) => { draw?.(frame,index); painted.push(index); },
    setTimer: (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id; }, clearTimer: n => timers.delete(n),
    requestFrame: fn => { rafs.set(++id, fn); return id; }, cancelFrame: n => rafs.delete(n) });
  const advance = delta => { const until = time + delta; while (true) {
    const next = [...timers].sort((a,b) => a[1].at-b[1].at)[0]; if (!next || next[1].at > until) break;
    time = next[1].at; timers.delete(next[0]); next[1].fn();
  } time = until; };
  const tickAt = at => { advance(at-time); const callbacks = [...rafs.values()]; rafs.clear(); callbacks.forEach(fn => fn(time)); };
  const hidden = value => { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); };
  return { controller, timers, rafs, states, painted, doc, advance, tickAt, hidden, jumpClock: delta => { time += delta; } };
}

test('paints all 33 alpha frames in order and stops at the 1100 ms navigation deadline', async () => {
  const c = setup(); c.controller.start(); await flush();
  for (let i = 1; i < 33; i++) c.tickAt(i * 1000 / 30 + .01);
  assert.deepEqual(c.painted, Array.from({length:33},(_,i)=>i));
  c.tickAt(PAPER_TRANSITION_MS); assert.equal(c.states.at(-1),'ended');
  assert.equal(c.rafs.size,0); assert.equal(c.timers.size,0); c.controller.dispose();
});
test('slow display callbacks skip to clock time instead of extending or replaying missed frames', async () => {
  const c=setup();c.controller.start();await flush();c.tickAt(500);c.tickAt(500);
  assert.deepEqual(c.painted,[0,15]);c.tickAt(1100);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('late decode joins the current navigation pose without restarting from frame zero', async () => {
  const d=deferred(),c=setup({ready:d.promise});c.controller.start();c.advance(400);d.resolve(frames);await flush();
  assert.deepEqual(c.painted,[12]);c.advance(700);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('decode completing after the transition cannot paint or schedule a late animation', async () => {
  const d=deferred(),c=setup({ready:d.promise});c.controller.start();c.advance(1100);
  assert.equal(c.states.at(-1),'fallback');d.resolve(frames);await flush();
  assert.deepEqual(c.painted,[]);assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});
test('failed, incomplete or sparse decoded sets use the endpoint without painting', async () => {
  for(const ready of [null,[],new Array(33),frames.slice(1)]) {
    const c=setup({ready:Promise.resolve(ready)});c.controller.start();await flush();
    assert.equal(c.states.at(-1),'fallback');assert.deepEqual(c.painted,[]);assert.equal(c.timers.size,0);c.controller.dispose();
  }
  const c=setup({ready:Promise.reject(Error('decode'))});c.controller.start();await flush();assert.equal(c.states.at(-1),'fallback');c.controller.dispose();
});
test('canvas/context errors switch to the still and clean up animation work', async () => {
  const c=setup({draw:()=>{throw Error('context lost')}});c.controller.start();await flush();
  assert.equal(c.states.at(-1),'fallback');assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});
test('a hidden tab pauses drawing, resumes at current pose, and does not renew the deadline', async () => {
  const c=setup();c.controller.start();await flush();c.hidden(true);c.advance(400);
  assert.equal(c.states.at(-1),'paused');assert.equal(c.rafs.size,0);assert.deepEqual(c.painted,[0]);
  c.hidden(false);assert.equal(c.states.at(-1),'playing');assert.deepEqual(c.painted,[0,12]);
  c.advance(700);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('starting hidden and becoming ready never paints until visible', async () => {
  const c=setup();c.doc.hidden=true;c.controller.start();await flush();assert.deepEqual(c.painted,[]);assert.equal(c.rafs.size,0);
  c.advance(200);c.hidden(false);assert.deepEqual(c.painted,[6]);c.controller.dispose();
});
test('a throttled hidden-tab timer cannot resume an expired transition', async () => {
  const c=setup();c.controller.start();await flush();c.hidden(true);c.jumpClock(60000);c.hidden(false);
  assert.deepEqual(c.painted,[0]);assert.equal(c.states.at(-1),'ended');assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});
test('dispose suppresses pending decode completion and old document events after navigation', async () => {
  const d=deferred(),c=setup({ready:d.promise});c.controller.start();c.controller.dispose();
  const count=c.states.length;d.resolve(frames);await flush();c.hidden(true);c.hidden(false);c.advance(60000);
  assert.equal(c.states.length,count);assert.deepEqual(c.painted,[]);assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);
});
test('repeat start is idempotent and replay uses a fresh controller with frame zero', async () => {
  const c=setup();c.controller.start();await flush();c.advance(500);c.controller.start();c.advance(600);
  assert.equal(c.states.at(-1),'ended');c.controller.dispose();
  const d=setup();d.controller.start();await flush();assert.deepEqual(d.painted,[0]);d.controller.dispose();
});

class DeferredImage {
  static created=[];
  gate=deferred();src='';
  constructor(){DeferredImage.created.push(this)}
  decode(){return this.gate.promise}
}
test('preloading bounds concurrent decode to three and preserves ordered image mapping', async () => {
  DeferredImage.created=[];const urls=Array.from({length:7},(_,i)=>'frame'+i);
  const pack=loadPaperFrames(urls,{Image:DeferredImage});assert.equal(DeferredImage.created.length,3);
  for(let i=0;i<7;i++){DeferredImage.created[i].gate.resolve();await flush();assert.ok(DeferredImage.created.length<=i+4)}
  const loaded=await pack.ready;assert.deepEqual(loaded.map(im=>im.src),urls);pack.dispose();assert.ok(DeferredImage.created.every(im=>im.src===''));
});
test('leaving S01/S02 cancels queued decodes and resolves readiness without waiting for them', async () => {
  DeferredImage.created=[];const pack=loadPaperFrames(Array(33).fill('frame'),{Image:DeferredImage});pack.dispose();
  assert.equal(await pack.ready,null);DeferredImage.created.forEach(im=>im.gate.resolve());await flush();
  assert.equal(DeferredImage.created.length,3);assert.ok(DeferredImage.created.every(im=>im.src===''));
});
test('one failed frame releases the set and cannot start more queued decodes', async () => {
  DeferredImage.created=[];const pack=loadPaperFrames(Array(33).fill('frame'),{Image:DeferredImage});
  DeferredImage.created[0].gate.reject(Error('broken WebP'));assert.equal(await pack.ready,null);
  assert.equal(DeferredImage.created.length,3);assert.ok(DeferredImage.created.every(im=>im.src===''));pack.dispose();
});
test('browsers without Image.decode still use load/error readiness and cancellation', async () => {
  class LegacyImage {static created=[];src='';constructor(){LegacyImage.created.push(this)}}
  const pack=loadPaperFrames(['a','b'],{Image:LegacyImage});LegacyImage.created.forEach(im=>im.onload());
  assert.equal((await pack.ready).length,2);pack.dispose();
  const cancelled=loadPaperFrames(['c','d','e'],{Image:LegacyImage});cancelled.dispose();assert.equal(await cancelled.ready,null);
});
test('transparent canvas clears every preceding pose before drawing the next one', () => {
  const calls=[],ctx={clearRect:(...a)=>calls.push(['clear',...a]),drawImage:(...a)=>calls.push(['draw',...a])};
  const canvas={width:960,height:540,getContext:(type,opts)=>{assert.equal(type,'2d');assert.equal(opts.alpha,true);return ctx}};
  paintPaperFrame(canvas,frames[0]);paintPaperFrame(canvas,frames[1]);
  assert.deepEqual(calls.map(c=>c[0]),['clear','draw','clear','draw']);assert.deepEqual(calls[0],['clear',0,0,960,540]);
  assert.equal(calls[3][1],frames[1]);assert.throws(()=>paintPaperFrame({getContext:()=>null},frames[0]));
});
