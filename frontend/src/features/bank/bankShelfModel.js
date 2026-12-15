export const BANK_SHELF_PAGE_SIZE = 9;

// Warm Paper Atelier palette for binder spines; Cobalt (#304c9d) is reserved strictly for Primary CTAs.
export const BANK_BINDER_TONES = [
  'terracotta',
  'sage',
  'linen',
  'bronze',
  'burgundy',
  'umber',
  'amber',
  'espresso',
];

const GENERATION_MODE_LABELS = {
  ai_generation: 'Tạo đề tương đương',
  shuffle_only: 'Chỉ xáo trộn',
};

const EXAM_TYPE_BADGES = [
  [/giữa\s*kỳ|giua\s*ky/i, 'GK'],
  [/cuối\s*kỳ|cuoi\s*ky/i, 'CK'],
  [/học\s*kỳ|hoc\s*ky/i, 'HK'],
  [/15\s*phút|15\s*p/i, '15P'],
  [/45\s*phút|45\s*p/i, '45P'],
  [/thi\s*thử|thi\s*thu/i, 'TT'],
  [/kiểm\s*tra|kiem\s*tra/i, 'KT'],
];

/**
 * Deterministic 32-bit FNV-1a hash so the same bank_item_id keeps a consistent spine identity.
 */
function hashBankId(rawId) {
  const input = String(rawId ?? '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function resolveSpineGeometry(versionCount) {
  const normalized = Math.max(1, Number.isFinite(Number(versionCount)) ? Math.trunc(Number(versionCount)) : 1);
  if (normalized === 1) return { widthPx: 38, flexGrow: 1.0 };
  if (normalized === 2) return { widthPx: 42, flexGrow: 1.08 };
  if (normalized === 3) return { widthPx: 46, flexGrow: 1.16 };
  if (normalized === 4) return { widthPx: 51, flexGrow: 1.24 };
  return { widthPx: 56, flexGrow: 1.32 };
}

/**
 * Picks the optical center index so odd/even counts frame the shelf around the Hero book.
 */
export function resolveInitialActiveIndex(items = []) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return Math.floor((items.length - 1) / 2);
}

function resolveSpineBadge(metadata) {
  const grade = metadata?.grade != null ? String(metadata.grade).trim() : '';
  if (grade) {
    return `K${grade}`;
  }

  const examType = metadata?.exam_type != null ? String(metadata.exam_type).trim() : '';
  if (examType) {
    for (const [pattern, shortLabel] of EXAM_TYPE_BADGES) {
      if (pattern.test(examType)) return shortLabel;
    }
    const initials = examType
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((word) => word[0])
      .join('')
      .toUpperCase();
    if (initials) return initials.slice(0, 3);
  }

  return 'ĐỀ';
}

/**
 * Resolves deterministic binder appearance properties from an exam bank item.
 */
export function resolveBinderAppearance(item, index = 0) {
  const seed = item?.bank_item_id || item?.display_name || String(index);
  const hash = hashBankId(seed);
  const tone = BANK_BINDER_TONES[hash % BANK_BINDER_TONES.length];
  const { widthPx, flexGrow } = resolveSpineGeometry(item?.version_count);
  const heightPct = 82 + ((hash >>> 4) % 12);
  const spineBadge = resolveSpineBadge(item?.metadata);
  const spineTitle = String(item?.display_name ?? 'Bộ đề đã lưu').replace(/\s+/g, ' ').trim() || 'Bộ đề đã lưu';

  return {
    tone,
    widthPx,
    flexGrow,
    heightPct,
    spineBadge,
    spineTitle,
  };
}

/**
 * Clamps version count to 0..5 visible mini-paper fan sheets.
 */
export function clampFanSheetCount(versionCount) {
  const numeric = Math.trunc(Number(versionCount) || 0);
  if (numeric <= 0) return 0;
  return Math.min(5, Math.max(1, numeric));
}

/**
 * Produces concise Vietnamese summary chips for active search/filter criteria.
 */
export function summarizeActiveFilters(applied = {}) {
  const chips = [];
  const clean = (val) => String(val ?? '').trim();

  const q = clean(applied.q);
  if (q) chips.push({ key: 'q', label: `Từ khóa: ${q}` });

  const generationMode = clean(applied.generation_mode);
  if (generationMode) {
    chips.push({
      key: 'generation_mode',
      label: `Chế độ: ${GENERATION_MODE_LABELS[generationMode] ?? generationMode}`,
    });
  }

  const school = clean(applied.school);
  if (school) chips.push({ key: 'school', label: `Trường: ${school}` });

  const examType = clean(applied.exam_type);
  if (examType) chips.push({ key: 'exam_type', label: `Loại: ${examType}` });

  const grade = clean(applied.grade);
  if (grade) chips.push({ key: 'grade', label: `Khối ${grade}` });

  const semester = clean(applied.semester);
  if (semester) chips.push({ key: 'semester', label: `Học kỳ ${semester}` });

  const academicYear = clean(applied.academic_year);
  if (academicYear) chips.push({ key: 'academic_year', label: `Năm học ${academicYear}` });

  const durationMinutes = clean(applied.duration_minutes);
  if (durationMinutes) chips.push({ key: 'duration_minutes', label: `${durationMinutes} phút` });

  const examDateFrom = clean(applied.exam_date_from);
  if (examDateFrom) chips.push({ key: 'exam_date_from', label: `Thi từ ${examDateFrom}` });

  const examDateTo = clean(applied.exam_date_to);
  if (examDateTo) chips.push({ key: 'exam_date_to', label: `Thi đến ${examDateTo}` });

  const createdFrom = clean(applied.created_from);
  if (createdFrom) chips.push({ key: 'created_from', label: `Tạo từ ${createdFrom}` });

  const createdTo = clean(applied.created_to);
  if (createdTo) chips.push({ key: 'created_to', label: `Tạo đến ${createdTo}` });

  if (Array.isArray(applied.tags)) {
    const cleanTags = applied.tags.map((tag) => clean(tag)).filter(Boolean);
    if (cleanTags.length > 0) {
      chips.push({ key: 'tags', label: `Thẻ: ${cleanTags.join(', ')}` });
    }
  }

  return chips;
}
