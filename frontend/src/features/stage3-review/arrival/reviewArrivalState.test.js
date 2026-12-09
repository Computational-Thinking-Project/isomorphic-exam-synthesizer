import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceReviewArrival, createReviewArrivalState, reviewVisibility } from './reviewArrivalState.js';

test('all chrome groups must finish before scene; stale visit events and duplicate completion are ignored', () => {
  let state = createReviewArrivalState('account:A:visit:run', true);
  const send = (type, extra = {}) => { state = advanceReviewArrival(state, { key: state.key, type, ...extra }); };
  assert.equal(advanceReviewArrival(state, { key: 'old', type: 'SETTLE' }), state);
  send('CHROME_DONE', { group: 'header' });
  send('CHROME_DONE', { group: 'header' });
  send('CHROME_DONE', { group: 'index' });
  assert.equal(state.phase, 'chrome');
  assert.equal(reviewVisibility(state).shellsVisible, false);
  send('CHROME_DONE', { group: 'bottom' });
  assert.equal(state.phase, 'scene');
  assert.equal(reviewVisibility(state).shellsVisible, true);
  send('TICK', { time: 2560 });
  assert.equal(reviewVisibility(state).paperReadable, true);
  assert.equal(reviewVisibility(state).mirrorReadable, false);
  send('TICK', { time: 4100 });
  assert.equal(reviewVisibility(state).mirrorReadable, true);
  send('END');
  const done = state;
  send('END');
  assert.equal(state, done);
  assert.equal(state.sceneTime, 4400);
});

test('static entry and cancellation expose both cards immediately', () => {
  assert.equal(reviewVisibility(createReviewArrivalState('direct', false)).mirrorReadable, true);
  const state = advanceReviewArrival(createReviewArrivalState('visit', true), { key: 'visit', type: 'SETTLE', reason: 'keyboard' });
  assert.equal(state.reason, 'keyboard');
  assert.equal(reviewVisibility(state).paperReadable, true);
});
