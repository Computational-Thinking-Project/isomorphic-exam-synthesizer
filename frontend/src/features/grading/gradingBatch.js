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
  return Number.isInteger(count) && count >= 1 && count <= 20
    && codes.every((code) => isValidExamCode(code))
    && new Set(codes).size === versions.length
    && versions.every(({ question_count }) => question_count === count);
}

export function pdfPageIssues(page, versions) {
  const issues = [];
  if (!/^[0-9]{6}$/.test(page.student_id ?? '')) {
    issues.push('Số báo danh phải gồm đúng 6 chữ số.');
  }
  if (!isValidExamCode(page.exam_code) || !versions.some(({ code }) => code === page.exam_code)) {
    issues.push('Mã đề phải gồm 3 chữ số từ 101 đến 999 và thuộc lượt này.');
  }
  if (page.answers.some(({ status }) => status === 'INVALID' || status === 'AMBIGUOUS')) {
    issues.push('Đối chiếu ảnh để sửa ô chưa rõ hoặc scan lại.');
  }
  return issues;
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

export function gradingCsv(pages, result) {
  if (!result?.can_export || !pages.length || result.pages.length !== pages.length) return null;
  const scores = new Map(result.pages.map(({ page, correct_count }) => [page, correct_count]));
  if (pages.some(({ page, student_id }) =>
    typeof student_id !== 'string' || !/^[0-9]+$/.test(student_id)
    || !Number.isInteger(scores.get(page)))) return null;
  const rows = [...pages].sort((a, b) => a.student_id.localeCompare(b.student_id, 'en'));
  return ['student_id,correct_count',
    ...rows.map(({ page, student_id }) => `${student_id},${scores.get(page)}`),
    '',
  ].join('\r\n');
}
