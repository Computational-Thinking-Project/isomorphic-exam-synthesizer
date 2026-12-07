import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { METADATA_FIELDS, changedFields, hasLegacyDuration } from './examMetadata.js';
import { createMetadataController } from './metadataController.js';
import { useAuthStore } from '../auth/authStore.js';
import CreatableCombobox from './CreatableCombobox.jsx';
import {
  ACADEMIC_YEAR_PRESETS,
  addCustomOption,
  readCustomOptions,
} from './k12ProfileCatalog.js';
import {
  getExamTypePresetsForSemester,
  inferSemesterFromExamType,
  isValidCalendarDate,
  reconcileOnSemesterChange,
  validateExamStructureAndSchedule,
} from './examScheduleLogic.js';
import {
  EDUCATION_LEVELS,
  findSchoolByName,
  formatLevelsSummary,
  getAllowedGradesForSchool,
  getClassesForSchoolAndGrade,
  inferLevelsFromSchoolName,
  isClassMatchingGrade,
  isGradeAllowedForSchool,
  loadSchoolHierarchy,
  normalizeSearchText,
  reconcileOnGradeChange,
  reconcileOnSchoolChange,
  registerClassInRegistry,
  resolveSchoolConstraint,
  saveSchoolHierarchy,
  upsertSchoolInRegistry,
  validateSchoolGradeClass,
  writeSelectedClass,
} from './schoolHierarchyStore.js';

const FIELD_BY_KEY = Object.fromEntries(METADATA_FIELDS.map((field) => [field.key, field]));

const SEMESTER_OPTIONS = [
  { value: '1', label: 'Học kỳ 1' },
  { value: '2', label: 'Học kỳ 2' },
];

const ALL_FALLBACK_GRADE_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: String(idx + 1),
  label: `Khối ${idx + 1}`,
}));

function mergeUniqueOptions(customList, presetList) {
  const seen = new Set();
  const merged = [];
  for (const item of customList) {
    const norm = normalizeSearchText(item);
    if (!item || seen.has(norm)) continue;
    seen.add(norm);
    merged.push({ value: item, label: item, custom: true });
  }
  for (const item of presetList) {
    const value = typeof item === 'string' ? item : item.value;
    const label = typeof item === 'string' ? item : item.label;
    const norm = normalizeSearchText(value);
    if (!value || seen.has(norm)) continue;
    seen.add(norm);
    merged.push({ value, label, custom: false });
  }
  return merged;
}

export default function ExamMetadataForm({
  client,
  accountId,
  sessionVersion,
  onSummaryChange,
  onDirtyChange,
}) {
  const [controller] = useState(() => createMetadataController({
    client,
    isCurrent: () => {
      const auth = useAuthStore.getState();
      return (
        auth.status === 'authenticated'
        && auth.user?.id === accountId
        && auth.sessionVersion === sessionVersion
      );
    },
  }));

  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useEffect(() => {
    void controller.load();
    return () => controller.cancel();
  }, [controller]);

  const [hierarchy, setHierarchy] = useState(() => loadSchoolHierarchy(accountId));
  const [rawLocalClass, setRawLocalClass] = useState(() => hierarchy.selectedClass ?? '');
  const [classTouched, setClassTouched] = useState(false);
  const [pendingNewSchool, setPendingNewSchool] = useState(null);
  const [hierarchyErrors, setHierarchyErrors] = useState({});
  const [scheduleErrors, setScheduleErrors] = useState({});
  const [reconcileNotice, setReconcileNotice] = useState('');
  const [scheduleNotice, setScheduleNotice] = useState('');
  const [submitAlert, setSubmitAlert] = useState('');

  const [customOptions, setCustomOptions] = useState(() => ({
    exam_type: readCustomOptions(accountId, 'exam_type'),
    academic_year: readCustomOptions(accountId, 'academic_year'),
  }));

  const busy = state.phase !== 'ready';
  const dirty = state.baseline
    && Object.keys(changedFields(state.draft, state.baseline, state.editedFields).patch).length > 0;
  const legacyDuration = hasLegacyDuration(state.baseline);

  const trimmedSchool = state.draft.school.trim();
  const hasSchool = Boolean(trimmedSchool);
  const activeSchool = useMemo(
    () => resolveSchoolConstraint(hierarchy, state.draft.school),
    [hierarchy, state.draft.school],
  );

  const allowedGrades = useMemo(
    () => (activeSchool ? getAllowedGradesForSchool(activeSchool) : []),
    [activeSchool],
  );

  const hasValidGrade = Boolean(
    hasSchool
    && !pendingNewSchool
    && state.draft.grade.trim()
    && (!activeSchool || isGradeAllowedForSchool(state.draft.grade, activeSchool)),
  );

  // Prevent stale incompatible localStorage class from appearing alongside a loaded baseline.
  const localClass = useMemo(() => {
    if (!rawLocalClass) return '';
    if (classTouched) return rawLocalClass;
    if (!hasValidGrade || !isClassMatchingGrade(rawLocalClass, state.draft.grade)) return '';
    if (activeSchool && !activeSchool.inferred) {
      const registeredClasses = getClassesForSchoolAndGrade(activeSchool, state.draft.grade);
      if (
        registeredClasses.length > 0
        && !registeredClasses.some((cls) => normalizeSearchText(cls) === normalizeSearchText(rawLocalClass))
      ) {
        return '';
      }
    }
    return rawLocalClass;
  }, [activeSchool, classTouched, hasValidGrade, rawLocalClass, state.draft.grade]);

  function setLocalClass(nextClass) {
    setClassTouched(true);
    setRawLocalClass(nextClass);
  }

  useEffect(() => {
    onSummaryChange?.({
      grade: state.draft.grade,
      localClass,
      school: state.draft.school,
    });
  }, [state.draft.grade, localClass, state.draft.school, onSummaryChange]);

  useEffect(() => {
    onDirtyChange?.(Boolean(dirty));
  }, [dirty, onDirtyChange]);

  const schoolOptions = useMemo(() => (
    Object.values(hierarchy.schools ?? {}).map((school) => ({
      value: school.name,
      label: school.name,
      custom: Boolean(school.custom),
      meta: formatLevelsSummary(school.levels),
    }))
  ), [hierarchy.schools]);

  const gradeOptions = useMemo(() => {
    if (!hasSchool || pendingNewSchool) return [];
    if (allowedGrades.length > 0) {
      return allowedGrades.map((gradeNum) => ({
        value: String(gradeNum),
        label: `Khối ${gradeNum}`,
        meta: activeSchool?.levels?.length
          ? activeSchool.levels.map((lvl) => EDUCATION_LEVELS.find((e) => e.id === lvl)?.label).filter(Boolean).join(', ')
          : '',
      }));
    }
    return ALL_FALLBACK_GRADE_OPTIONS;
  }, [activeSchool, allowedGrades, hasSchool, pendingNewSchool]);

  const classOptions = useMemo(() => {
    if (!hasSchool || !hasValidGrade || !activeSchool) return [];
    return getClassesForSchoolAndGrade(activeSchool, state.draft.grade).map((cls) => ({
      value: cls,
      label: cls,
    }));
  }, [activeSchool, hasSchool, hasValidGrade, state.draft.grade]);

  const examTypeOptions = useMemo(() => {
    const sem = state.draft.semester.trim();
    const compatibleCustom = customOptions.exam_type.filter((item) => {
      if (sem !== '1' && sem !== '2') return true;
      const inferred = inferSemesterFromExamType(item);
      return !inferred || inferred === sem;
    });
    return mergeUniqueOptions(compatibleCustom, getExamTypePresetsForSemester(sem));
  }, [customOptions.exam_type, state.draft.semester]);

  const academicYearOptions = useMemo(
    () => mergeUniqueOptions(customOptions.academic_year, ACADEMIC_YEAR_PRESETS),
    [customOptions.academic_year],
  );

  function handleCreateMetadataOption(fieldKey, value) {
    const updated = addCustomOption(accountId, fieldKey, value);
    setCustomOptions((prev) => ({ ...prev, [fieldKey]: updated }));
  }

  function applySchoolReconciliation(nextSchoolObj, nextSchoolName) {
    const result = reconcileOnSchoolChange({
      nextSchool: nextSchoolObj,
      currentGrade: state.draft.grade,
      currentClass: localClass,
    });

    const resetParts = [];
    if (result.clearedGrade && state.draft.grade !== '') {
      controller.edit('grade', '');
      resetParts.push('Khối lớp');
    }
    if (result.clearedClass || localClass !== result.className) {
      setLocalClass(result.className);
      const nextStore = writeSelectedClass(accountId, hierarchy, result.className);
      setHierarchy(nextStore);
      if (result.clearedClass) resetParts.push('Lớp học');
    }

    setHierarchyErrors({});
    setSubmitAlert('');
    if (resetParts.length > 0 && nextSchoolObj) {
      setReconcileNotice(
        `Đã tự động xóa ${resetParts.join(' và ')} cũ vì không phù hợp với ${nextSchoolName} (${formatLevelsSummary(nextSchoolObj.levels)}).`,
      );
    } else {
      setReconcileNotice('');
    }
  }

  function handleSelectSchool(entry) {
    setPendingNewSchool(null);
    controller.edit('school', entry.value);
    const nextSchoolObj = resolveSchoolConstraint(hierarchy, entry.value);
    applySchoolReconciliation(nextSchoolObj, entry.value);
  }

  function handleClearSchool() {
    setPendingNewSchool(null);
    controller.edit('school', '');
    if (state.draft.grade !== '') {
      controller.edit('grade', '');
    }
    setLocalClass('');
    setHierarchy(writeSelectedClass(accountId, hierarchy, ''));
    setHierarchyErrors({});
    setSubmitAlert('');
    setReconcileNotice('Đã xóa Trường học cùng Khối lớp và Lớp học phụ thuộc.');
  }

  function handleSchoolInputChange(nextValue) {
    const wasRegistered = Boolean(findSchoolByName(hierarchy, state.draft.school));
    controller.edit('school', nextValue);
    setHierarchyErrors((prev) => ({ ...prev, school: undefined }));
    setSubmitAlert('');
    setReconcileNotice('');

    if (pendingNewSchool && normalizeSearchText(nextValue) !== normalizeSearchText(pendingNewSchool.name)) {
      setPendingNewSchool(null);
    }

    if (!nextValue.trim() && wasRegistered) {
      if (state.draft.grade !== '') controller.edit('grade', '');
      setLocalClass('');
      setHierarchy(writeSelectedClass(accountId, hierarchy, ''));
      return;
    }

    const matched = resolveSchoolConstraint(hierarchy, nextValue);
    if (matched) {
      applySchoolReconciliation(matched, matched.name);
    }
  }

  function handleRequestCreateSchool(newSchoolName) {
    const trimmed = String(newSchoolName ?? '').trim();
    if (!trimmed) return;
    const inferred = inferLevelsFromSchoolName(trimmed);
    setPendingNewSchool({
      name: trimmed,
      levels: inferred,
      previousSchool: state.draft.school,
    });
    controller.edit('school', trimmed);
    setHierarchyErrors({});
    setSubmitAlert('');
    setReconcileNotice('');
  }

  function togglePendingLevel(levelId) {
    setPendingNewSchool((prev) => {
      if (!prev) return prev;
      const exists = prev.levels.includes(levelId);
      const nextLevels = exists
        ? prev.levels.filter((id) => id !== levelId)
        : [...prev.levels, levelId];
      return { ...prev, levels: nextLevels };
    });
    setHierarchyErrors((prev) => ({ ...prev, school: undefined }));
    setSubmitAlert('');
  }

  function confirmCreateSchool() {
    if (!pendingNewSchool || pendingNewSchool.levels.length === 0) return;

    const { registry: nextRegistry, school: createdSchool } = upsertSchoolInRegistry(hierarchy, {
      name: pendingNewSchool.name,
      levels: pendingNewSchool.levels,
    });
    if (!createdSchool) return;

    const result = reconcileOnSchoolChange({
      nextSchool: createdSchool,
      currentGrade: state.draft.grade,
      currentClass: localClass,
    });

    if (result.clearedGrade && state.draft.grade !== '') {
      controller.edit('grade', '');
    }

    let finalRegistry = nextRegistry;
    if (result.clearedClass || localClass !== result.className) {
      setLocalClass(result.className);
      finalRegistry = writeSelectedClass(accountId, nextRegistry, result.className);
    } else {
      saveSchoolHierarchy(accountId, nextRegistry);
    }

    setHierarchy(finalRegistry);
    setPendingNewSchool(null);
    setHierarchyErrors({});
    setSubmitAlert('');
    setReconcileNotice(
      result.clearedGrade || result.clearedClass
        ? `Đã thêm "${createdSchool.name}" (${formatLevelsSummary(createdSchool.levels)}) và xóa Khối/Lớp cũ không phù hợp.`
        : `Đã thêm "${createdSchool.name}" (${formatLevelsSummary(createdSchool.levels)}).`,
    );
  }

  function cancelCreateSchool() {
    if (!pendingNewSchool) return;
    const prevSchool = pendingNewSchool.previousSchool ?? '';
    setPendingNewSchool(null);
    controller.edit('school', prevSchool);
    setHierarchyErrors({});
    setSubmitAlert('');
  }

  function handleGradeChange(nextGrade) {
    controller.edit('grade', nextGrade);
    setSubmitAlert('');

    const trimmedGrade = String(nextGrade ?? '').trim();
    if (trimmedGrade && activeSchool && !isGradeAllowedForSchool(trimmedGrade, activeSchool)) {
      setHierarchyErrors((prev) => ({
        ...prev,
        grade: `Khối ${trimmedGrade} không thuộc cấp học của ${activeSchool.name} (${formatLevelsSummary(activeSchool.levels)}).`,
      }));
    } else {
      setHierarchyErrors((prev) => ({ ...prev, grade: undefined, local_class: undefined }));
    }

    const result = reconcileOnGradeChange({
      school: activeSchool,
      nextGrade: trimmedGrade,
      currentClass: localClass,
    });
    if (result.clearedClass || localClass !== result.className) {
      setLocalClass(result.className);
      setHierarchy(writeSelectedClass(accountId, hierarchy, result.className));
      if (result.clearedClass) {
        setReconcileNotice(`Đã xóa lớp cũ vì không thuộc Khối ${trimmedGrade || 'mới'}.`);
      }
    } else {
      setReconcileNotice('');
    }
  }

  function validateCandidateClass(candidateClass) {
    if (!hasValidGrade) {
      return 'Vui lòng chọn Trường học và Khối lớp hợp lệ trước khi tạo lớp mới.';
    }
    if (!isClassMatchingGrade(candidateClass, state.draft.grade)) {
      return `Lớp "${candidateClass}" không thuộc Khối ${state.draft.grade}. Tên lớp phải bắt đầu bằng số ${state.draft.grade} (ví dụ: ${state.draft.grade}A1).`;
    }
    return '';
  }

  function handleLocalClassChange(nextClass) {
    setLocalClass(nextClass);
    setSubmitAlert('');
    setReconcileNotice('');

    const trimmed = String(nextClass ?? '').trim();
    if (!trimmed) {
      setHierarchyErrors((prev) => ({ ...prev, local_class: undefined }));
      setHierarchy(writeSelectedClass(accountId, hierarchy, ''));
      return;
    }

    if (!isClassMatchingGrade(trimmed, state.draft.grade)) {
      setHierarchyErrors((prev) => ({
        ...prev,
        local_class: `Lớp "${trimmed}" không thuộc Khối ${state.draft.grade}. Tên lớp phải bắt đầu bằng số ${state.draft.grade} (ví dụ: ${state.draft.grade}A1).`,
      }));
      return;
    }

    setHierarchyErrors((prev) => ({ ...prev, local_class: undefined }));
    setHierarchy(writeSelectedClass(accountId, hierarchy, trimmed));
  }

  function handleCreateLocalClass(newClassName) {
    const trimmed = String(newClassName ?? '').trim();
    if (!trimmed || !hasValidGrade || !isClassMatchingGrade(trimmed, state.draft.grade)) {
      setHierarchyErrors((prev) => ({
        ...prev,
        local_class: `Lớp "${trimmed}" không thuộc Khối ${state.draft.grade}.`,
      }));
      return;
    }

    const { registry: updatedRegistry } = registerClassInRegistry(hierarchy, {
      schoolName: state.draft.school,
      gradeValue: state.draft.grade,
      className: trimmed,
    });
    const finalStore = writeSelectedClass(accountId, updatedRegistry, trimmed);
    setHierarchy(finalStore);
    setLocalClass(trimmed);
    setHierarchyErrors((prev) => ({ ...prev, local_class: undefined }));
    setReconcileNotice('');
  }

  function handleSemesterChange(nextSem) {
    controller.edit('semester', nextSem);
    setSubmitAlert('');

    const trimmedSem = String(nextSem ?? '').trim();
    const res = reconcileOnSemesterChange({
      nextSemester: trimmedSem,
      currentExamType: state.draft.exam_type,
      currentExamDate: state.draft.exam_date,
    });

    if (res.updatedExamType) {
      controller.edit('exam_type', res.examType);
    }

    setScheduleErrors((prev) => ({ ...prev, exam_type: undefined }));
    setScheduleNotice(res.notice);
  }

  function handleAcademicYearChange(nextYear) {
    controller.edit('academic_year', nextYear);
    setSubmitAlert('');
    setScheduleNotice('');
  }

  function validateCandidateExamType(candidateType) {
    const sem = state.draft.semester.trim();
    const inferred = inferSemesterFromExamType(candidateType);
    if ((sem === '1' || sem === '2') && inferred && inferred !== sem) {
      return `Loại bài kiểm tra "${candidateType}" không thuộc Học kỳ ${sem}.`;
    }
    return '';
  }

  function handleExamTypeChange(nextType) {
    controller.edit('exam_type', nextType);
    setSubmitAlert('');

    const sem = state.draft.semester.trim();
    const inferred = inferSemesterFromExamType(nextType);
    if ((sem === '1' || sem === '2') && inferred && inferred !== sem) {
      setScheduleErrors((prev) => ({
        ...prev,
        exam_type: `Loại bài kiểm tra "${nextType}" không khớp với Học kỳ ${sem}.`,
      }));
      setScheduleNotice('');
      return;
    }

    setScheduleErrors((prev) => ({ ...prev, exam_type: undefined }));
    setScheduleNotice('');
  }

  function handleExamDateChange(nextDate) {
    controller.edit('exam_date', nextDate);
    setSubmitAlert('');
    setScheduleNotice('');

    const trimmedDate = String(nextDate ?? '').trim();
    if (trimmedDate && !isValidCalendarDate(trimmedDate)) {
      setScheduleErrors((prev) => ({
        ...prev,
        exam_date: 'Nhập ngày hợp lệ theo định dạng năm-tháng-ngày.',
      }));
    } else {
      setScheduleErrors((prev) => ({ ...prev, exam_date: undefined }));
    }
  }

  function handleSubmit(event) {
    event.preventDefault();

    if (pendingNewSchool) {
      setSubmitAlert(`Vui lòng chọn cấp học và xác nhận tạo "${pendingNewSchool.name}" trước khi lưu.`);
      setHierarchyErrors((prev) => ({
        ...prev,
        school: 'Cần xác nhận cấp học cho trường mới.',
      }));
      return;
    }

    const schoolValidation = validateSchoolGradeClass({
      schoolName: state.draft.school,
      gradeValue: state.draft.grade,
      className: localClass,
      registry: hierarchy,
      editedFields: state.editedFields,
      baselineSchool: state.baseline?.school,
    });

    const scheduleValidation = validateExamStructureAndSchedule({
      semester: state.draft.semester,
      examType: state.draft.exam_type,
      examDate: state.draft.exam_date,
    });

    if (!schoolValidation.valid || !scheduleValidation.valid) {
      setHierarchyErrors(schoolValidation.errors);
      setScheduleErrors(scheduleValidation.errors);
      setSubmitAlert('Thông tin học vụ hoặc lịch kiểm tra chưa hợp lệ. Vui lòng kiểm tra các mục được đánh dấu.');
      return;
    }

    setHierarchyErrors({});
    setScheduleErrors({});
    setSubmitAlert('');

    if (localClass.trim() && trimmedSchool && state.draft.grade.trim()) {
      const registered = registerClassInRegistry(hierarchy, {
        schoolName: state.draft.school,
        gradeValue: state.draft.grade,
        className: localClass,
      });
      if (registered.added) {
        setHierarchy(writeSelectedClass(accountId, registered.registry, localClass));
      }
    }

    void controller.save();
  }

  function getFieldDescribedBy(fieldKey) {
    return [
      fieldKey === 'exam_date' ? 'metadata-exam_date-hint' : '',
      fieldKey === 'duration_minutes' && legacyDuration ? 'metadata-duration-legacy' : '',
      state.errors[fieldKey] ? `metadata-${fieldKey}-error` : '',
      hierarchyErrors[fieldKey] ? `metadata-${fieldKey}-hierarchy-error` : '',
      scheduleErrors[fieldKey] ? `metadata-${fieldKey}-schedule-error` : '',
    ].filter(Boolean).join(' ') || undefined;
  }

  const schoolMeta = FIELD_BY_KEY.school;
  const gradeMeta = FIELD_BY_KEY.grade;
  const examTypeMeta = FIELD_BY_KEY.exam_type;
  const academicYearMeta = FIELD_BY_KEY.academic_year;
  const semesterMeta = FIELD_BY_KEY.semester;
  const examDateMeta = FIELD_BY_KEY.exam_date;
  const durationMeta = FIELD_BY_KEY.duration_minutes;

  const schoolError = state.errors.school || hierarchyErrors.school || '';
  const gradeError = state.errors.grade || hierarchyErrors.grade || '';
  const classError = hierarchyErrors.local_class || '';
  const examTypeError = state.errors.exam_type || scheduleErrors.exam_type || '';
  const examDateError = state.errors.exam_date || scheduleErrors.exam_date || '';
  const hasBlockingErrors = Boolean(
    Object.values(hierarchyErrors).some(Boolean)
    || Object.values(scheduleErrors).some(Boolean),
  );

  return (
    <section aria-labelledby="settings-metadata-heading" className="ws-crop-marks pt-4">
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[210px_minmax(0,1fr)] xl:gap-9">
        <div className="xl:sticky xl:top-24 xl:self-start">
          <span aria-hidden="true" className="ws-chapter-numeral">01</span>
          <p className="mt-1 text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
            Phần 1 · Thông tin trường học
          </p>
          <h2 id="settings-metadata-heading" className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1d1813]">
            Mặc định cho đề mới
          </h2>
          <div className="mt-3">
            <span className="ws-scope-pill ws-scope-pill--account">Đồng bộ tài khoản</span>
          </div>
          <p id="settings-metadata-hint" className="mt-3 text-sm leading-relaxed text-[#5b5145]">
            Thông tin lưu trên tài khoản, dùng khi nhập đề mới. Không thay đổi các lượt đã có; dùng lại đề sẽ giữ thông tin nguồn. Có thể để trống từng trường.
          </p>

          {state.phase === 'ready' && (
            <div className="mt-5">
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
                  dirty
                    ? 'border-[#c8832b]/45 bg-[#fff6e7] text-[#9a5b13]'
                    : 'border-[#b7d8c1] bg-[#eaf5ed] text-[#255c3b]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${dirty ? 'bg-[#c8832b]' : 'bg-[#255c3b]'}`}
                />
                {dirty ? 'Có thay đổi chưa lưu' : 'Đã đồng bộ trên tài khoản'}
              </span>
            </div>
          )}

          {state.phase === 'loading' && (
            <p role="status" className="mt-4 text-sm font-medium text-[#5b5145]">
              Đang tải thông tin đề mặc định…
            </p>
          )}
        </div>

        <div className="ws-paper-sheet p-5 sm:p-8">
          <form
            id="settings-exam-metadata"
            onSubmit={handleSubmit}
            aria-describedby="settings-metadata-hint"
          >
            <fieldset disabled={busy} className="space-y-7">
              <legend className="sr-only">Thông tin trường học và cấu hình đề mặc định</legend>

              {/* Cluster 1: Trường học -> Khối lớp -> Lớp học */}
              <div id="profile-school" data-profile-section="true" className="scroll-mt-28">
                <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                    Thông tin trường học &amp; Lớp
                  </p>
                  {activeSchool?.levels?.length > 0 && !pendingNewSchool && (
                    <span className="text-xs font-medium text-[#5b5145]">
                      {formatLevelsSummary(activeSchool.levels)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <CreatableCombobox
                      id="metadata-school"
                      name="school"
                      label={schoolMeta.label}
                      value={state.draft.school}
                      onChange={handleSchoolInputChange}
                      onSelectOption={handleSelectSchool}
                      onClear={handleClearSchool}
                      options={schoolOptions}
                      creatable
                      placeholder="Chọn trường hoặc gõ tên trường mới…"
                      disabled={busy}
                      error={schoolError}
                      ariaInvalid={Boolean(schoolError)}
                      ariaDescribedBy={getFieldDescribedBy('school')}
                      onCreateOption={handleRequestCreateSchool}
                    />
                    {state.errors.school && (
                      <p id="metadata-school-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.school}
                      </p>
                    )}
                    {hierarchyErrors.school && (
                      <p id="metadata-school-hierarchy-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {hierarchyErrors.school}
                      </p>
                    )}

                    {pendingNewSchool && (
                      <div
                        data-testid="new-school-level-picker"
                        className="mt-3 rounded-xl border border-[#c8832b]/40 bg-[#fbf2e1] p-4"
                      >
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#9a5b13]">
                          Xác định cấp học cho &ldquo;{pendingNewSchool.name}&rdquo;
                        </p>
                        <p className="mt-1 text-xs text-[#5b5145]">
                          Chọn một hoặc nhiều cấp học được trường hỗ trợ để giới hạn danh sách Khối lớp hợp lệ.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {EDUCATION_LEVELS.map((lvl) => {
                            const active = pendingNewSchool.levels.includes(lvl.id);
                            return (
                              <button
                                key={lvl.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => togglePendingLevel(lvl.id)}
                                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  active
                                    ? 'border-[#3d291a] bg-[#3d291a] text-[#fbf7ee]'
                                    : 'border-[#8c5828]/30 bg-[#fbf7ee] text-[#3d291a] hover:bg-[#efe8d9]'
                                }`}
                              >
                                {lvl.label} ({lvl.rangeLabel})
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={cancelCreateSchool}
                            className="rounded-full border border-[#8c5828]/30 bg-[#fbf7ee] px-3 py-1.5 text-xs font-semibold text-[#5b5145] hover:bg-[#efe8d9]"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={pendingNewSchool.levels.length === 0}
                            onClick={confirmCreateSchool}
                            className="rounded-full border border-[#3d291a] bg-[#3d291a] px-3.5 py-1.5 text-xs font-semibold text-[#fbf7ee] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Xác nhận tạo trường
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {reconcileNotice && (
                    <p
                      role="status"
                      data-testid="hierarchy-reconcile-notice"
                      className="sm:col-span-2 rounded-xl border border-[#c8832b]/35 bg-[#fff6e7] px-3.5 py-2 text-xs font-medium text-[#9a5b13]"
                    >
                      {reconcileNotice}
                    </p>
                  )}

                  <div>
                    <CreatableCombobox
                      id="metadata-grade"
                      name="grade"
                      label={gradeMeta.label}
                      value={state.draft.grade}
                      onChange={handleGradeChange}
                      onSelectOption={(entry) => handleGradeChange(entry.value)}
                      onClear={() => handleGradeChange('')}
                      options={gradeOptions}
                      creatable={false}
                      placeholder={
                        !hasSchool
                          ? 'Chọn Trường học trước…'
                          : pendingNewSchool
                            ? 'Xác nhận cấp học trường mới…'
                            : 'Chọn khối phù hợp…'
                      }
                      disabled={busy || !hasSchool || Boolean(pendingNewSchool)}
                      error={gradeError}
                      ariaInvalid={Boolean(gradeError)}
                      ariaDescribedBy={getFieldDescribedBy('grade')}
                      inputType="number"
                      inputAttributes={{ min: gradeMeta.min, max: gradeMeta.max, step: 1 }}
                    />
                    {state.errors.grade && (
                      <p id="metadata-grade-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.grade}
                      </p>
                    )}
                    {hierarchyErrors.grade && (
                      <p id="metadata-grade-hierarchy-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {hierarchyErrors.grade}
                      </p>
                    )}
                  </div>

                  <div>
                    <CreatableCombobox
                      id="profile-local-class"
                      name="local_class"
                      label="Lớp học"
                      badgeLabel="Lưu trình duyệt"
                      value={localClass}
                      onChange={handleLocalClassChange}
                      onSelectOption={(entry) => handleLocalClassChange(entry.value)}
                      onClear={() => handleLocalClassChange('')}
                      options={classOptions}
                      creatable
                      validateCreate={validateCandidateClass}
                      placeholder={
                        !hasValidGrade
                          ? 'Chọn Trường và Khối trước…'
                          : `Chọn hoặc tạo lớp Khối ${state.draft.grade}…`
                      }
                      disabled={busy || !hasSchool || !hasValidGrade}
                      error={classError}
                      ariaInvalid={Boolean(classError)}
                      onCreateOption={handleCreateLocalClass}
                    />
                    {classError && (
                      <p id="profile-local-class-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {classError}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Cluster 2: Cấu trúc đề */}
              <div id="profile-exam-structure" data-profile-section="true" className="scroll-mt-28 border-t border-[#8c5828]/15 pt-6">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                    Cấu trúc đề
                  </p>
                  <span className="text-xs text-[#5b5145]">
                    Học kỳ là gốc xác định loại bài kiểm tra phù hợp
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                  <div>
                    <CreatableCombobox
                      id="metadata-semester"
                      name="semester"
                      label={semesterMeta.label}
                      value={state.draft.semester}
                      onChange={handleSemesterChange}
                      onSelectOption={(entry) => handleSemesterChange(entry.value)}
                      onClear={() => handleSemesterChange('')}
                      options={SEMESTER_OPTIONS}
                      creatable={false}
                      placeholder="Chọn học kỳ (1 hoặc 2)…"
                      disabled={busy}
                      error={state.errors.semester}
                      ariaInvalid={Boolean(state.errors.semester)}
                      ariaDescribedBy={getFieldDescribedBy('semester')}
                      inputType="number"
                      inputAttributes={{ min: semesterMeta.min, max: semesterMeta.max, step: 1 }}
                    />
                    {state.errors.semester && (
                      <p id="metadata-semester-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.semester}
                      </p>
                    )}
                  </div>

                  <div>
                    <CreatableCombobox
                      id="metadata-academic_year"
                      name="academic_year"
                      label={academicYearMeta.label}
                      value={state.draft.academic_year}
                      onChange={handleAcademicYearChange}
                      onSelectOption={(entry) => handleAcademicYearChange(entry.value)}
                      onClear={() => handleAcademicYearChange('')}
                      options={academicYearOptions}
                      creatable
                      placeholder={academicYearMeta.placeholder || '2026-2027'}
                      disabled={busy}
                      error={state.errors.academic_year}
                      ariaInvalid={Boolean(state.errors.academic_year)}
                      ariaDescribedBy={getFieldDescribedBy('academic_year')}
                      onCreateOption={(value) => handleCreateMetadataOption('academic_year', value)}
                    />
                    {state.errors.academic_year && (
                      <p id="metadata-academic_year-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.academic_year}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <CreatableCombobox
                      id="metadata-exam_type"
                      name="exam_type"
                      label={examTypeMeta.label}
                      value={state.draft.exam_type}
                      onChange={handleExamTypeChange}
                      onSelectOption={(entry) => handleExamTypeChange(entry.value)}
                      onClear={() => handleExamTypeChange('')}
                      options={examTypeOptions}
                      creatable
                      validateCreate={validateCandidateExamType}
                      placeholder={
                        state.draft.semester.trim()
                          ? `Chọn loại đề thuộc Học kỳ ${state.draft.semester.trim()}…`
                          : 'Chọn loại bài kiểm tra…'
                      }
                      disabled={busy}
                      error={examTypeError}
                      ariaInvalid={Boolean(examTypeError)}
                      ariaDescribedBy={getFieldDescribedBy('exam_type')}
                      onCreateOption={(value) => handleCreateMetadataOption('exam_type', value)}
                    />
                    {state.errors.exam_type && (
                      <p id="metadata-exam_type-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.exam_type}
                      </p>
                    )}
                    {scheduleErrors.exam_type && (
                      <p id="metadata-exam_type-schedule-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {scheduleErrors.exam_type}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Cluster 3: Lịch kiểm tra */}
              <div id="profile-exam-schedule" data-profile-section="true" className="scroll-mt-28 border-t border-[#8c5828]/15 pt-6">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                    Lịch kiểm tra
                  </p>
                  <span className="text-xs text-[#5b5145]">
                    Ngày thi dự kiến và thời lượng làm bài mặc định
                  </span>
                </div>

                {scheduleNotice && (
                  <p
                    role="status"
                    data-testid="schedule-reconcile-notice"
                    className="mb-4 rounded-xl border border-[#c8832b]/35 bg-[#fff6e7] px-3.5 py-2 text-xs font-medium text-[#9a5b13]"
                  >
                    {scheduleNotice}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="metadata-exam_date" className="block text-sm font-semibold text-[#1d1813]">
                      {examDateMeta.label}
                    </label>
                    <input
                      id="metadata-exam_date"
                      name="exam_date"
                      type="date"
                      value={state.draft.exam_date}
                      onChange={(event) => handleExamDateChange(event.target.value)}
                      aria-invalid={Boolean(examDateError)}
                      aria-describedby={getFieldDescribedBy('exam_date')}
                      className={`ws-input mt-2 block min-w-0 disabled:bg-[#efe8d9]/70 disabled:text-[#5b5145] ${
                        examDateError ? '!border-[#a32b32] !bg-[#fff8f8]' : ''
                      }`}
                    />
                    <p id="metadata-exam_date-hint" className="mt-1.5 text-xs leading-relaxed text-[#5b5145]">
                      {state.draft.exam_date
                        ? `Ngày đã chọn: ${state.draft.exam_date.split('-').reverse().join('/')} (ngày/tháng/năm).`
                        : 'Chưa chọn ngày.'}
                    </p>
                    {state.errors.exam_date && (
                      <p id="metadata-exam_date-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.exam_date}
                      </p>
                    )}
                    {scheduleErrors.exam_date && (
                      <p id="metadata-exam_date-schedule-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {scheduleErrors.exam_date}
                      </p>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="metadata-duration_minutes" className="block text-sm font-semibold text-[#1d1813]">
                      {durationMeta.label}
                    </label>
                    <input
                      id="metadata-duration_minutes"
                      name="duration_minutes"
                      type="number"
                      min={durationMeta.min}
                      max={durationMeta.max}
                      step={1}
                      value={state.draft.duration_minutes}
                      onChange={(event) => controller.edit('duration_minutes', event.target.value)}
                      aria-invalid={Boolean(state.errors.duration_minutes)}
                      aria-describedby={getFieldDescribedBy('duration_minutes')}
                      className={`ws-input mt-2 block min-w-0 disabled:bg-[#efe8d9]/70 disabled:text-[#5b5145] ${
                        state.errors.duration_minutes ? '!border-[#a32b32] !bg-[#fff8f8]' : ''
                      }`}
                    />
                    {state.errors.duration_minutes && (
                      <p id="metadata-duration_minutes-error" className="mt-1.5 text-xs font-semibold text-[#a32b32]">
                        {state.errors.duration_minutes}
                      </p>
                    )}
                    {legacyDuration && (
                      <div id="metadata-duration-legacy" className="mt-2 rounded-lg border border-[#a32b32]/25 bg-[#fff1f2] p-2.5 text-xs leading-relaxed text-[#a32b32]">
                        <p>Thời lượng cũ vượt giới hạn an toàn. Ô trống không có nghĩa là đã xóa; giá trị trên server được giữ khi bạn chỉ sửa trường khác. Nhập lại từ 1 đến 9007199254740991 phút hoặc chọn xóa.</p>
                        <button type="button" className="mt-1 font-semibold underline" onClick={() => controller.edit('duration_minutes', '')}>
                          Xóa thời lượng cũ khi lưu
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </fieldset>

            {submitAlert && (
              <p
                role="alert"
                className="mt-6 rounded-xl border border-[#a32b32]/25 bg-[#fff1f2] px-4 py-3 text-sm font-medium text-[#a32b32]"
              >
                {submitAlert}
              </p>
            )}

            {state.message && (
              <p
                role={state.failed ? 'alert' : 'status'}
                className={`mt-6 rounded-xl border px-4 py-3 text-sm font-medium ${
                  state.failed
                    ? 'border-[#a32b32]/25 bg-[#fff1f2] text-[#a32b32]'
                    : 'border-[#b7d8c1] bg-[#eaf5ed] text-[#255c3b]'
                }`}
              >
                {state.message}
              </p>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-end gap-3 border-t border-[#8c5828]/20 pt-5">
              {['error', 'uncertain'].includes(state.phase) && (
                <button
                  type="button"
                  onClick={() => void controller.load()}
                  className="ws-pill-btn"
                >
                  {state.phase === 'uncertain' ? 'Đọc lại dữ liệu server' : 'Thử tải lại'}
                </button>
              )}
              <button
                type="submit"
                disabled={busy || (!dirty && !hasBlockingErrors && !pendingNewSchool)}
                className="ws-pill-btn ws-pill-btn--primary"
              >
                {state.phase === 'saving' ? 'Đang lưu…' : 'Lưu thông tin đề mặc định'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
