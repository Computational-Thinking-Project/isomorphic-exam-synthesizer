import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultCloneTitle,
  countExamTitleChars,
  EXAM_TITLE_ERROR,
  MAX_EXAM_TITLE_LENGTH,
  normalizeExamTitle,
  validateExamTitle,
} from './examTitle.js';

test('UI-08: validateExamTitle enforces 1..100 Unicode code points with NFC and trim', () => {
  assert.equal(MAX_EXAM_TITLE_LENGTH, 100);

  for (const invalid of ['', '   ', '\t\n', null, undefined, 'a'.repeat(101), '📚'.repeat(101)]) {
    const res = validateExamTitle(invalid);
    assert.equal(res.valid, false);
    assert.equal(res.error, EXAM_TITLE_ERROR);
  }

  for (const valid of ['A', 'a'.repeat(99), 'a'.repeat(100), '📚'.repeat(100), '  ' + 'a'.repeat(100) + '  ']) {
    const res = validateExamTitle(valid);
    assert.equal(res.valid, true);
    assert.equal(res.error, '');
  }

  // NFC vs NFD equivalence: 'e\u0301' (2 code units) normalizes to 'é' (1 code point)
  const nfd100 = 'e\u0301'.repeat(100);
  const nfc100 = 'é'.repeat(100);
  assert.equal(normalizeExamTitle(nfd100), nfc100);
  assert.equal(countExamTitleChars(nfd100), 100);
  assert.equal(validateExamTitle(nfd100).valid, true);
  assert.equal(validateExamTitle(nfd100 + 'a').valid, false);
});

test('UI-08: buildDefaultCloneTitle keeps default clone title within 100 code points', () => {
  assert.equal(buildDefaultCloneTitle(''), '[Bản sao] Đề mới');
  assert.equal(buildDefaultCloneTitle('Đề 1'), '[Bản sao] Đề 1');

  const exact100 = 'A'.repeat(100);
  const cloned = buildDefaultCloneTitle(exact100);
  assert.equal([...cloned].length, 100);
  assert.equal(cloned.startsWith('[Bản sao] '), true);

  const emoji120 = '📚'.repeat(120);
  const clonedEmoji = buildDefaultCloneTitle(emoji120);
  assert.equal([...clonedEmoji].length, 100);
});
