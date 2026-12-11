export const S05_TIMING = Object.freeze({ running: 2400, complete: 720, hold: 3000, dots: 400, exit: 220 });
export const S05_MINIMUM_MS = 3 * (S05_TIMING.running + S05_TIMING.complete) + S05_TIMING.hold;
const AI_STEPS = [
  'Phân tích cấu trúc đề gốc',
  'Tạo câu hỏi tương tự',
  'Chuẩn bị nội dung để duyệt',
];
const CLONE_STEPS = [
  'Chuẩn bị đề gốc',
  'Tạo các bản sao',
  'Chuẩn bị bản xem',
];

// Presentation time is deliberately independent of server progress and validation.
export function s05PresentationAt(elapsed, mode = 'ai_generation', reduced = false) {
  const time = Math.max(0, elapsed);
  const steps = mode === 'shuffle_only' ? CLONE_STEPS : AI_STEPS;
  const stepDuration = S05_TIMING.running + S05_TIMING.complete;
  let activeRow;
  if (time >= steps.length * stepDuration) {
    activeRow = {
      key: steps.length,
      settled: false,
      text: mode === 'shuffle_only' ? 'Đang chuẩn bị bộ đề…' : 'Đang hoàn thiện bộ đề…',
    };
  } else {
    const index = Math.floor(time / stepDuration);
    const settled = time - index * stepDuration >= S05_TIMING.running;
    activeRow = { key: index, settled, text: steps[index] };
  }
  return { rows: [activeRow], holdDone: reduced || time >= S05_MINIMUM_MS, dots: reduced ? '...' : '.'.repeat(1 + Math.floor(time / S05_TIMING.dots) % 3) };
}

export function canLeaveS05({ status, holdDone, visible, detailsOpen, automatic, earlyReviewReady = false }) {
  if (['generating', 'generated'].includes(status) && earlyReviewReady) return visible;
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
