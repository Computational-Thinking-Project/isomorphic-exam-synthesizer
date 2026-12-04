export const S05_TIMING = Object.freeze({ running: 2400, complete: 720, hold: 3000, dots: 400, exit: 220 });
export const S05_MINIMUM_MS = 3 * (S05_TIMING.running + S05_TIMING.complete) + S05_TIMING.hold;
const AI_STEPS = [
  ['Đang phân tích cấu trúc', 'Đã phân tích cấu trúc'],
  ['Đang thế số thử', 'Đã thế số thử'],
  ['Đang đối chiếu đáp án', 'Đã đối chiếu đáp án'],
];
const CLONE_STEPS = [
  ['Đang chuẩn bị đề gốc', 'Đã chuẩn bị đề gốc'],
  ['Đang tạo bản sao', 'Đã tạo bản sao'],
  ['Đang chuẩn bị bản xem', 'Đã chuẩn bị bản xem'],
];

// Presentation time is deliberately independent of server progress and validation.
export function s05PresentationAt(elapsed, mode = 'ai_generation', reduced = false) {
  const time = Math.max(0, elapsed);
  const steps = mode === 'shuffle_only' ? CLONE_STEPS : AI_STEPS;
  const rows = [];
  for (let index = 0; index < steps.length; index++) {
    const start = index * (S05_TIMING.running + S05_TIMING.complete);
    if (time < start) break;
    const complete = time - start >= S05_TIMING.running;
    rows.push({ key: index, complete, text: steps[index][complete ? 1 : 0] });
  }
  if (time >= 9360) rows.push({ key: 3, complete: false, text: mode === 'shuffle_only' ? 'Đang chờ bộ đề sẵn sàng' : 'Đang chuẩn bị các câu đầu tiên' });
  return { rows, holdDone: reduced || time >= S05_MINIMUM_MS, dots: reduced ? '...' : '.'.repeat(1 + Math.floor(time / S05_TIMING.dots) % 3) };
}

export function canLeaveS05({ status, holdDone, visible, detailsOpen, automatic }) {
  return status === 'generated' && holdDone && visible && !detailsOpen && automatic;
}

export function summarizeS05({ progress, questionStatuses = {}, numVersions, totalSourceQuestions, status }) {
  const positive = value => Number.isInteger(value) && value > 0;
  const hasData = Boolean(progress && progress.hasData !== false && (progress.hasData || progress.completedCount != null || progress.percent != null));
  const total = positive(progress?.totalCount) ? progress.totalCount
    : positive(numVersions) && positive(totalSourceQuestions) ? numVersions * totalSourceQuestions : null;
  const completed = hasData ? progress.completedCount ?? null : null;
  const percent = hasData && progress.percent != null ? Math.max(0, Math.min(100, progress.percent)) : null;
  const partial = status === 'partial_generated' || !status && Boolean(progress?.is_partial);
  const failed = new Set();
  const rows = [];
  for (let v = 1; positive(numVersions) && v <= numVersions; v++) {
    let done = 0, missing = 0, terminalSlots = 0;
    for (let q = 1; positive(totalSourceQuestions) && q <= totalSourceQuestions; q++) {
      const item = questionStatuses[`${v}-${q}`];
      if (['done', 'failed', 'missing'].includes(item?.status)) terminalSlots++;
      if (item?.status === 'done' || !item && status === 'generated') done++;
      if (['failed', 'missing'].includes(item?.status)) {
        missing++; failed.add(`Câu ${q} / Mã ${100 + v}`);
      }
    }
    // An absent slot in an incremental map is unknown, even after a partial run.
    const known = positive(totalSourceQuestions) && (terminalSlots === totalSourceQuestions ||
      status === 'generated' || hasData && completed === 0 && done === 0);
    rows.push({ code: 100 + v, done: known || done > 0 ? done : null,
      doneIsLowerBound: !known && done > 0, target: totalSourceQuestions, missing });
  }
  return { hasData, completed, total, percent, rows, failed: [...failed], partial };
}
