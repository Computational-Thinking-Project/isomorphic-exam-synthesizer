import { normalizeSearchText } from './schoolHierarchyStore.js';

const BASE_EXAMS = ['Kiểm tra 15 phút', 'Kiểm tra 1 tiết (45 phút)'];
const SEMESTER_1_EXAMS = ['Giữa học kỳ I', 'Cuối học kỳ I'];
const SEMESTER_2_EXAMS = ['Giữa học kỳ II', 'Cuối học kỳ II', 'Thi thử THPT'];

export function parseAcademicYearRange(academicYear) {
  const match = /^([0-9]{4})-([0-9]{4})$/.exec(String(academicYear ?? '').trim());
  if (!match) return null;
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  if (!startYear || endYear !== startYear + 1) return null;
  return { startYear, endYear };
}

export function inferSemesterFromExamType(examType) {
  const norm = normalizeSearchText(examType);
  if (!norm) return null;

  if (
    norm.includes('hoc ky ii')
    || norm.includes('hoc ki ii')
    || norm.includes('ky ii')
    || norm.includes('ki ii')
    || /\bhk\s*(ii|2)\b/.test(norm)
    || /\bhoc k[yi] 2\b/.test(norm)
  ) {
    return '2';
  }

  if (
    norm.includes('hoc ky i')
    || norm.includes('hoc ki i')
    || norm.includes('ky i')
    || norm.includes('ki i')
    || /\bhk\s*(i|1)\b/.test(norm)
    || /\bhoc k[yi] 1\b/.test(norm)
  ) {
    return '1';
  }

  if (norm.includes('thi thu thpt')) {
    return '2';
  }

  return null;
}

export function classifyExamPeriod(examType) {
  const norm = normalizeSearchText(examType);
  if (norm.includes('giua')) return 'midterm';
  if (norm.includes('cuoi')) return 'final';
  return 'general';
}

export function getExamTypePresetsForSemester(semester) {
  const sem = String(semester ?? '').trim();
  if (sem === '1') return [...BASE_EXAMS, ...SEMESTER_1_EXAMS];
  if (sem === '2') return [...BASE_EXAMS, ...SEMESTER_2_EXAMS];
  return [...BASE_EXAMS, ...SEMESTER_1_EXAMS, ...SEMESTER_2_EXAMS];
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

function mapExamTypeToSemester(currentExamType, targetSemester) {
  const trimmed = String(currentExamType ?? '').trim();
  if (!trimmed) return '';

  const inferred = inferSemesterFromExamType(trimmed);
  if (!inferred || inferred === targetSemester) return trimmed;

  const period = classifyExamPeriod(trimmed);
  if (period === 'midterm') {
    return targetSemester === '1' ? 'Giữa học kỳ I' : 'Giữa học kỳ II';
  }
  if (period === 'final') {
    return targetSemester === '1' ? 'Cuối học kỳ I' : 'Cuối học kỳ II';
  }
  return '';
}

export function reconcileOnSemesterChange({
  nextSemester,
  currentExamType,
  currentExamDate,
}) {
  const sem = String(nextSemester ?? '').trim();
  const prevType = String(currentExamType ?? '').trim();
  const prevDate = String(currentExamDate ?? '').trim();

  if (sem !== '1' && sem !== '2') {
    return {
      examType: prevType,
      examDate: prevDate,
      updatedExamType: false,
      clearedExamDate: false,
      notice: '',
    };
  }

  const nextExamType = mapExamTypeToSemester(prevType, sem);
  const updatedExamType = nextExamType !== prevType;

  return {
    examType: nextExamType,
    examDate: prevDate,
    updatedExamType,
    clearedExamDate: false,
    notice: updatedExamType
      ? `Theo Học kỳ ${sem}, hệ thống đã ${
        nextExamType
          ? `đổi loại bài kiểm tra thành "${nextExamType}"`
          : `xóa loại bài kiểm tra "${prevType}" không thuộc Học kỳ ${sem}`
      }.`
      : '',
  };
}

export function validateExamStructureAndSchedule({
  semester,
  examType,
  examDate,
}) {
  const errors = {};
  const sem = String(semester ?? '').trim();
  const trimmedType = String(examType ?? '').trim();
  const trimmedDate = String(examDate ?? '').trim();

  if (sem === '1' || sem === '2') {
    const inferred = inferSemesterFromExamType(trimmedType);
    if (inferred && inferred !== sem) {
      errors.exam_type = `Loại bài kiểm tra "${trimmedType}" không khớp với Học kỳ ${sem}.`;
    }
  }

  if (trimmedDate && !isValidCalendarDate(trimmedDate)) {
    errors.exam_date = 'Nhập ngày hợp lệ theo định dạng năm-tháng-ngày.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
