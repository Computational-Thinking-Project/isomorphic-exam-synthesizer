import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compactKey, displayKey, normalizeShortAnswer, questionNames, questionPositions, questionType,
} from './questionTypes.js';

const four = ['1', '2', '3', '4'];

test('question type follows from options and key', () => {
  assert.equal(questionType(four, 'B'), 'single_choice');
  assert.equal(questionType({ A: '1', B: '2', C: '3', D: '4' }, 'TFFT'), 'true_false');
  for (const key of ['-0,5', '0,21', '10', '12,2', '1234', '-123']) assert.equal(questionType([], key), 'short_answer', key);
  assert.equal(questionType({}, '5'), 'short_answer');
  for (const key of ['-12,5', '1/3', ',5', '007', '-0', 'A', '', null]) assert.equal(questionType([], key), null, String(key));
  for (const key of ['E', 'TTF', '5', '']) assert.equal(questionType(four, key), null, key);
  assert.equal(questionType(['1', '2', '3'], 'A'), null);
  assert.equal(questionType(null, 'A'), null);
});

test('short answers are normalized but never rounded', () => {
  assert.equal(normalizeShortAnswer(' $-1{,}5$ '), '-1,5');
  assert.equal(normalizeShortAnswer('1.5'), '1,5');
  assert.equal(normalizeShortAnswer('7,349'), '');
});

test('parts restart numbering; plain exams keep one sequence', () => {
  assert.deepEqual(questionPositions(['single_choice', null]).map((p) => [p.number, p.label]), [[1, null], [2, null]]);
  assert.deepEqual(
    questionPositions(['single_choice', 'single_choice', 'true_false', 'short_answer']).map((p) => p.label),
    ['Phần I, câu 1', 'Phần I, câu 2', 'Phần II, câu 1', 'Phần III, câu 1'],
  );
  assert.equal(displayKey('TFFT'), 'a) Đúng, b) Sai, c) Sai, d) Đúng');
  assert.equal(displayKey('-1,5'), '-1,5');
});

test('question names and table keys follow the parts', () => {
  const names = questionNames([
    { question_no: 1, options: ['1', '2', '3', '4'], correct_key: 'A' },
    { question_no: 2, options: { A: 'a', B: 'b', C: 'c', D: 'd' }, correct_key: 'TFFT' },
    { question_no: 3, options: {}, correct_key: '-1,5' },
  ]);
  assert.deepEqual([...names.values()].map((n) => [n.name, n.short, n.part?.numeral]), [
    ['Phần I, câu 1', 'I.1', 'I'], ['Phần II, câu 1', 'II.1', 'II'], ['Phần III, câu 1', 'III.1', 'III'],
  ]);
  assert.equal(questionNames([{ number: 7, options: ['1', '2', '3', '4'], correct_key: 'B' }]).get(7).name, 'Câu 7');
  assert.equal(compactKey('TFFT'), 'Đ S S Đ');
  assert.equal(compactKey('C'), 'C');
});
