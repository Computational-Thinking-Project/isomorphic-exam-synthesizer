import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import SourceTemplateDownloads from './SourceTemplateDownloads.jsx';
import MathRenderer from '../../components/MathRenderer.jsx';
import TrueFalseStatements from '../../components/TrueFalseStatements.jsx';
import { hasAnswer, questionPositions, questionType } from '../../services/questionTypes.js';
import { SOURCE_OPTION_KEYS, sourceQuestionOptions } from './sourceQuestionOptions.js';
import { questionTypesEnabled } from '../../services/questionTypes.js';

const VALID_OPTION_KEYS = SOURCE_OPTION_KEYS;

/**
 * Read-only preview of saved source questions and answers (hides canonical Blueprint metadata).
 */
export default function SourceQuestionPreview({
  questions, embedded = false, editable = false, disabled = false,
  onEdit, editingQuestionId = null, renderEditor, fromPdf = false,
  signalsById = null,
}) {
  const invalidKeyCount = questions.filter((q) => !hasAnswer(q)).length;
  const types = questions.map((q) => questionType(q.options, q.correct_key));
  const positions = questionPositions(types);

  const content = questions.length === 0 ? (
    <div className="flex h-full min-h-[16rem] flex-col items-center justify-center px-4 py-8 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[var(--atelier-canvas-band)] text-[var(--atelier-selection-accent)]">
        <FileText className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="mt-3.5 text-base font-semibold text-[var(--atelier-ink-strong)]">
        Phiên chưa có câu nguồn đã lưu.
      </p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-[var(--atelier-ink-muted)]">
        Chọn tệp hoặc nhập trực tiếp ở khung bên cạnh để nạp đề.
      </p>
      <ol className="mt-5 w-full max-w-md space-y-2 border-t border-[var(--atelier-seam-subtle)] pt-4 text-left text-xs leading-relaxed text-[var(--atelier-ink)]">
        <li>1. Chọn tệp DOCX, TeX, MD (soạn theo đề mẫu bên dưới), PDF hoặc dán đề kèm {questionTypesEnabled ? '' : '4 phương án A–D và '}đáp án.</li>
        <li>2. Bấm <strong>Nạp nguồn</strong> để kiểm tra hiển thị công thức và đáp án.</li>
        <li>3. Bấm <strong>Xác nhận đề gốc và tiếp tục</strong> khi bản đọc đã chính xác.</li>
      </ol>
      <div className="mt-5 flex w-full justify-center">
        <SourceTemplateDownloads />
      </div>
    </div>
  ) : (
    <>
    {fromPdf && (
      <p
        role="note"
        data-testid="pdf-source-reminder"
        className="mb-4 flex items-start gap-2 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--atelier-ink-emphasis)]"
      >
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Nội dung này do AI trích từ PDF. Hãy đối chiếu từng câu, công thức và đáp án với đề gốc trước khi xác nhận.
      </p>
    )}
    <ol className="space-y-6">
      {questions.map((question, idx) => {
        const type = types[idx];
        const position = positions[idx];
        const hasValidKey = hasAnswer(question);
        const signal = signalsById?.[question.id] ?? null;
        const hasWarningSignal = Boolean(signal?.hasSecurityWarning || question.has_security_warning);
        const isEditedSignal = Boolean(signal?.isEdited);
        const options = sourceQuestionOptions(question.options);
        const editing = editingQuestionId === question.id && renderEditor;
        return (
          <li
            key={question.id}
            id={`source-question-${question.id}`}
            data-question-id={question.id}
            className={`s03-question-item min-w-0 space-y-3.5 ${idx < questions.length - 1 ? 'border-b border-[var(--atelier-seam-subtle)] pb-6' : ''}`}
          >
            {position.startsPart && (
              <h4 className="m-0 text-sm font-bold text-[var(--atelier-ink)]">{`Phần ${position.part.numeral}. ${position.part.title}`}</h4>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="s03-tabular rounded-[12px] bg-[var(--atelier-canvas-band)] px-2.5 py-1 text-xs font-bold text-[var(--atelier-ink-emphasis)]">
                  {position.label ?? (Number.isInteger(question.question_no)
                    ? `Câu ${question.question_no}`
                    : 'Câu nguồn')}
                </span>
                {!hasValidKey && (
                  <span className="inline-flex items-center gap-1 rounded-[12px] border border-[var(--atelier-danger-border)] bg-[var(--atelier-danger-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-danger)]">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Chưa xác định đáp án
                  </span>
                )}
                {hasWarningSignal && (
                  <span className="inline-flex items-center gap-1 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-ink-emphasis)]">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Cần kiểm tra lại
                  </span>
                )}
                {isEditedSignal && (
                  <span className="inline-flex items-center gap-1 rounded-[12px] border border-[var(--atelier-success-border)] bg-[var(--atelier-success-soft-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-success-soft-ink)]">
                    Đã chỉnh sửa
                  </span>
                )}
              </div>

              {editable && (
                <button
                  type="button"
                  aria-label={`Chỉnh sửa ${position.label?.replace('Phần', 'phần') ?? `câu ${question.question_no ?? idx + 1}`}`}
                  disabled={disabled || editingQuestionId !== null}
                  onClick={(event) => onEdit?.(question.id, event)}
                  className="s03-btn-tactile inline-flex min-h-9 items-center rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink-emphasis)] hover:bg-[var(--atelier-canvas-band)] focus:outline focus:outline-2 focus:outline-[var(--atelier-action-primary)] disabled:opacity-50"
                >Chỉnh sửa</button>
              )}
            </div>

            {editing ? renderEditor(question) : <>
            <div className="min-w-0 overflow-x-auto overflow-y-hidden py-0.5 text-[15.5px] leading-[1.65] text-[var(--atelier-ink)]">
              <MathRenderer
                content={
                  typeof question.raw_content === 'string'
                    ? question.raw_content
                    : 'Chưa có nội dung câu.'
                }
              />
            </div>

            {type === 'short_answer' && (
              <p className="m-0 text-sm font-semibold text-approved-ink">{`Đáp số: ${question.correct_key}`}</p>
            )}
            {type === 'true_false' && (
              <TrueFalseStatements statements={VALID_OPTION_KEYS.map((key) => options[key])} answerKey={question.correct_key} />
            )}
            {type !== 'short_answer' && type !== 'true_false' && <ol className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
              {VALID_OPTION_KEYS.map((key, optionIndex) => {
                const isKey = question.correct_key === key;
                const storedOption = Array.isArray(question.options)
                  ? question.options[optionIndex] : question.options?.[key];
                return (
                  <li
                    key={key}
                    aria-label={isKey ? `Phương án ${key} đúng` : undefined}
                    className={`s03-answer-option flex items-start justify-between gap-2 rounded-[12px] px-3.5 py-2.5 transition-colors ${
                      isKey
                        ? 's03-answer-option--correct border border-[var(--atelier-success-border)] border-l-[3px] border-l-[var(--atelier-success-soft-ink)] bg-approved-bg text-approved-ink font-semibold'
                        : 'border border-transparent bg-[rgba(243,238,227,0.55)] text-[var(--atelier-ink)]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <span
                        className={`pt-0.5 text-xs font-bold ${
                          isKey ? 'text-[var(--atelier-success)]' : 'text-[var(--atelier-ink-secondary)]'
                        }`}
                      >
                        {key}.
                      </span>
                      <div
                        className={`min-w-0 overflow-x-auto overflow-y-hidden py-0.5 text-[14.5px] ${
                          isKey ? 'keyed-content text-[var(--atelier-ink)]' : ''
                        }`}
                      >
                        <MathRenderer
                          inline
                          content={
                            typeof storedOption === 'string'
                              ? options[key]
                              : 'Chưa có phương án.'
                          }
                        />
                      </div>
                    </div>
                    {isKey && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-[12px] bg-[var(--atelier-paper)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-success-soft-ink)]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Đúng
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>}

            {!hasValidKey && (
              <p className="pt-1 text-xs text-[var(--atelier-ink-muted)]">Đáp án: Chưa xác định</p>
            )}

            {question.solution_md && (
              <div className="mt-2 flex items-start gap-3 pt-1">
                <span className="w-[2px] min-h-[22px] self-stretch rounded-[2px] bg-[var(--atelier-surface-sand)] shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 overflow-x-auto text-[13.5px] leading-[1.55] text-[var(--atelier-ink-muted)]">
                  <span className="mb-1 block font-semibold text-[var(--atelier-ink)]">Lời giải chi tiết:</span>
                  <MathRenderer content={question.solution_md} />
                </div>
              </div>
            )}
            </>}
          </li>
        );
      })}
    </ol>
    </>
  );

  if (embedded) {
    return (
      <section aria-label="Nguồn đề đã lưu" className="flex min-h-0 flex-1 flex-col">
        {invalidKeyCount > 0 && (
          <div className="mb-3 flex items-center justify-end">
            <span className="inline-flex items-center gap-1 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-canvas-band)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-ink-emphasis)]">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {invalidKeyCount} câu thiếu đáp án
            </span>
          </div>
        )}
        {content}
      </section>
    );
  }

  return (
    <section
      aria-label="Nguồn đề đã lưu"
      className="source-reader flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--atelier-seam-subtle)] px-5 py-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 shrink-0 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[var(--atelier-ink)]">
            Bản đọc đề nguồn
          </h3>
          <span className="s03-tabular rounded-full bg-[var(--atelier-canvas-band)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-ink-secondary)]">
            {`${questions.length} câu`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {invalidKeyCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-canvas-band)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-ink-emphasis)]">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {invalidKeyCount} câu thiếu đáp án
            </span>
          )}
          <span className="rounded-[12px] border border-[var(--atelier-seam-subtle)] bg-[var(--atelier-canvas-band)] px-2 py-0.5 text-[11px] font-medium text-[var(--atelier-ink-muted)]">
            Chỉ đọc
          </span>
        </div>
      </header>

      <div className="source-scrollbar min-h-0 flex-1 overflow-auto p-4 sm:p-5">
        {content}
      </div>
    </section>
  );
}
