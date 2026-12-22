import assert from 'node:assert/strict';
import test from 'node:test';

import { officialStructure, structureError } from '../../services/questionTypes.js';

const counts = (single_choice, true_false, short_answer) => ({ single_choice, true_false, short_answer });

test('the official mathematics structure and custom counts are accepted', () => {
  assert.deepEqual(officialStructure, counts(12, 4, 6));
  for (const value of [officialStructure, counts(24, 8, 6), counts(20, 0, 0), counts(0, 0, 1)]) {
    assert.equal(structureError(value), '');
  }
});

test('counts beyond the answer sheet are explained', () => {
  assert.match(structureError(counts(25, 4, 6)), /Phần I nhận từ 0 đến 24/);
  assert.match(structureError(counts(12, 4, 7)), /Phần III nhận từ 0 đến 6/);
  assert.match(structureError(counts(Number.NaN, 4, 6)), /Phần I /);
  assert.match(structureError(counts(0, 0, 0)), /ít nhất một câu/);
  assert.match(structureError(counts(21, 0, 0)), /tối đa 20 câu/);
});
