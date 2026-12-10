import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findSchoolByName,
  getAllowedGradesForSchool,
  getClassesForSchoolAndGrade,
  inferLevelsFromSchoolName,
  isClassMatchingGrade,
  loadSchoolHierarchy,
  reconcileOnGradeChange,
  reconcileOnSchoolChange,
  registerClassInRegistry,
  saveSchoolHierarchy,
  upsertSchoolInRegistry,
  validateSchoolGradeClass,
} from './schoolHierarchyStore.js';

function withMemoryStorage(t, initial = {}) {
  const store = new Map(Object.entries(initial));
  globalThis.window = {
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };
  t.after(() => { delete globalThis.window; });
  return store;
}

test('School levels strictly restrict allowed grades and cross-level schools', () => {
  const registry = loadSchoolHierarchy('');
  const thpt = findSchoolByName(registry, 'THPT Chuyên Lê Hồng Phong');
  const thcs = findSchoolByName(registry, 'THCS Nguyễn Du');
  const tieuHoc = findSchoolByName(registry, 'Tiểu học Nguyễn Bỉnh Khiêm');
  const lienCap = findSchoolByName(registry, 'Trường Liên cấp THCS & THPT Lê Quý Đôn');

  assert.deepEqual(getAllowedGradesForSchool(thpt), [10, 11, 12]);
  assert.deepEqual(getAllowedGradesForSchool(thcs), [6, 7, 8, 9]);
  assert.deepEqual(getAllowedGradesForSchool(tieuHoc), [1, 2, 3, 4, 5]);
  assert.deepEqual(getAllowedGradesForSchool(lienCap), [6, 7, 8, 9, 10, 11, 12]);

  assert.deepEqual(inferLevelsFromSchoolName('Trường Liên cấp THCS - THPT Á Châu'), ['thcs', 'thpt']);
  assert.deepEqual(inferLevelsFromSchoolName('THCS A'), ['thcs']);
});

test('validateSchoolGradeClass accepts valid School → Grade → Class and rejects invalid combos', () => {
  const registry = loadSchoolHierarchy('');

  assert.equal(
    validateSchoolGradeClass({
      schoolName: 'THCS Nguyễn Du',
      gradeValue: '8',
      className: '8A1',
      registry,
    }).valid,
    true,
  );

  assert.equal(
    validateSchoolGradeClass({
      schoolName: 'THPT Chuyên Lê Hồng Phong',
      gradeValue: '12',
      className: '12 Chuyên Toán',
      registry,
    }).valid,
    true,
  );

  // Invalid: THCS + Khối 2 + Lớp 10A1
  const thcsGrade2 = validateSchoolGradeClass({
    schoolName: 'THCS Nguyễn Du',
    gradeValue: '2',
    className: '10A1',
    registry,
  });
  assert.equal(thcsGrade2.valid, false);
  assert.match(thcsGrade2.errors.grade, /THCS/);

  // Invalid: THCS + Khối 8 + Lớp 10A1
  const wrongClass = validateSchoolGradeClass({
    schoolName: 'THCS Nguyễn Du',
    gradeValue: '8',
    className: '10A1',
    registry,
  });
  assert.equal(wrongClass.valid, false);
  assert.match(wrongClass.errors.local_class, /Khối 8/);

  // Prefix trap: Khối 1 must reject 12A1
  assert.equal(isClassMatchingGrade('12A1', '1'), false);
  assert.equal(isClassMatchingGrade('1A2', '1'), true);
  assert.equal(isClassMatchingGrade('10A1', '10'), true);

  // Invalid: edited grade with no school selected
  const noSchool = validateSchoolGradeClass({
    schoolName: '',
    gradeValue: '8',
    className: '',
    registry,
    editedFields: ['grade'],
  });
  assert.equal(noSchool.valid, false);
  assert.match(noSchool.errors.grade, /Chọn Trường học/i);
});

test('Cascading reconciliation clears incompatible grade & class when school or grade changes', () => {
  const registry = loadSchoolHierarchy('');
  const thcs = findSchoolByName(registry, 'THCS Nguyễn Du');
  const thptOther = findSchoolByName(registry, 'THPT Nguyễn Thượng Hiền');

  // Switching THPT -> THCS clears Khối 12 and 12 Chuyên Toán
  const switchToThcs = reconcileOnSchoolChange({
    nextSchool: thcs,
    currentGrade: '12',
    currentClass: '12 Chuyên Toán',
  });
  assert.deepEqual(switchToThcs, {
    grade: '',
    className: '',
    clearedGrade: true,
    clearedClass: true,
  });

  // Switching THPT A -> THPT B keeps Khối 12 (allowed in B) but clears class not belonging to B
  const switchToOtherThpt = reconcileOnSchoolChange({
    nextSchool: thptOther,
    currentGrade: '12',
    currentClass: '12 Chuyên Toán',
  });
  assert.deepEqual(switchToOtherThpt, {
    grade: '12',
    className: '',
    clearedGrade: false,
    clearedClass: true,
  });

  // Clearing school clears both
  assert.deepEqual(
    reconcileOnSchoolChange({ nextSchool: null, currentGrade: '8', currentClass: '8A1' }),
    { grade: '', className: '', clearedGrade: true, clearedClass: true },
  );

  // Switching grade 8 -> 7 clears 8A1
  assert.deepEqual(
    reconcileOnGradeChange({ school: thcs, nextGrade: '7', currentClass: '8A1' }),
    { className: '', clearedClass: true },
  );
});

test('Creating custom schools & classes persists cleanly and migrates legacy storage without data loss', (t) => {
  withMemoryStorage(t, {
    'exam-mirror.settings.custom-options.v1:teacher-legacy:school': JSON.stringify(['THCS Ánh Dương']),
    'exam-mirror.settings.local-class.v1:teacher-legacy': '8A5',
  });

  // Non-destructive legacy migration
  const migrated = loadSchoolHierarchy('teacher-legacy');
  const legacySchool = findSchoolByName(migrated, 'THCS Ánh Dương');
  assert.ok(legacySchool);
  assert.deepEqual(legacySchool.levels, ['thcs']);
  assert.equal(migrated.selectedClass, '8A5');

  // Create new multi-level custom school and grade-specific class
  const { registry: regWithSchool, school: newSchool } = upsertSchoolInRegistry(migrated, {
    name: 'Trường Hòa Bình',
    levels: ['tieu_hoc', 'thcs'],
  });
  assert.deepEqual(getAllowedGradesForSchool(newSchool), [1, 2, 3, 4, 5, 6, 7, 8, 9]);

  // Adding invalid class (10A1 into Tiểu học/THCS grade 2 or grade 10) fails silently without mutating
  const rejectedClass = registerClassInRegistry(regWithSchool, {
    schoolName: 'Trường Hòa Bình',
    gradeValue: '2',
    className: '10A1',
  });
  assert.equal(rejectedClass.added, false);

  // Adding valid class 2A1 into grade 2 succeeds and persists
  const addedClass = registerClassInRegistry(regWithSchool, {
    schoolName: 'Trường Hòa Bình',
    gradeValue: '2',
    className: '2A1',
  });
  assert.equal(addedClass.added, true);
  saveSchoolHierarchy('teacher-legacy', addedClass.registry);

  const reloaded = loadSchoolHierarchy('teacher-legacy');
  const savedSchool = findSchoolByName(reloaded, 'Trường Hòa Bình');
  assert.deepEqual(getClassesForSchoolAndGrade(savedSchool, '2'), ['2A1']);
});
