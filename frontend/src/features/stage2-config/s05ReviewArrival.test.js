import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareS05ReviewArrival, takeS05ReviewArrival, consumeS05ReviewArrival } from './s05ReviewArrival.js';
test('review arrival is one-use and rejects direct, POP, wrong session/account and stale state', () => {
  const make = () => prepareS05ReviewArrival('A', 'teacher:1', 'visit');
  assert.equal(takeS05ReviewArrival('A', 'teacher:1', make(), 'REPLACE'), true);
  assert.equal(takeS05ReviewArrival('A', 'teacher:1', { s05ReviewArrival: 'visit' }, 'REPLACE'), false);
  for (const [id, account, nav] of [['B', 'teacher:1', 'REPLACE'], ['A', 'other:1', 'REPLACE'], ['A', 'teacher:1', 'POP']]) {
    assert.equal(takeS05ReviewArrival(id, account, make(), nav), false);
  }
});

test('arrival transfers a lease only for its exact run and token, replacing or rejecting disposes the previous resource', () => {
  let disposed=0,transferred=0;
  const lease={dispose(){disposed++;},transfer(owner){assert.equal(owner,'run2');transferred++;return this;}};
  const old=prepareS05ReviewArrival('A','teacher:1','visit',{runKey:'run1',lease});
  const next=prepareS05ReviewArrival('A','teacher:1','visit',{runKey:'run2',lease});
  assert.equal(disposed,1);
  assert.equal(consumeS05ReviewArrival('A','teacher:1',old,'REPLACE'),null);
  assert.equal(disposed,2);assert.equal(transferred,0);
  const final=prepareS05ReviewArrival('A','teacher:1','visit',{runKey:'run2',lease});
  const arrival=consumeS05ReviewArrival('A','teacher:1',final,'REPLACE');
  assert.equal(arrival.lease,lease);assert.equal(arrival.runKey,'run2');assert.equal(transferred,1);
  assert.equal(consumeS05ReviewArrival('A','teacher:1',next,'REPLACE'),null);
});
