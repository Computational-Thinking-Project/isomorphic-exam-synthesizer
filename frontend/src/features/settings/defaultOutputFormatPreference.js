const KEY_PREFIX = 'exam-mirror.settings.default-output-format.v1:';

export const SYSTEM_DEFAULT_OUTPUT_FORMAT = 'pdf';

export const SUPPORTED_OUTPUT_FORMATS = [
  {
    id: 'pdf',
    label: 'PDF',
    ext: '.pdf',
    badge: 'Phổ biến',
    summary: 'In ấn & phát đề chuẩn, hỗ trợ phiếu tô OMR.',
  },
  {
    id: 'tex',
    label: 'LaTeX',
    ext: '.tex',
    badge: 'Mã nguồn',
    summary: 'Mã nguồn XeLaTeX để tùy chỉnh công thức chuyên sâu.',
  },
  {
    id: 'md',
    label: 'Markdown',
    ext: '.md',
    badge: 'Nhẹ',
    summary: 'Văn bản gọn nhẹ, tiện sao chép và lưu trữ nhanh.',
  },
];

const SUPPORTED_IDS = new Set(SUPPORTED_OUTPUT_FORMATS.map((item) => item.id));

export function readDefaultOutputFormat(userId) {
  if (!userId) return null;

  try {
    const value = window.localStorage.getItem(KEY_PREFIX + userId);
    return SUPPORTED_IDS.has(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeDefaultOutputFormat(userId, value) {
  if (!userId || !SUPPORTED_IDS.has(value)) return false;

  try {
    window.localStorage.setItem(KEY_PREFIX + userId, value);
    return true;
  } catch {
    return false;
  }
}
