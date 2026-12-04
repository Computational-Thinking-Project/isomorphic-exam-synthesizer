export const METADATA_FIELDS = [
  { key: 'school', label: 'Trường học' },
  { key: 'subject', label: 'Môn học' },
  { key: 'exam_type', label: 'Loại bài kiểm tra' },
  { key: 'grade', label: 'Khối lớp', type: 'number', min: 1, max: 12 },
  { key: 'semester', label: 'Học kỳ', type: 'number', min: 1, max: 2 },
  { key: 'academic_year', label: 'Năm học', placeholder: '2026-2027' },
  { key: 'exam_date', label: 'Ngày thi', type: 'date' },
  { key: 'duration_minutes', label: 'Thời gian làm bài (phút)', type: 'number', min: 1, max: Number.MAX_SAFE_INTEGER },
];

export const emptyDraft = () => Object.fromEntries(METADATA_FIELDS.map(({ key }) => [key, '']));
export const hasLegacyDuration = (data) => typeof data?.duration_minutes === 'number' && data.duration_minutes > Number.MAX_SAFE_INTEGER;
export const toDraft = (data) => Object.fromEntries(METADATA_FIELDS.map(({ key }) => [key,
  data[key] === null || (key === 'duration_minutes' && hasLegacyDuration(data)) ? '' : String(data[key])]));

export function parseDraft(draft) {
  const data = {}, errors = {};
  for (const field of METADATA_FIELDS) {
    const value = draft[field.key].normalize('NFC').trim();
    data[field.key] = value || null;
    if (!value) continue;
    if (field.type === 'number') {
      const number = Number(value);
      if (!/^[0-9]+$/.test(value) || !Number.isSafeInteger(number) || number < field.min || (field.max && number > field.max)) {
        errors[field.key] = `Nhập số nguyên ${field.max ? `từ ${field.min} đến ${field.max}` : 'lớn hơn 0'}.`;
      } else data[field.key] = number;
    } else if (field.key === 'academic_year') {
      const parts = /^([0-9]{4})-([0-9]{4})$/.exec(value);
      if (!parts || Number(parts[1]) === 0 || Number(parts[2]) !== Number(parts[1]) + 1) errors[field.key] = 'Nhập hai năm liên tiếp, ví dụ 2026-2027.';
    } else if (field.type === 'date') {
      const date = new Date(`${value}T00:00:00Z`);
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000') || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) errors[field.key] = 'Nhập ngày hợp lệ theo định dạng năm-tháng-ngày.';
    }
  }
  return { data, errors };
}

export function readMetadata(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid settings response');
  for (const field of METADATA_FIELDS) {
    const value = data[field.key];
    if (field.key === 'duration_minutes' && hasLegacyDuration(data)) continue;
    if (value !== null && (field.type === 'number' ? !Number.isSafeInteger(value) : typeof value !== 'string')) throw new Error('Invalid settings response');
  }
  const parsed = parseDraft(toDraft(data));
  if (Object.keys(parsed.errors).length) throw new Error('Invalid settings response');
  // Keep the legacy value only as a marker; never present it as an exact editable number.
  return hasLegacyDuration(data) ? { ...parsed.data, duration_minutes: data.duration_minutes } : parsed.data;
}

export function changedFields(draft, baseline, editedFields = []) {
  const { data, errors } = parseDraft(draft);
  if (hasLegacyDuration(baseline) && draft.duration_minutes === '' && !editedFields.includes('duration_minutes')) {
    data.duration_minutes = baseline.duration_minutes;
  }
  return { errors, patch: Object.fromEntries(METADATA_FIELDS.filter(({ key }) => data[key] !== baseline[key]).map(({ key }) => [key, data[key]])) };
}
