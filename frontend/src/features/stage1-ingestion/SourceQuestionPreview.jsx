import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import SourceTemplateDownloads from './SourceTemplateDownloads.jsx';
import MathRenderer from '../../components/MathRenderer.jsx';
import { SOURCE_OPTION_KEYS, sourceQuestionOptions } from './sourceQuestionOptions.js';

const VALID_OPTION_KEYS = SOURCE_OPTION_KEYS;

/**
 * Read-only preview of saved source questions and answers (hides canonical Blueprint metadata).
 */
export default function SourceQuestionPreview({
  questions, embedded = false, editable = false, disabled = false,
  onEdit, editingQuestionId = null, renderEditor, fromPdf = false,
  signalsById = null,
}) {
  const invalidKeyCount = questions.filter((q) => !VALID_OPTION_KEYS.includes(q.correct_key)).length;

  const content = questions.length === 0 ? (
    <div className="flex h-full min-h-[16rem] flex-col items-center justify-center px-4 py-8 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#efe8d9] text-[#aa6627]">
        <FileText className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="mt-3.5 text-base font-semibold text-[#1d1813]">
        Phiên chưa có câu nguồn đã lưu.
      </p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-[#6f685b]">
        Chọn tệp hoặc nhập trực tiếp ở khung bên cạnh để nạp đề.
      </p>
      <ol className="mt-5 w-full max-w-md space-y-2 border-t border-[#1d1813]/[0.08] pt-4 text-left text-xs leading-relaxed text-[#48443b]">
        <li>1. Chọn tệp DOCX, TeX, MD (soạn theo đề mẫu bên dưới), PDF hoặc dán đề kèm 4 phương án A–D và đáp án.</li>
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
        className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900"
      >
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Nội dung này do AI trích từ PDF. Hãy đối chiếu từng câu, công thức và đáp án với đề gốc trước khi xác nhận.
      </p>
    )}
    <ol className="space-y-6">
      {questions.map((question, idx) => {
        const hasValidKey = VALID_OPTION_KEYS.includes(question.correct_key);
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
            className={`s03-question-item min-w-0 space-y-3.5 ${idx < questions.length - 1 ? 'border-b border-[#251d16]/[0.08] pb-6' : ''}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="s03-tabular rounded-[8px] bg-[#efe8d9] px-2.5 py-1 text-xs font-bold text-[#8c5828]">
                  {Number.isInteger(question.question_no)
                    ? `Câu ${question.question_no}`
                    : 'Câu nguồn'}
                </span>
                {!hasValidKey && (
                  <span className="inline-flex items-center gap-1 rounded-[8px] border border-[#af493a]/25 bg-[#faeae7] px-2 py-0.5 text-[11px] font-semibold text-[#af493a]">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Chưa xác định đáp án
                  </span>
                )}
                {hasWarningSignal && (
                  <span className="inline-flex items-center gap-1 rounded-[8px] border border-[#a66b32]/25 bg-[#fbf3e4] px-2 py-0.5 text-[11px] font-semibold text-[#8c5828]">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Cần kiểm tra lại
                  </span>
                )}
                {isEditedSignal && (
                  <span className="inline-flex items-center gap-1 rounded-[8px] border border-[#32654f]/20 bg-[#ebf3ee] px-2 py-0.5 text-[11px] font-semibold text-[#32654f]">
                    Đã chỉnh sửa
                  </span>
                )}
              </div>

              {editable && (
                <button
                  type="button"
                  aria-label={`Chỉnh sửa câu ${question.question_no ?? idx + 1}`}
                  disabled={disabled || editingQuestionId !== null}
                  onClick={(event) => onEdit?.(question.id, event)}
                  className="s03-btn-tactile inline-flex min-h-9 items-center rounded-full border border-[#a66b32]/25 bg-[#fffcf5] px-3.5 py-1.5 text-xs font-semibold text-[#8c5828] hover:bg-[#efe8d9] focus:outline focus:outline-2 focus:outline-[#304c9d] disabled:opacity-50"
                >Chỉnh sửa</button>
              )}
            </div>

            {editing ? renderEditor(question) : <>
            <div className="min-w-0 overflow-x-auto overflow-y-hidden py-0.5 text-[15.5px] leading-[1.65] text-[#251d16]">
              <MathRenderer
                content={
                  typeof question.raw_content === 'string'
                    ? question.raw_content
                    : 'Chưa có nội dung câu.'
                }
              />
            </div>

            <ol className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
              {VALID_OPTION_KEYS.map((key, optionIndex) => {
                const isKey = question.correct_key === key;
                const storedOption = Array.isArray(question.options)
                  ? question.options[optionIndex] : question.options?.[key];
                return (
                  <li
                    key={key}
                    aria-label={isKey ? `Phương án ${key} đúng` : undefined}
                    className={`s03-answer-option flex items-start justify-between gap-2 rounded-[10px] px-3.5 py-2.5 transition-colors ${
                      isKey
                        ? 's03-answer-option--correct border border-[#32654f]/22 border-l-[3px] border-l-[#32654f] bg-approved-bg text-approved-ink font-semibold'
                        : 'border border-transparent bg-[#f3eee3]/45 text-[#48443b]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <span
                        className={`pt-0.5 text-xs font-bold ${
                          isKey ? 'text-[#25523f]' : 'text-[#74695c]'
                        }`}
                      >
                        {key}.
                      </span>
                      <div
                        className={`min-w-0 overflow-x-auto overflow-y-hidden py-0.5 text-[14.5px] ${
                          isKey ? 'keyed-content text-[#251d16]' : ''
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
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-[#fffcf5]/90 px-2 py-0.5 text-[11px] font-semibold text-[#32654f]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Đúng
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>

            {!hasValidKey && (
              <p className="pt-1 text-xs text-[#6f685b]">Đáp án: Chưa xác định</p>
            )}

            {question.solution_md && (
              <div className="mt-2 flex items-start gap-3 pt-1">
                <span className="w-[2px] min-h-[22px] self-stretch rounded-[2px] bg-[#e5dccb] shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 overflow-x-auto text-[13.5px] leading-[1.55] text-[#6f685b]">
                  <span className="mb-1 block font-semibold text-[#48443b]">Lời giải chi tiết:</span>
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
            <span className="inline-flex items-center gap-1 rounded-md border border-[#aa6627]/30 bg-[#efe8d9] px-2 py-0.5 text-[11px] font-semibold text-[#8c5828]">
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
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d1813]/[0.07] px-5 py-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 shrink-0 text-[#a66b32]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#251d16]">
            Bản đọc đề nguồn
          </h3>
          <span className="s03-tabular rounded-full bg-[#efe8d9] px-2 py-0.5 text-[11px] font-semibold text-[#74695c]">
            {`${questions.length} câu`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {invalidKeyCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#aa6627]/30 bg-[#efe8d9] px-2 py-0.5 text-[11px] font-semibold text-[#8c5828]">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {invalidKeyCount} câu thiếu đáp án
            </span>
          )}
          <span className="rounded-md border border-[#1d1813]/10 bg-[#efe8d9] px-2 py-0.5 text-[11px] font-medium text-[#6f685b]">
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
