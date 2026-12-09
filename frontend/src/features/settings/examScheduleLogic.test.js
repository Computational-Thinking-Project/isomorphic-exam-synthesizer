import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatVNDate,
  getExamTypePresetsForSemester,
  inferSemesterFromExamType,
  isValidCalendarDate,
  reconcileOnSemesterChange,
  validateExamStructureAndSchedule,
} from './examScheduleLogic.js';

test('Semester filters exam type presets and distinguishes exam period vs semester', () => {
  const sem1 = getExamTypePresetsForSemester('1');
  const sem2 = getExamTypePresetsForSemester('2');

  assert.equal(sem1.includes('Giữa học kỳ I'), true);
  assert.equal(sem1.includes('Cuối học kỳ I'), true);
  assert.equal(sem1.includes('Giữa học kỳ II'), false);

  assert.equal(sem2.includes('Giữa học kỳ II'), true);
  assert.equal(sem2.includes('Cuối học kỳ II'), true);
  assert.equal(sem2.includes('Giữa học kỳ I'), false);

  assert.equal(inferSemesterFromExamType('Giữa kì I'), '1');
  assert.equal(inferSemesterFromExamType('Cuối học kỳ II'), '2');
  assert.equal(inferSemesterFromExamType('Kiểm tra 15 phút'), null);
});

test('validateExamStructureAndSchedule allows valid calendar dates without arbitrary min/max cutoffs', () => {
  const validDates = [
    '2026-12-09', // 09/12/2026 (reported blocking case)
    '2027-01-16', // 16/01/2027
    '2027-01-15', // one day before the old erroneous 16/01/2027 cutoff
    '2026-12-07', // current date
    '2026-12-31', // end of month / year
    '2027-01-01', // new year boundary
    '2027-02-28', // end of Feb (non-leap)
    '2028-02-29', // leap day
  ];

  for (const examDate of validDates) {
    assert.equal(isValidCalendarDate(examDate), true, `Expected ${examDate} to be valid`);
    assert.equal(
      validateExamStructureAndSchedule({
        semester: '1',
        examType: 'Giữa học kỳ I',
        examDate,
      }).valid,
      true,
      `Expected ${examDate} to pass under HK1`,
    );
    assert.equal(
      validateExamStructureAndSchedule({
        semester: '2',
        examType: 'Kiểm tra 15 phút',
        examDate,
      }).valid,
      true,
      `Expected ${examDate} to pass under HK2`,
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
      examType: 'Giữa học kỳ I',
      examDate: badDate,
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.exam_date);
  }

  // Semester vs exam type conflict still enforced cleanly
  const conflictingSem = validateExamStructureAndSchedule({
    semester: '2',
    examType: 'Giữa học kỳ I',
    examDate: '2026-12-09',
  });
  assert.equal(conflictingSem.valid, false);
  assert.match(conflictingSem.errors.exam_type, /Học kỳ 2/);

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

test('Cascading reconciliation updates semester exam type while preserving selected exam date', () => {
  const switched = reconcileOnSemesterChange({
    nextSemester: '2',
    currentExamType: 'Giữa học kỳ I',
    currentExamDate: '2026-12-09',
  });
  assert.equal(switched.examType, 'Giữa học kỳ II');
  assert.equal(switched.updatedExamType, true);
  assert.equal(switched.examDate, '2026-12-09');
  assert.equal(switched.clearedExamDate, false);
  assert.match(switched.notice, /Học kỳ 2/);
});
