import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VISIBLE_QUESTIONS, questionCapacity, questionPage } from './questionIndexPagination.js';

test('Short indexes need no arrow space and unmeasured mount caps at five items', () => {
  assert.equal(MAX_VISIBLE_QUESTIONS, 5);
  assert.equal(questionCapacity(372, 5), 5);
  assert.equal(questionCapacity(371, 5), 3);
  assert.equal(questionCapacity(100, 1), 1);
  assert.equal(questionCapacity(0, 1), 1);
  assert.equal(questionCapacity(0, 3), 3);
  assert.equal(questionCapacity(0, 5), 5);
  assert.equal(questionCapacity(0, 20), 5);
  assert.equal(questionCapacity(0, 100), 5);
});

test('Question capacity caps at five even on wide screens and scales down when narrow', () => {
  assert.equal(questionCapacity(480, 6), 5);
  assert.equal(questionCapacity(479, 6), 4);
  const wide40 = questionCapacity(1366, 40);
  const wide100 = questionCapacity(1920, 100);
  const narrow = questionCapacity(310, 40);
  assert.equal(wide40, 5);
  assert.equal(wide100, 5);
  assert.equal(narrow, 2);
  assert.equal(questionPage(4, wide40), 0);
  assert.equal(questionPage(5, wide40), 1);
  assert.equal(questionPage(39, wide40), 7);
  assert.equal(questionPage(99, wide100), 19);
  assert.equal(questionCapacity(200, 41), 1);
  assert.equal(questionPage(-1, narrow), 0);
});
