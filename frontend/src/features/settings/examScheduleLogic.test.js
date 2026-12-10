import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatVNDate,
  getExamTypePresetsForSemester,
  inferSemesterFromExamType,
  isValidCalendarDate,
  normalizeLegacyExamType,
  reconcileOnSemesterChange,
  validateExamStructureAndSchedule,
} from './examScheduleLogic.js';

test('Exam type presets omit semester I/II indices and stay identical across semesters', () => {
  const sem1 = getExamTypePresetsForSemester('1');
  const sem2 = getExamTypePresetsForSemester('2');
  const all = getExamTypePresetsForSemester('');

  assert.deepEqual(sem1, all);
  assert.deepEqual(sem2, all);
  assert.equal(all.includes('Giữa kỳ'), true);
  assert.equal(all.includes('Cuối kỳ'), true);
  assert.equal(all.some((label) => /\b(I|II)\b/.test(label)), false);

  assert.equal(normalizeLegacyExamType('Giữa học kỳ I'), 'Giữa kỳ');
  assert.equal(normalizeLegacyExamType('Giữa học kỳ II'), 'Giữa kỳ');
  assert.equal(normalizeLegacyExamType('Cuối học kỳ I'), 'Cuối kỳ');
  assert.equal(normalizeLegacyExamType('Cuối kỳ II'), 'Cuối kỳ');
  assert.equal(normalizeLegacyExamType('Kiểm tra 15 phút'), 'Kiểm tra 15 phút');
  assert.equal(inferSemesterFromExamType('Cuối kỳ'), null);
});

test('validateExamStructureAndSchedule allows Cuối kỳ/Giữa kỳ with any semester and validates calendar dates', () => {
  const validDates = [
    '2026-12-09',
    '2027-01-16',
    '2027-01-15',
    '2026-12-07',
    '2026-12-31',
    '2027-01-01',
    '2027-02-28',
    '2028-02-29',
  ];

  for (const examDate of validDates) {
    assert.equal(isValidCalendarDate(examDate), true, `Expected ${examDate} to be valid`);
    assert.equal(
      validateExamStructureAndSchedule({
        semester: '1',
        examType: 'Cuối kỳ',
        examDate,
      }).valid,
      true,
    );
    assert.equal(
      validateExamStructureAndSchedule({
        semester: '2',
        examType: 'Cuối kỳ',
        examDate,
      }).valid,
      true,
    );
  }

  assert.equal(formatVNDate('2026-12-09'), '09/12/2026');
  assert.equal(formatVNDate('2026-12-31'), '31/12/2026');
  assert.equal(formatVNDate('2027-01-01'), '01/01/2027');
  assert.equal(formatVNDate('2027-02-28'), '28/02/2027');
  assert.equal(formatVNDate('2028-02-29'), '29/02/2028');

  for (const badDate of ['2026-02-30', '2027-02-29', '2026-13-01', '0000-01-01', 'invalid']) {
    assert.equal(isValidCalendarDate(badDate), false, `Expected ${badDate} to be invalid`);
    const res = validateExamStructureAndSchedule({
      semester: '1',
      examType: 'Giữa kỳ',
      examDate: badDate,
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.exam_date);
  }

  // Switching semester never rejects Cuối kỳ / Giữa kỳ or user dates
  assert.equal(
    validateExamStructureAndSchedule({
      semester: '2',
      examType: 'Cuối kỳ I',
      examDate: '2026-12-09',
    }).valid,
    true,
  );

  // Empty fields remain allowed
  assert.equal(
    validateExamStructureAndSchedule({
      semester: '',
      examType: '',
      examDate: '',
    }).valid,
    true,
  );
});

test('Changing semester preserves unindexed exam types and normalizes legacy indexed strings', () => {
  const unchanged = reconcileOnSemesterChange({
    nextSemester: '2',
    currentExamType: 'Cuối kỳ',
    currentExamDate: '2026-12-09',
  });
  assert.equal(unchanged.examType, 'Cuối kỳ');
  assert.equal(unchanged.updatedExamType, false);
  assert.equal(unchanged.examDate, '2026-12-09');
  assert.equal(unchanged.clearedExamDate, false);
  assert.equal(unchanged.notice, '');

  const normalized = reconcileOnSemesterChange({
    nextSemester: '2',
    currentExamType: 'Cuối học kỳ I',
    currentExamDate: '2026-12-09',
  });
  assert.equal(normalized.examType, 'Cuối kỳ');
  assert.equal(normalized.updatedExamType, true);
  assert.equal(normalized.examDate, '2026-12-09');
});
