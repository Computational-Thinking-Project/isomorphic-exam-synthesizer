import assert from 'node:assert/strict';
import { test } from 'node:test';
import { committedEntryIntent, makeEntryIntent } from './entryNavigation.js';
import { entryLayoutRect, fitEntryLoginPaper } from './entryPaperGeometry.js';
import {
  BANANA_EASE,
  ENTRY_PAPER_PROFILE,
  HERO_TO_LIBRARY_CTA_MS,
  entryPaperKeyframes,
  entryCtaKeyframes,
  heroToLibraryCtaKeyframes,
} from './entryPaperTiming.js';
import { mountEntryPaper } from './entryPaperPlacement.js';

test('only committed entry-pair PUSH intents animate; keyboard/reduced are instant', () => {
  const options = { event: { button: 0, detail: 1 }, from: '/', to: '/login', fromKey: 'a', now: () => 100 };
  const intent = makeEntryIntent(options);
  assert.equal(intent.startedAt, 100);
  assert.equal(committedEntryIntent(intent, 'a', { key: 'b', pathname: '/login' }, 'PUSH', false).instant, false);
  assert.equal(committedEntryIntent(intent, 'a', { key: 'b', pathname: '/login' }, 'PUSH', true).instant, true);
  for (const type of ['POP', 'REPLACE']) assert.equal(committedEntryIntent(intent, 'a', { key: 'b', pathname: '/login' }, type, false), null);
  assert.equal(committedEntryIntent(intent, 'b', { key: 'c', pathname: '/login' }, 'PUSH', false), null);
  assert.equal(makeEntryIntent({ ...options, event: { ctrlKey: true } }), null);
  assert.equal(makeEntryIntent({ ...options, event: { button: 1 } }), null);
  assert.equal(makeEntryIntent({ ...options, from: '/help' }), null);
  assert.equal(makeEntryIntent({ ...options, event: { detail: 0 } }).instant, true);
});

test('paper has the source timing stops; Login preserves alpha registration and safe copy gap', () => {
  assert.deepEqual(ENTRY_PAPER_PROFILE.map((p) => [p.time, p.progress]), [[0, 0], [120, .05], [420, .7], [660, .96], [780, 1]]);
  const from = { left: 400, top: 200, width: 900, height: 506.25 };
  const to = fitEntryLoginPaper({ left: 80, top: 379, width: 680, hostHeight: 915, copyBottom: 329 });
  assert.ok(Math.abs(to.left + 255 * to.width / 960 - 48) < 1e-8);
  assert.ok(to.top + 2 * to.width / 960 >= 329 + 32 - 1e-8);
  assert.ok(to.top + to.height <= 915 - 24 + 1e-8);
  assert.ok(to.width / 960 * 705 <= 720);
  assert.equal(entryPaperKeyframes(from, to).at(-1).transform, 'none');
  const bridge = entryCtaKeyframes(from, to);
  assert.equal(bridge.at(-1).opacity, 0);
  assert.equal(bridge.at(-1).transform, 'translate(0px, 0px) scale(1, 1)');
  assert.ok(bridge.every((frame) => !frame.transform.includes('NaN')));
  assert.ok(HERO_TO_LIBRARY_CTA_MS >= 350 && HERO_TO_LIBRARY_CTA_MS <= 450);
  assert.equal(HERO_TO_LIBRARY_CTA_MS, 420);
  assert.equal(BANANA_EASE, 'cubic-bezier(0.65, 0, 0.18, 1)');
  const heroToLibrary = heroToLibraryCtaKeyframes(from, to);
  assert.equal(heroToLibrary.length, 2);
  assert.equal(heroToLibrary.at(-1).transform, 'translate(0px, 0px) scale(1, 1)');
  assert.ok(heroToLibrary.every((frame) => !frame.transform.includes('NaN')));
  for (const [hostHeight, copyBottom, top] of [[650, 283.1, 328.1], [915, 329, 379.3], [1080, 341.8, 401.2]]) {
    const rect = fitEntryLoginPaper({ left: 80, top, width: 726, hostHeight, copyBottom });
    assert.ok(rect.top + 2 * rect.width / 960 >= copyBottom + 32 - 1e-8);
    assert.ok(rect.top + rect.height <= hostHeight - 24 + 1e-8);
    assert.ok(Math.abs(rect.width / rect.height - 16 / 9) < 1e-8);
  }
  assert.equal(fitEntryLoginPaper({ left: 80, top: 2000, width: 680, hostHeight: 915, copyBottom: 1950 }), null);
  assert.equal(fitEntryLoginPaper({ left: 80, top: 300, width: 680, hostHeight: 915, copyBottom: NaN }), null);
});

test('Login refits below changing copy and a visible host clipped by a banner without replay', () => {
  let onResize;
  const observed = [], events = new Map();
  const host = { clientHeight: 915, getBoundingClientRect: () => ({ top: 60 }), querySelector: selector => selector.includes('anchor') ? anchor : story };
  const anchor = { offsetParent: host, offsetLeft: 80, offsetTop: 379, offsetWidth: 726, offsetHeight: 450 };
  const story = { offsetParent: host, offsetLeft: 80, offsetTop: 140, offsetWidth: 540, offsetHeight: 189 };
  const win = { innerHeight: 915, addEventListener: (type, fn) => events.set(type, fn), removeEventListener: type => events.delete(type) };
  let animations = 0, cancellations = 0;
  const image = { style: {}, animate() { animations++; return { cancel() { cancellations++; } }; } };
  class Observer { constructor(fn) { onResize = fn; } observe(node) { observed.push(node); } disconnect() {} }
  const dispose = mountEntryPaper({ host, image, mode: 'login', transition: { startedAt: 0, paper: { left: 0, top: 0, width: 960, height: 540 } }, now: () => 100, win, doc: Object.assign(new EventTarget(), { hidden: false }), Observer });
  assert.ok(observed.includes(story));
  assert.equal(animations, 1);
  story.offsetHeight = 239; onResize();
  assert.equal(animations, 1); assert.equal(cancellations, 1);
  assert.ok(parseFloat(image.style.top) + 2 * parseFloat(image.style.width) / 960 >= 411 - 1e-8);
  assert.ok(parseFloat(image.style.top) + parseFloat(image.style.height) <= 831 + 1e-8);
  story.offsetHeight = 800; onResize(); assert.equal(image.style.visibility, 'hidden');
  story.offsetHeight = 189; onResize(); assert.equal(image.style.visibility, 'visible'); assert.equal(animations, 1);
  dispose(); assert.equal(events.size, 0);
});

function placementFixture(elapsed = 100) {
  let clock = elapsed, observer;
  const animations = [], windowEvents = new Map(), documentEvents = new Map();
  const host = { clientWidth: 1440, clientHeight: 915, querySelector: () => null };
  const image = { style: {}, animate(frames, options) {
    const animation = { frames, options, currentTime: 0, cancelCount: 0, paused: false,
      cancel() { this.cancelCount++; }, pause() { this.paused = true; }, play() { this.paused = false; } };
    animations.push(animation); return animation;
  } };
  const win = { addEventListener: (key, fn) => windowEvents.set(key, fn), removeEventListener: (key) => windowEvents.delete(key) };
  const doc = { hidden: false, addEventListener: (key, fn) => documentEvents.set(key, fn), removeEventListener: (key) => documentEvents.delete(key) };
  class Observer { constructor(callback) { observer = this; this.callback = callback; } observe() {} disconnect() { this.disconnected = true; } }
  const transition = { startedAt: 0, paper: { left: 0, top: 0, width: 500, height: 281.25 } };
  const dispose = mountEntryPaper({ host, image, mode: 'hero', transition, now: () => clock, Observer, win, doc });
  return { animations, host, image, win, doc, windowEvents, documentEvents, dispose, get observer() { return observer; }, setClock(value) { clock = value; } };
}

test('late placement joins the existing deadline, resize snaps without replay, cleanup owns listeners', () => {
  const fixture = placementFixture(200);
  assert.equal(fixture.animations[0].currentTime, 200);
  fixture.host.clientWidth = 1366;
  fixture.windowEvents.get('resize')();
  assert.equal(fixture.animations.length, 1);
  assert.equal(fixture.animations[0].cancelCount, 1);
  fixture.dispose();
  assert.equal(fixture.windowEvents.size, 0);
  assert.equal(fixture.documentEvents.size, 0);
  assert.equal(fixture.observer.disconnected, true);
  assert.equal(placementFixture(900).animations.length, 0);
});

test('hidden tab pauses paper then resolves to endpoint after the navigation deadline', () => {
  const fixture = placementFixture(100);
  fixture.doc.hidden = true; fixture.documentEvents.get('visibilitychange')();
  assert.equal(fixture.animations[0].paused, true);
  fixture.setClock(900); fixture.doc.hidden = false; fixture.documentEvents.get('visibilitychange')();
  assert.equal(fixture.animations[0].cancelCount, 1);
  fixture.dispose();
});

test('CTA target measurement ignores parent transforms and includes layout ancestor offsets', () => {
  const host = {}, parent = { offsetParent: host, offsetLeft: 50, offsetTop: 30 };
  const child = { offsetParent: parent, offsetLeft: 10, offsetTop: 20, offsetWidth: 300, offsetHeight: 52,
    getBoundingClientRect() { throw Error('must not measure the incoming transform'); } };
  assert.deepEqual(entryLayoutRect(child, host), { left: 60, top: 50, width: 300, height: 52 });
});
