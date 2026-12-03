import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  committedSourceIntent,
  isSourceNewPath,
  isSourceRoutePath,
  makeSourceArrivalIntent,
} from './sourceArrivalIntent.js';

test('isSourceRoutePath matches session stage1 routes and excludes /session/new/stage1', () => {
  assert.equal(isSourceRoutePath('/session/session-1/stage1'), true);
  assert.equal(isSourceRoutePath('/session/ABC-123/stage1/'), true);
  assert.equal(isSourceRoutePath('/session/new/stage1'), false);
  assert.equal(isSourceRoutePath('/session/NEW/stage1'), false);
  assert.equal(isSourceRoutePath('/session/session-1/stage2'), false);
  assert.equal(isSourceRoutePath('/dashboard'), false);
  assert.equal(isSourceNewPath('/session/new/stage1'), true);
  assert.equal(isSourceNewPath('/session/NEW/stage1/'), true);
  assert.equal(isSourceNewPath('/session/session-1/stage1'), false);
});

test('Only a pointer PUSH from Library for the current account and target path animates S02->S03', () => {
  const paper = { left: 20, top: 420, width: 780, height: 189 };
  const intent = makeSourceArrivalIntent({
    fromKey: 'lib-1',
    accountKey: 'A:1',
    targetPath: '/session/s1/stage1',
    paper,
    input: 'pointer',
    startedAt: 100,
  });
  const location = { pathname: '/session/s1/stage1', key: 'src-1' };

  assert.equal(committedSourceIntent(intent, 'lib-1', location, 'PUSH', 'A:1', false).instant, false);
  assert.equal(committedSourceIntent(intent, 'lib-1', location, 'PUSH', 'A:1', true).instant, true);
  assert.equal(committedSourceIntent(intent, 'lib-1', location, 'POP', 'A:1', false), null);
  assert.equal(committedSourceIntent(intent, 'lib-1', location, 'REPLACE', 'A:1', false), null);
  assert.equal(committedSourceIntent(intent, 'lib-1', location, 'PUSH', 'B:2', false), null);
  assert.equal(committedSourceIntent(intent, 'other', location, 'PUSH', 'A:1', false), null);
  assert.equal(committedSourceIntent(intent, 'lib-1', { pathname: '/session/s2/stage1', key: 'src-2' }, 'PUSH', 'A:1', false), null);
  assert.equal(committedSourceIntent(intent, 'lib-1', { pathname: '/session/new/stage1', key: 'src-3' }, 'PUSH', 'A:1', false), null);

  const keyboardIntent = makeSourceArrivalIntent({
    fromKey: 'lib-1',
    accountKey: 'A:1',
    targetPath: '/session/s1/stage1',
    paper,
    input: 'keyboard',
  });
  assert.equal(committedSourceIntent(keyboardIntent, 'lib-1', location, 'PUSH', 'A:1', false).instant, true);

  const missingRectIntent = makeSourceArrivalIntent({
    fromKey: 'lib-1',
    accountKey: 'A:1',
    targetPath: '/session/s1/stage1',
    paper: null,
    input: 'pointer',
  });
  assert.equal(committedSourceIntent(missingRectIntent, 'lib-1', location, 'PUSH', 'A:1', false).instant, true);
});
