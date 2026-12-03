import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  committedConfigIntent,
  isConfigRoutePath,
  makeConfigArrivalIntent,
} from './configArrivalIntent.js';

const sampleRect = { x: 0, y: 137, width: 1440, height: 810, viewportWidth: 1440, viewportHeight: 915 };

test('isConfigRoutePath matches session stage2 routes and rejects non-stage2 or /new', () => {
  assert.equal(isConfigRoutePath('/session/abc-123/stage2'), true);
  assert.equal(isConfigRoutePath('/session/abc-123/stage2/'), true);
  assert.equal(isConfigRoutePath('/session/new/stage2'), false);
  assert.equal(isConfigRoutePath('/session/abc-123/stage1'), false);
  assert.equal(isConfigRoutePath('/dashboard'), false);
});

test('committedConfigIntent accepts pointer REPLACE/PUSH from Stage 1 and drops POP or account switch', () => {
  const intent = makeConfigArrivalIntent({
    fromKey: 'k1',
    accountKey: 'u1:1',
    targetPath: '/session/s1/stage2',
    sourceRect: sampleRect,
    input: 'pointer',
    startedAt: 100,
  });

  const committedReplace = committedConfigIntent(
    intent,
    'k1',
    { pathname: '/session/s1/stage2', key: 'k2' },
    'REPLACE',
    'u1:1',
    false,
  );
  assert.equal(committedReplace?.kind, 'config-arrival');
  assert.equal(committedReplace?.instant, false);
  assert.equal(committedReplace?.key, 'k2');

  const committedReduced = committedConfigIntent(
    intent,
    'k1',
    { pathname: '/session/s1/stage2', key: 'k2' },
    'REPLACE',
    'u1:1',
    true,
  );
  assert.equal(committedReduced?.instant, true);

  assert.equal(
    committedConfigIntent(intent, 'k1', { pathname: '/session/s1/stage2', key: 'k2' }, 'POP', 'u1:1', false),
    null,
  );
  assert.equal(
    committedConfigIntent(intent, 'k1', { pathname: '/session/s1/stage2', key: 'k2' }, 'REPLACE', 'u2:1', false),
    null,
  );
});

test('makeConfigArrivalIntent and committedConfigIntent force instant for keyboard activation, missing rect, or NaN x/y coordinates', () => {
  const keyboardIntent = makeConfigArrivalIntent({
    fromKey: 'k1',
    accountKey: 'u1:1',
    targetPath: '/session/s1/stage2',
    sourceRect: sampleRect,
    input: 'keyboard',
  });
  assert.equal(keyboardIntent.instant, true);

  const missingRectIntent = makeConfigArrivalIntent({
    fromKey: 'k1',
    accountKey: 'u1:1',
    targetPath: '/session/s1/stage2',
    sourceRect: null,
    input: 'pointer',
  });
  assert.equal(missingRectIntent.instant, true);

  const nanCoordIntent = makeConfigArrivalIntent({
    fromKey: 'k1',
    accountKey: 'u1:1',
    targetPath: '/session/s1/stage2',
    sourceRect: { x: undefined, y: Number.NaN, width: 1440, height: 810 },
    input: 'pointer',
  });
  assert.equal(nanCoordIntent.instant, true);

  const tamperedCommitted = committedConfigIntent(
    { ...intentWithCorruptedRect(), instant: false },
    'k1',
    { pathname: '/session/s1/stage2', key: 'k2' },
    'REPLACE',
    'u1:1',
    false,
  );
  assert.equal(tamperedCommitted?.instant, true);
});

function intentWithCorruptedRect() {
  return {
    kind: 'config-arrival',
    fromKey: 'k1',
    accountKey: 'u1:1',
    targetPath: '/session/s1/stage2',
    sourceRect: { x: Number.NaN, y: 137, width: 1440, height: 810 },
    input: 'pointer',
    startedAt: 100,
  };
}
