import { fitsPartsSheet } from './gradingConfig.js';

export const maxBatchBytes = 256 * 1024;
export const choices = ['A', 'B', 'C', 'D'];
export const markStatuses = {
  BLANK: 'Không tô',
  MULTIPLE_MARKS: 'Tô nhiều',
  AMBIGUOUS: 'Chưa rõ',
  INVALID: 'Không đọc được',
};

export function isValidExamCode(code) {
  return typeof code === 'string' && /^[0-9]{3}$/.test(code) && Number(code) >= 101 && Number(code) <= 999;
}

export function supportsPdfGrading(versions) {
  if (!versions?.length) return false;
  const count = versions[0].question_count;
  const codes = versions.map(({ code }) => code);
  const { parts } = versions[0];
  return Number.isInteger(count) && count >= 1
    && (parts ? fitsPartsSheet(parts) : count <= 20)
    && codes.every((code) => isValidExamCode(code))
    && new Set(codes).size === versions.length
    && versions.every(({ question_count }) => question_count === count);
}

export function parseGradingBatch(text) {
  const batch = JSON.parse(text);
  const validPage = (page) =>
    Number.isInteger(page?.page) && page.page >= 1 && page.page <= 100
    && (page.student_id == null || typeof page.student_id === 'string')
    && (page.exam_code == null || typeof page.exam_code === 'string')
    && Array.isArray(page.answers) && page.answers.length <= 20
    && page.answers.every((answer) =>
      Number.isInteger(answer?.question_no) && answer.question_no >= 1 && answer.question_no <= 20
      && (answer.status === 'SINGLE_MARK'
        ? choices.includes(answer.choice)
        : Object.hasOwn(markStatuses, answer.status) && answer.choice == null));
  if (
    typeof batch?.template_version !== 'string' || !batch.template_version.trim()
    || batch.template_version.length > 64 || !Array.isArray(batch.pages)
    || !batch.pages.length || batch.pages.length > 100 || !batch.pages.every(validPage)
    || new Set(batch.pages.map((page) => page.page)).size !== batch.pages.length
  ) {
    throw new Error('Dữ liệu phiếu không đúng định dạng.');
  }
  return batch;
}

export function gradingResultsByPage(pages, result) {
  if (!Array.isArray(result?.pages) || !pages.length || result.pages.length !== pages.length) return null;
  const expected = new Set(pages.map(({ page }) => page));
  const entries = new Map();
  for (const score of result.pages) {
    if (!expected.delete(score?.page) || !Array.isArray(score.issues)
        || (score.score != null && !(Number.isFinite(score.score) && Array.isArray(score.part_scores)))
        || (score.correct_count !== null && (!Number.isInteger(score.correct_count) || score.correct_count < 0
          || score.issues.length))) return null;
    entries.set(score.page, score);
  }
  return entries;
}

export function gradingCsv(pages, result) {
  if (!result?.can_export) return null;
  const byPage = gradingResultsByPage(pages, result);
  if (!byPage) return null;

  const rows = [];
  const studentIds = new Set();
  for (const { page, student_id } of pages) {
    const score = byPage.get(page);
    if (score.correct_count === null) continue;
    if (typeof student_id !== 'string' || !/^[0-9]+$/.test(student_id)
        || studentIds.has(student_id)) return null;
    studentIds.add(student_id);
    rows.push({ student_id, correct_count: score.correct_count, points: score.score == null ? [] : [...score.part_scores, score.score, score.max_score] });
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a.student_id.localeCompare(b.student_id, 'en'));
  // Old columns keep their place; a multi-part exam only adds columns at the end.
  const multiPart = rows.some(({ points }) => points.length);
  return ['student_id,correct_count' + (multiPart ? ',part1_score,part2_score,part3_score,score,max_score' : ''),
    ...rows.map(({ student_id, correct_count, points }) => [student_id, correct_count, ...points].join(',')),
    '',
  ].join('\r\n');
}
