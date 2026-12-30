import { AlertTriangle, FileText, RefreshCw, Upload, X } from 'lucide-react';
import { isPdfIngestFile, MAX_INGEST_TEXT_LENGTH } from '../../services/ingestion.js';
import { sourcePaperclip } from '../paper-motion/sourcePaperAssets.js';
import { questionTypesEnabled } from '../../services/questionTypes.js';

function fileExtensionBadge(filename) {
  if (typeof filename !== 'string') return 'FILE';
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toUpperCase() || 'FILE' : 'FILE';
}

/**
 * Left sidebar for S03B — Review Desk (28–32% desktop column).
 * Keeps session title, compact source summary + collapsed "Đổi nguồn" action,
 * question warning stats, filter toggle, and question navigator organized together.
 */
export default function S03ReviewSidebar({
  inputId,
  headerSlot = null,
  questionCount,
  warningCount = 0,
  sourceLabel = 'Đề nguồn đã lưu',
  replacingSource = false,
  onToggleReplaceSource,
  state,
  controller,
  inputDisabled,
  busy,
  shouldShowReload,
  isDragging,
  setIsDragging,
  fileInputRef,
  textInputRef,
  onSubmitForm,
  filterSlot = null,
  navigatorSlot = null,
}) {
  const charCount = [...state.text].length;
  const nearCharLimit = charCount > Math.floor(MAX_INGEST_TEXT_LENGTH * 0.9);
  const overCharLimit = charCount > MAX_INGEST_TEXT_LENGTH;
  const hasInlineError = Boolean(state.error && state.cause?.code === 'ERR_INGEST_INPUT');

  const openFilePicker = () => {
    if (inputDisabled) return;
    if (state.mode !== 'file') controller.setMode('file');
    fileInputRef.current?.click();
  };

  return (
    <div data-source-controls className="s03-review-sidebar flex flex-col gap-3.5 min-h-0">
      {headerSlot}

      <div className="s03-sidebar-card flex flex-col gap-3.5 p-4 min-h-0">
        <div className="flex items-start justify-between gap-2.5 border-b border-[var(--atelier-seam-subtle)] pb-3">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--atelier-ink-secondary)]">
              Nguồn hiện tại
            </p>
            <p
              title={sourceLabel}
              className="mt-0.5 mb-0 truncate text-[13.5px] font-semibold text-[var(--atelier-ink)]"
            >
              {sourceLabel}
            </p>
          </div>
          <button
            type="button"
            disabled={inputDisabled}
            aria-expanded={replacingSource}
            aria-controls={`${inputId}-replace-panel`}
            onClick={() => onToggleReplaceSource?.(!replacingSource)}
            className="s03-btn-tactile shrink-0 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
          >
            {replacingSource ? 'Đóng' : 'Đổi nguồn'}
          </button>
        </div>

        <div className="s03-review-stats flex flex-col gap-1">
          <p className="s03-tabular m-0 text-[13.5px] font-semibold text-[var(--atelier-ink)]">
            {`${questionCount} câu đã đọc`}
          </p>
          {warningCount > 0 && (
            <p className="s03-tabular m-0 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--atelier-selection-accent)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{`${warningCount} câu cần kiểm tra`}</span>
            </p>
          )}
        </div>

        {replacingSource && (
          <div id={`${inputId}-replace-panel`}>
          <form
            id={`${inputId}-form`}
            aria-label="Nhập nguồn"
            onSubmit={onSubmitForm}
            className="s03-replace-drawer flex flex-col gap-3 rounded-[12px] border border-[var(--atelier-seam-subtle)] bg-[var(--atelier-canvas)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--atelier-seam-subtle)] pb-2">
              <div role="group" aria-label="Cách nhập nguồn" className="flex items-center gap-3">
                <button
                  type="button"
                  aria-pressed={state.mode === 'file'}
                  disabled={inputDisabled}
                  onClick={() => controller.setMode('file')}
                  className={`s03-btn-tactile inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                    state.mode === 'file'
                      ? 'bg-[var(--atelier-ink)] text-[var(--atelier-paper)]'
                      : 'bg-transparent text-[var(--atelier-ink-secondary)] hover:text-[var(--atelier-ink)]'
                  }`}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Tải tệp</span>
                </button>
                <button
                  type="button"
                  aria-pressed={state.mode === 'text'}
                  disabled={inputDisabled}
                  onClick={() => {
                    setIsDragging(false);
                    controller.setMode('text');
                  }}
                  className={`s03-btn-tactile inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                    state.mode === 'text'
                      ? 'bg-[var(--atelier-ink)] text-[var(--atelier-paper)]'
                      : 'bg-transparent text-[var(--atelier-ink-secondary)] hover:text-[var(--atelier-ink)]'
                  }`}
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  <span>Nhập trực tiếp</span>
                </button>
              </div>
              {state.mode === 'text' && (
                <span
                  className={`s03-tabular text-[11px] font-medium ${
                    overCharLimit ? 'font-semibold text-[var(--atelier-danger)]' : nearCharLimit ? 'text-[var(--atelier-selection-accent)]' : 'text-[var(--atelier-ink-secondary)]'
                  }`}
                >
                  {charCount.toLocaleString('vi-VN')} / 100.000 ký tự
                </span>
              )}
            </div>

            <div
              hidden={state.mode !== 'file'}
              className={
                state.mode === 'file'
                  ? `relative flex flex-col gap-2 rounded-[12px] border border-dashed p-3 transition-colors ${
                      isDragging
                        ? 'border-[var(--atelier-ink-emphasis)] bg-[var(--atelier-selection-soft)]'
                        : 'border-[var(--atelier-seam-heavy)] bg-[var(--atelier-paper)]'
                    }`
                  : 'hidden'
              }
              onDragEnter={(event) => {
                event.preventDefault();
                if (!inputDisabled) setIsDragging(true);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (!inputDisabled && !isDragging) setIsDragging(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setIsDragging(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                if (!inputDisabled) controller.selectFiles(Array.from(event.dataTransfer.files));
              }}
            >
              <input
                ref={fileInputRef}
                id={`${inputId}-file`}
                type="file"
                accept=".docx,.tex,.md,.pdf"
                disabled={inputDisabled}
                className="sr-only"
                aria-label="Chọn tệp đề nguồn"
                aria-describedby={`${inputId}-file-help${hasInlineError ? ` ${inputId}-error` : ''}`}
                aria-invalid={state.cause?.code === 'ERR_INGEST_INPUT'}
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  if (files.length) controller.selectFiles(files);
                }}
              />

              <p id={`${inputId}-file-help`} className="m-0 text-[11.5px] leading-relaxed text-[var(--atelier-ink-secondary)]">
                DOCX, PDF, TEX hoặc MD, tối đa 10 MiB. PDF tối đa 10 trang, {questionTypesEnabled ? '38' : '20'} câu.
              </p>

              {state.file ? (
                <div className="source-paper-card relative flex items-center justify-between gap-2 pl-4 pr-2.5 pt-3 pb-2.5">
                  <img
                    src={sourcePaperclip}
                    alt=""
                    aria-hidden="true"
                    className="absolute left-3 -top-2.5 h-[24px] w-[13px] pointer-events-none"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[10px] font-bold tracking-[1px] text-[var(--atelier-selection-accent)]">
                      {fileExtensionBadge(state.file.name)}
                    </span>
                    <span title={state.file.name} className="truncate text-xs font-semibold text-[var(--atelier-ink)]">
                      {state.file.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={inputDisabled}
                    onClick={() => controller.clearFile()}
                    className="shrink-0 rounded-full bg-[var(--atelier-canvas-band)] px-2.5 py-1 text-[11px] font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-surface-sand)]"
                  >
                    Bỏ chọn tệp
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={inputDisabled}
                  onClick={openFilePicker}
                  className="s03-btn-tactile inline-flex min-h-9 w-fit items-center gap-1.5 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Chọn tệp</span>
                </button>
              )}

              {state.file && isPdfIngestFile(state.file) && (
                <div
                  role="note"
                  data-testid="pdf-ai-warning"
                  className="flex items-start gap-2 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--atelier-ink-emphasis-hover)]"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <p className="m-0">
                    <strong>PDF được trích xuất bằng AI nên có thể sai sót.</strong> Hãy kiểm tra kỹ từng câu trước khi xác nhận.
                  </p>
                </div>
              )}
            </div>

            {state.mode === 'text' && (
              <div className="flex flex-col gap-2">
                <label htmlFor={inputId} className="sr-only">
                  Nhập trực tiếp
                </label>
                <p id={`${inputId}-help`} className="sr-only">
                  Tối đa 100.000 ký tự. Đề và đáp án phải có trong cùng nội dung nhập.
                </p>
                <textarea
                  ref={textInputRef}
                  id={inputId}
                  value={state.text}
                  onChange={(event) => controller.setText(event.target.value)}
                  disabled={inputDisabled}
                  rows={5}
                  aria-describedby={`${inputId}-help${hasInlineError ? ` ${inputId}-error` : ''}`}
                  aria-invalid={state.cause?.code === 'ERR_INGEST_INPUT'}
                  placeholder="Dán hoặc nhập đề thi mới tại đây…"
                  className="source-scrollbar min-h-[110px] max-h-[22vh] w-full resize-none rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] p-2.5 text-xs leading-relaxed text-[var(--atelier-ink)] outline-none focus:border-[var(--atelier-ink-emphasis)]"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                form={`${inputId}-form`}
                disabled={!controller.canSubmit()}
                className={
                  state.isInputDirty
                    ? 'atelier-btn atelier-btn--primary !min-h-[36px] !px-4 !text-xs'
                    : 'source-pill-btn s03-btn-tactile inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold disabled:opacity-50'
                }
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nạp nguồn</span>
              </button>

              {['submitting', 'reloading'].includes(state.phase) && (
                <button
                  type="button"
                  onClick={() => controller.cancelRequest()}
                  className="source-pill-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Dừng chờ</span>
                </button>
              )}
            </div>

            {state.mode === 'text' && (
              <details className="rounded-[12px] border border-[var(--atelier-seam-subtle)] bg-[var(--atelier-paper)] px-3 py-2 text-xs text-[var(--atelier-ink-secondary)]">
                <summary className="cursor-pointer select-none font-semibold text-[var(--atelier-ink)]">
                  Gợi ý định dạng đề nguồn chuẩn
                </summary>
                <pre className="mt-2 whitespace-pre-wrap rounded-[12px] border border-[var(--atelier-seam-subtle)] bg-[var(--atelier-canvas)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--atelier-ink)]">
                  {'Câu 1: Rút gọn $\\frac{x^2-9}{x-3}$, với $x \\neq 3$.\nA. $x-3$\nB. $x+3$\nC. $x$\nD. $3$\n\nĐáp án:\n1. B'}
                </pre>
                <p className="mt-2 mb-0 text-[11px] leading-relaxed text-[var(--atelier-ink-secondary)]">
                  Gom đáp án thành một mục "Đáp án:" ở cuối đề (1. A, 2. C…) hoặc in đậm nhãn phương án đúng (ví dụ **B.**). Không ghi "Đáp án: X" riêng dưới từng câu.
                </p>
              </details>
            )}
          </form>
          </div>
        )}

        {filterSlot}
        {navigatorSlot}

        {shouldShowReload && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--atelier-seam-subtle)] pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void controller.reload()}
              className="atelier-btn atelier-btn--danger !min-h-[36px] !px-4 !text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {state.pdfPending
                  ? 'Đối soát lượt nạp PDF'
                  : state.confirmationPending
                    ? 'Đọc lại trạng thái phiên'
                    : 'Thử lại'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
