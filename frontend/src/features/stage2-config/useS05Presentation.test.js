import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { installS05Clock } from '../../test-support/s05Clock.js';
import { useS05Presentation } from './useS05Presentation.js';
ensureDomEnvironment();

test('presentation pauses while hidden, resets on a new run, and cleans all timers', async t => {
  const clock = installS05Clock(), container = document.createElement('div'), root = createRoot(container);
  let value;
  function Probe(props) { value = useS05Presentation(props); return null; }
  const render = async key => act(async () => root.render(React.createElement(Probe, { runKey: key })));
  t.after(async () => { await act(async () => root.unmount()); clock.restore(); document.hidden = false; });
  await render('A');
  await clock.advance(3120);
  assert.equal(value.rows.length, 1);
  assert.equal(value.rows[0].key, 1);
  assert.equal(value.rows[0].settled, false);
  document.hidden = true;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  await clock.advance(20000);
  assert.equal(value.holdDone, false);
  document.hidden = false;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  await clock.advance(9240);
  assert.equal(value.holdDone, true);
  await render('B');
  assert.equal(value.rows.length, 1);
  assert.equal(value.rows[0].key, 0);
  assert.equal(value.rows[0].settled, false);
  assert.equal(value.holdDone, false);
  await act(async () => root.unmount());
  assert.equal(clock.pending, 0);
});
