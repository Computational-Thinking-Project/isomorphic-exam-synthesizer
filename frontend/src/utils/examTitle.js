export const MAX_EXAM_TITLE_LENGTH = 100;
export const EXAM_TITLE_ERROR = 'Tên bộ đề phải có từ 1 đến 100 ký tự.';

const CLONE_PREFIX = '[Bản sao] ';
const CLONE_FALLBACK = '[Bản sao] Đề mới';

/**
 * Normalize an exam title or management name using Unicode NFC and trim.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeExamTitle(value) {
  return typeof value === 'string' ? value.normalize('NFC').trim() : '';
}

/**
 * Count Unicode code points of a normalized exam title.
 * @param {unknown} value
 * @returns {number}
 */
export function countExamTitleChars(value) {
  return [...normalizeExamTitle(value)].length;
}

/**
 * Validate a new or edited exam title / management name (1..100 Unicode code points).
 * @param {unknown} value
 * @returns {{ valid: boolean, value: string, length: number, error: string }}
 */
export function validateExamTitle(value) {
  const normalized = normalizeExamTitle(value);
  const length = [...normalized].length;
  const valid = length >= 1 && length <= MAX_EXAM_TITLE_LENGTH;
  return {
    valid,
    value: normalized,
    length,
    error: valid ? '' : EXAM_TITLE_ERROR,
  };
}

/**
 * Build a default clone title that never exceeds MAX_EXAM_TITLE_LENGTH code points.
 * @param {unknown} sourceTitle
 * @returns {string}
 */
export function buildDefaultCloneTitle(sourceTitle) {
  const normalized = normalizeExamTitle(sourceTitle);
  if (!normalized) return CLONE_FALLBACK;
  const prefixChars = [...CLONE_PREFIX];
  const sourceChars = [...normalized];
  const maxBaseLength = MAX_EXAM_TITLE_LENGTH - prefixChars.length;
  if (sourceChars.length <= maxBaseLength) {
    return `${CLONE_PREFIX}${normalized}`;
  }
  const truncated = sourceChars.slice(0, maxBaseLength).join('').trimEnd();
  return truncated ? `${CLONE_PREFIX}${truncated}` : CLONE_FALLBACK;
}
