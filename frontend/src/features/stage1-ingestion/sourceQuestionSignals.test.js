import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifySourceQuestion, summarizeSourceSignals } from './sourceQuestionSignals.js';

test('classifySourceQuestion distinguishes missing answers, security warnings, and session edits', () => {
  const edited = new Set(['q3']);
  assert.deepEqual(
    classifySourceQuestion({ id: 'q1', correct_key: 'A', has_missing_answer: false, has_security_warning: false }, edited),
    { missingAnswer: false, hasSecurityWarning: false, hasWarning: false, isEdited: false, needsAttention: false },
  );
  assert.deepEqual(
    classifySourceQuestion({ id: 'q2', correct_key: null, has_missing_answer: true, has_security_warning: false }, edited),
    { missingAnswer: true, hasSecurityWarning: false, hasWarning: true, isEdited: false, needsAttention: true },
  );
  assert.deepEqual(
    classifySourceQuestion({ id: 'q3', correct_key: 'C', has_missing_answer: false, has_security_warning: true }, edited),
    { missingAnswer: false, hasSecurityWarning: true, hasWarning: true, isEdited: true, needsAttention: true },
  );
});

test('summarizeSourceSignals counts attention items and edited items cleanly', () => {
  const summary = summarizeSourceSignals([
    { id: 'q1', correct_key: 'B' },
    { id: 'q2', correct_key: '' },
    { id: 'q3', correct_key: 'D', has_security_warning: true },
  ], ['q1', 'q3']);

  assert.equal(summary.warningCount, 2);
  assert.equal(summary.missingCount, 1);
  assert.equal(summary.editedCount, 2);
  assert.equal(summary.signalsById.q1.isEdited, true);
  assert.equal(summary.signalsById.q2.missingAnswer, true);
  assert.equal(summary.signalsById.q3.hasSecurityWarning, true);
});
