export function normalizeVersions(value) {
  if (value == null || String(value).trim() === '') return 2;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(4, Math.max(1, Math.floor(number))) : 2;
}

export function configSummary(versions, questionCount) {
  const n = normalizeVersions(versions);
  const count = Number(questionCount);
  const questions = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const codes = Array.from({ length: n }, (_, index) => 101 + index);
  return {
    n,
    questions,
    codes,
    total: n * questions,
    range: n === 1 ? 'Mã 101' : `Mã 101 – ${100 + n}`,
  };
}
