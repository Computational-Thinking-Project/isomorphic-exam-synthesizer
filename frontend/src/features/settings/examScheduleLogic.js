import { normalizeSearchText } from './schoolHierarchyStore.js';

export { EXAM_TYPE_PRESETS as STANDARD_EXAM_TYPES } from './k12ProfileCatalog.js';
import { EXAM_TYPE_PRESETS as STANDARD_EXAM_TYPES } from './k12ProfileCatalog.js';

export function parseAcademicYearRange(academicYear) {
  const match = /^([0-9]{4})-([0-9]{4})$/.exec(String(academicYear ?? '').trim());
  if (!match) return null;
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  if (!startYear || endYear !== startYear + 1) return null;
  return { startYear, endYear };
}

export function normalizeLegacyExamType(examType) {
  const trimmed = typeof examType === 'string' ? examType.normalize('NFC').trim() : '';
  if (!trimmed) return '';
  const norm = normalizeSearchText(trimmed);

  if (/^(?:kiem\s+tra\s+)?giua\s+(?:hoc\s+)?k[yi]\s+(?:i+|1|2)$/.test(norm)) {
    return 'Giữa kỳ';
  }
  if (/^(?:kiem\s+tra\s+)?cuoi\s+(?:hoc\s+)?k[yi]\s+(?:i+|1|2)$/.test(norm)) {
    return 'Cuối kỳ';
  }
  return trimmed;
}

export function inferSemesterFromExamType() {
  return null;
}

export function classifyExamPeriod(examType) {
  const norm = normalizeSearchText(examType);
  if (norm.includes('giua')) return 'midterm';
  if (norm.includes('cuoi')) return 'final';
  return 'general';
}

export function getExamTypePresetsForSemester() {
  return [...STANDARD_EXAM_TYPES];
}

export function formatVNDate(isoDate) {
  const parts = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(String(isoDate ?? '').trim());
  if (!parts) return String(isoDate ?? '');
  return `${parts[3]}/${parts[2]}/${parts[1]}`;
}

export function isValidCalendarDate(isoDate) {
  const trimmed = String(isoDate ?? '').trim();
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(trimmed);
  if (!match || trimmed.startsWith('0000')) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    Number.isFinite(utc.getTime())
    && utc.getUTCFullYear() === year
    && utc.getUTCMonth() + 1 === month
    && utc.getUTCDate() === day
  );
}

export function reconcileOnSemesterChange({
  currentExamType,
  currentExamDate,
}) {
  const prevType = String(currentExamType ?? '').trim();
  const prevDate = String(currentExamDate ?? '').trim();
  const normalizedType = normalizeLegacyExamType(prevType);
  const updatedExamType = normalizedType !== prevType;

  return {
    examType: normalizedType,
    examDate: prevDate,
    updatedExamType,
    clearedExamDate: false,
    notice: updatedExamType
      ? `Đã chuẩn hóa loại bài kiểm tra thành "${normalizedType}".`
      : '',
  };
}

export function validateExamStructureAndSchedule({
  examDate,
}) {
  const errors = {};
  const trimmedDate = String(examDate ?? '').trim();

  if (trimmedDate && !isValidCalendarDate(trimmedDate)) {
    errors.exam_date = 'Nhập ngày hợp lệ theo định dạng năm-tháng-ngày.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
