import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryLayoutRect } from './entryPaperGeometry.js';
import { HERO_TO_LIBRARY_CTA_MS, heroToLibraryCtaKeyframes } from './entryPaperTiming.js';
import { mountEntryPaper } from './entryPaperPlacement.js';

test('library bridge still arrives at its exact target', () => {
  const from = { left: 40, top: 80, width: 240, height: 52 };
  const to = { left: 100, top: 200, width: 160, height: 44 };
  const frames = heroToLibraryCtaKeyframes(from, to);
  assert.equal(HERO_TO_LIBRARY_CTA_MS, 420);
  assert.equal(frames.at(-1).transform, 'translate(0px, 0px) scale(1, 1)');
  assert.ok(frames.every((frame) => !frame.transform.includes('NaN')));
});

test('landing placement tracks viewport changes without measuring on every scroll', () => {
  const events = new Map();
  const win = { addEventListener: (key, fn) => events.set(key, fn), removeEventListener: key => events.delete(key) };
  const host = { clientWidth: 1440, clientHeight: 915, querySelector: () => null };
  const image = { style: {} };
  const dispose = mountEntryPaper({ host, image, win });
  const initial = image.style.width;
  host.clientWidth = 1280;
  events.get('resize')();
  assert.notEqual(image.style.width, initial);
  assert.equal(events.has('scroll'), false);
  dispose();
  assert.equal(events.size, 0);
});

test('CTA target measurement ignores parent transforms and includes layout ancestor offsets', () => {
  const host = {}, parent = { offsetParent: host, offsetLeft: 50, offsetTop: 30 };
  const child = { offsetParent: parent, offsetLeft: 10, offsetTop: 20, offsetWidth: 300, offsetHeight: 52,
    getBoundingClientRect() { throw Error('must not measure the incoming transform'); } };
  assert.deepEqual(entryLayoutRect(child, host), { left: 60, top: 50, width: 300, height: 52 });
});
