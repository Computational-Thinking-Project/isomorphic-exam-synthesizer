import React from 'react';
import { AlertCircle, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { isQuestionFullyApproved, pairKey } from '../../screens/s06ReviewModel.js';

export default function QuestionIndexBar({
  sources,
  activeQNo,
  reviewState,
  onSelectQuestion,
}) {
  const totalQuestions = sources.length;

  function handleTabKeyDown(event, index) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (index + delta + totalQuestions) % totalQuestions;
    onSelectQuestion(sources[nextIdx].number);
  }

  function hasQuestionError(qNo) {
    for (let vIdx = 1; vIdx <= reviewState.numVersions; vIdx += 1) {
      if (reviewState.entries[pairKey(qNo, vIdx)]?.status === 'error') return true;
    }
    return false;
  }

  return (
    <div className="s06-index-bar">
      <div
        role="tablist"
        aria-label="Chọn câu cần đối chiếu"
        className="s06-index-tabs"
      >
        {sources.map((q, index) => {
          const selected = q.number === activeQNo;
          const fullyApproved = isQuestionFullyApproved(reviewState, q.number);
          const hasError = hasQuestionError(q.number);

          return (
            <button
              key={q.id}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelectQuestion(q.number)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className="s06-index-tab"
            >
              <span>Câu {q.number}</span>
              {fullyApproved && (
                <span className="s06-index-status-icon is-approved" aria-label="Đã duyệt đủ mã">
                  <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                </span>
              )}
              {!fullyApproved && hasError && (
                <span className="s06-index-status-icon is-error" aria-label="Có lỗi cần tạo lại">
                  <AlertCircle size={14} strokeWidth={2.2} aria-hidden="true" />
                </span>
              )}
              {selected && <span className="s06-index-marker" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="s06-nav-controls">
        <button
          type="button"
          aria-label="Câu trước"
          disabled={activeQNo <= 1}
          onClick={() => onSelectQuestion(Math.max(1, activeQNo - 1))}
          className="s06-nav-btn"
        >
          <ChevronLeft size={20} strokeWidth={1.85} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Câu tiếp theo"
          disabled={activeQNo >= totalQuestions}
          onClick={() => onSelectQuestion(Math.min(totalQuestions, activeQNo + 1))}
          className="s06-nav-btn"
        >
          <ChevronRight size={20} strokeWidth={1.85} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
