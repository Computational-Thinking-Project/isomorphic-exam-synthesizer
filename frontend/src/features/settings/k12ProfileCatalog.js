const LOCAL_CLASS_PREFIX = 'exam-mirror.settings.local-class.v1:';
const CUSTOM_OPTIONS_PREFIX = 'exam-mirror.settings.custom-options.v1:';

export const ALL_SCHOOL_PRESETS = [
  'THPT Chuyên Lê Hồng Phong',
  'THPT Nguyễn Thượng Hiền',
  'THPT Gia Định',
  'THPT Bùi Thị Xuân',
  'THCS Nguyễn Du',
  'THCS Colette',
  'THCS Lê Quý Đôn',
  'Tiểu học Nguyễn Bỉnh Khiêm',
  'Tiểu học Lê Ngọc Hân',
  'Tiểu học Đinh Tiên Hoàng',
];

export const ALL_GRADE_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: String(idx + 1),
  label: `Khối ${idx + 1}`,
}));

export const EXAM_TYPE_PRESETS = [
  'Kiểm tra 15 phút',
  'Kiểm tra 1 tiết (45 phút)',
  'Giữa học kỳ I',
  'Cuối học kỳ I',
  'Giữa học kỳ II',
  'Cuối học kỳ II',
  'Thi thử THPT',
];

export const ACADEMIC_YEAR_PRESETS = ['2025-2026', '2026-2027', '2027-2028'];

export const DURATION_PRESETS = [15, 45, 60, 90];

export function getClassPresetsForGrade(gradeValue) {
  const trimmed = String(gradeValue ?? '').trim();
  if (/^(?:[1-9]|1[0-2])$/.test(trimmed)) {
    const g = Number(trimmed);
    if (g >= 10) {
      return [`${g}A1`, `${g}A2`, `${g}A3`, `${g}B1`, `${g}C1`, `${g} Chuyên Toán`];
    }
    return [`${g}A1`, `${g}A2`, `${g}A3`, `${g}B1`, `${g}C1`];
  }
  return ['10A1', '11A1', '12A1', '12A2'];
}

export function normalizeSearchText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function readLocalClassPreference(userId) {
  if (!userId) return '';

  try {
    return window.localStorage.getItem(LOCAL_CLASS_PREFIX + userId) ?? '';
  } catch {
    return '';
  }
}

export function writeLocalClassPreference(userId, value) {
  if (!userId) return false;
  const normalized = typeof value === 'string' ? value.trim() : '';

  try {
    if (!normalized) {
      window.localStorage.removeItem?.(LOCAL_CLASS_PREFIX + userId);
    } else {
      window.localStorage.setItem(LOCAL_CLASS_PREFIX + userId, normalized);
    }
    return true;
  } catch {
    return false;
  }
}

export function readCustomOptions(userId, fieldKey) {
  if (!userId || !fieldKey) return [];

  try {
    const raw = window.localStorage.getItem(`${CUSTOM_OPTIONS_PREFIX}${userId}:${fieldKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function addCustomOption(userId, fieldKey, optionValue) {
  const trimmed = typeof optionValue === 'string' ? optionValue.trim() : '';
  if (!userId || !fieldKey || !trimmed) return [];

  const existing = readCustomOptions(userId, fieldKey);
  if (existing.some((item) => normalizeSearchText(item) === normalizeSearchText(trimmed))) {
    return existing;
  }
  const next = [trimmed, ...existing].slice(0, 20);
  try {
    window.localStorage.setItem(`${CUSTOM_OPTIONS_PREFIX}${userId}:${fieldKey}`, JSON.stringify(next));
  } catch {
    // Ignore storage denial for optional custom tag cache.
  }
  return next;
}
