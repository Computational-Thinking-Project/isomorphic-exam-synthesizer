import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareS05ReviewArrival, takeS05ReviewArrival } from './s05ReviewArrival.js';
test('review arrival is one-use and rejects direct, POP, wrong session/account and stale state', () => {
  const make = () => prepareS05ReviewArrival('A', 'teacher:1', 'visit');
  assert.equal(takeS05ReviewArrival('A', 'teacher:1', make(), 'REPLACE'), true);
  assert.equal(takeS05ReviewArrival('A', 'teacher:1', { s05ReviewArrival: 'visit' }, 'REPLACE'), false);
  for (const [id, account, nav] of [['B', 'teacher:1', 'REPLACE'], ['A', 'other:1', 'REPLACE'], ['A', 'teacher:1', 'POP']]) {
    assert.equal(takeS05ReviewArrival(id, account, make(), nav), false);
  }
});
