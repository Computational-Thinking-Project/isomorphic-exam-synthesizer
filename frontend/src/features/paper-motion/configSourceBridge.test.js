import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureConfigSourceBridge } from './configSourceBridge.js';

test('source bridge captures only the decorative band, refits and releases its surface', () => {
  const source = { complete: true, naturalWidth: 1440, naturalHeight: 350, style: { opacity: '1' } };
  const captured = [], paints = [];
  const surface = { getContext: () => ({ drawImage: (...args) => captured.push(args) }) };
  const root = { clientWidth: 1440, clientHeight: 915, querySelector: selector => {
    assert.equal(selector, '[data-source-paper-still]'); return source;
  }, ownerDocument: { createElement: () => surface } };
  const bridge = captureConfigSourceBridge(root, { left: 0, top: 565, width: 1440, height: 350 });
  assert.equal(captured[0][0], source); assert.equal(surface.width, 1440); assert.equal(surface.height, 350);
  const canvas = { getContext: () => ({ fillRect() {}, drawImage: (...args) => paints.push(args) }) };
  assert.equal(bridge.paint(canvas, 1440, 915), true);
  assert.deepEqual(paints[0].slice(1), [0, 565, 1440, 350]);
  assert.equal(bridge.paint(canvas, 720, 457.5), true);
  assert.deepEqual(paints[1].slice(1), [0, 282.5, 720, 175]);
  bridge.dispose(); assert.equal(surface.width, 0); assert.equal(surface.height, 0);
  assert.equal(bridge.paint(canvas, 1440, 915), false);
});

test('invalid source placement never allocates or clears a canvas', () => {
  const root = { clientWidth: 1440, clientHeight: 915, querySelector() { throw Error('must not inspect source'); } };
  assert.equal(captureConfigSourceBridge(root, { left: NaN, top: 565, width: 1440, height: 350 }), null);
});
