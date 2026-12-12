import test from 'node:test';
import assert from 'node:assert/strict';
import { questionCapacity, questionPage } from './questionIndexPagination.js';

test('A short index needs no arrow space, even at the exact fit threshold', () => {
  assert.equal(questionCapacity(372, 5), 5);
  assert.equal(questionCapacity(371, 5), 3);
  assert.equal(questionCapacity(100, 1), 1);
  assert.equal(questionCapacity(0, 20), 20);
});

test('Pages reserve controls, keep a partial last group and relocate selection on resize', () => {
  const wide = questionCapacity(1366, 41);
  const narrow = questionCapacity(720, 41);
  assert.equal(wide, 20);
  assert.equal(narrow, 9);
  assert.equal(questionPage(19, wide), 0);
  assert.equal(questionPage(20, wide), 1);
  assert.equal(questionPage(40, wide), 2);
  assert.equal(questionPage(40, narrow), 4);
  assert.equal(questionCapacity(200, 41), 1);
  assert.equal(questionPage(-1, narrow), 0);
});
