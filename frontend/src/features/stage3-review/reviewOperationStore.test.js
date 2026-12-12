import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewOperationStore, validateReviewResponse } from './reviewOperationStore.js';
test('review operation reload preserves identity and payload without sensitive content', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const store = reviewOperationStore('account', 'session', storage);
  const attempt = { key: '00000000-0000-4000-8000-000000000001', reasons: ['WRONG_ANSWER'] };
  store.write([['candidate', { action: 'reject', attempt, status: 'unknown', qNo: 1, versionIndex: 1, secret: 'excluded' }]]);
  assert.deepEqual(store.read()[0][1].attempt, attempt);
  assert.equal(store.read()[0][1].binding, JSON.stringify(['reject', 'candidate']));
  assert.equal(JSON.stringify(store.read()).includes('excluded'), false);
  assert.deepEqual(reviewOperationStore('other', 'session', storage).read(), []);
  store.write([]); assert.deepEqual(store.read(), []);
});
test('reconciliation only accepts matching mutation response identity', () => {
  assert.equal(validateReviewResponse('reject', 's', 'old', { question_id: 'new', regenerated_from_id: 'old' }), true);
  assert.equal(validateReviewResponse('reject', 's', 'old', { session_id: 's', question_id: 'new', regenerated_from_id: 'old' }), true);
  assert.equal(validateReviewResponse('reject', 's', 'old', { session_id: 'other', question_id: 'new', regenerated_from_id: 'old' }), false);
  assert.equal(validateReviewResponse('reject', 's', 'old', { session_id: '', question_id: 'new', regenerated_from_id: 'old' }), false);
  assert.equal(validateReviewResponse('reject', 's', 'old', { question_id: 'new' }), false);
  assert.equal(validateReviewResponse('accept', 's', 'old', { session_id: 'other', question_id: 'old', status: 'approved', is_current: true }), false);
});

test('action receipts require session identity and accept legacy or replacement Revert candidates', () => {
  for (const action of ['accept', 'revert']) {
    const response = { question_id: 'old', status: 'approved', is_current: true, is_reverted: true };
    assert.equal(validateReviewResponse(action, 's', 'old', response), false);
    assert.equal(validateReviewResponse(action, 's', 'old', { ...response, session_id: '' }), false);
    assert.equal(validateReviewResponse(action, 's', 'old', { ...response, session_id: 'other' }), false);
    assert.equal(validateReviewResponse(action, 's', 'old', { ...response, session_id: 's' }), true);
  }
  assert.equal(validateReviewResponse('revert', 's', 'old', { session_id: 's', question_id: 'replacement', status: 'pending_review', is_current: true, is_reverted: true }), true);
  assert.equal(validateReviewResponse('revert', 's', 'old', { session_id: 's', question_id: 'replacement', is_current: true, is_reverted: true }), false);
  assert.equal(validateReviewResponse('revert', 's', 'old', { session_id: 's', question_id: 'replacement', status: 'regenerating', is_current: true, is_reverted: true }), false);
  assert.equal(validateReviewResponse('revert', 's', 'old', { session_id: 's', question_id: 'replacement', status: '', is_current: true, is_reverted: true }), false);
  assert.equal(validateReviewResponse('revert', 's', 'old', { session_id: 's', question_id: 'replacement', status: null, is_current: true, is_reverted: true }), false);
  assert.equal(validateReviewResponse('accept', 's', 'old', { session_id: 's', question_id: 'replacement', is_current: true, status: 'approved' }), false);
  assert.equal(validateReviewResponse('reject', 's', 'old', { question_id: 'replacement', regenerated_from_id: 'other' }), false);
});
