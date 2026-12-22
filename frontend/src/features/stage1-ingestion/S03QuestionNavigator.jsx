import { questionPositions, questionType } from '../../services/questionTypes.js';

/**
 * 5-column question navigator grid for S03B Review Desk.
 * Supports 1 to 40+ questions with fixed tabular digits, active highlight,
 * and keyboard/screen-reader state announcements.
 */
export default function S03QuestionNavigator({
  questions = [],
  activeQuestionId = null,
  signalsById = null,
  onSelectQuestion,
}) {
  if (!Array.isArray(questions) || questions.length === 0) return null;

  const positions = questionPositions(questions.map((q) => questionType(q.options, q.correct_key)));

  return (
    <nav aria-label="Điều hướng câu hỏi" data-s03-navigator="" className="flex flex-col gap-2 min-h-0">
      <div className="s03-nav-grid source-scrollbar" role="list">
        {questions.map((question, index) => {
          const number = Number.isInteger(question.question_no) ? question.question_no : index + 1;
          const label = positions[index].short ?? String(number).padStart(2, '0');
          const isActive = question.id === activeQuestionId;
          const signal = signalsById?.[question.id] ?? null;
          const toneClass = signal?.missingAnswer
            ? ' is-missing'
            : signal?.hasWarning
              ? ' is-warning'
              : signal?.isEdited
                ? ' is-edited'
                : '';
          const statusSuffix = signal?.missingAnswer
            ? ' — thiếu đáp án'
            : signal?.hasWarning
              ? ' — có cảnh báo'
              : signal?.isEdited
                ? ' — đã chỉnh sửa'
                : '';

          return (
            <button
              key={question.id}
              type="button"
              role="listitem"
              aria-label={`${positions[index].label ?? `Câu ${number}`}${statusSuffix}`}
              aria-current={isActive ? 'true' : undefined}
              data-nav-question-id={question.id}
              onClick={() => onSelectQuestion?.(question.id)}
              className={`s03-nav-tile s03-tabular s03-btn-tactile${isActive ? ' is-active' : ''}${toneClass}`}
            >
              <span>{label}</span>
              {(signal?.missingAnswer || signal?.hasWarning || signal?.isEdited) && (
                <span className="s03-nav-dot" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
