import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment, DOMElement } from '../../test-support/domHarness.js';
ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { default: Artwork } = await import('./S05ArtworkLoop.jsx');

test('native loop pauses hidden, resumes, releases source and falls back after play rejection', async t => {
  let plays = 0, pauses = 0, loads = 0, reject = false;
  const original = Object.fromEntries(['play', 'pause', 'load'].map(key => [key, DOMElement.prototype[key]]));
  DOMElement.prototype.play = () => { plays++; return reject ? Promise.reject(new Error('blocked')) : Promise.resolve(); };
  DOMElement.prototype.pause = () => { pauses++; };
  DOMElement.prototype.load = () => { loads++; };
  const container = document.createElement('div'), root = createRoot(container);
  t.after(async () => { await act(async () => root.unmount()); Object.assign(DOMElement.prototype, original); document.hidden = false; });
  await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Artwork))));
  const video = container.querySelector('video');
  assert.ok(video);
  assert.ok(video.getAttribute('src'), 'StrictMode replay must restore the source removed by cleanup');
  assert.ok(plays > 0);
  document.hidden = true;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  assert.ok(pauses > 0);
  document.hidden = false;
  reject = true;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  assert.equal(container.querySelector('video'), null);
  assert.ok(container.querySelector('img'));
  assert.equal(video.getAttribute('src'), null);
  assert.ok(loads > 0);
});

test('reduced motion and paused jobs mount only a still', async () => {
  const container = document.createElement('div'), root = createRoot(container);
  for (const props of [{ reduced: true }, { paused: true }]) {
    await act(async () => root.render(React.createElement(Artwork, props)));
    assert.equal(container.querySelector('video'), null);
    assert.ok(container.querySelector('img'));
  }
  await act(async () => root.unmount());
});
