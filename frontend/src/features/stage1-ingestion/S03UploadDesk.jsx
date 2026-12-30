import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileText, Loader2, RefreshCw, Upload, X } from 'lucide-react';
import { isPdfIngestFile, MAX_INGEST_TEXT_LENGTH } from '../../services/ingestion.js';
import { sourcePaperclip } from '../paper-motion/sourcePaperAssets.js';
import SourceTemplateDownloads from './SourceTemplateDownloads.jsx';
import { questionTypesEnabled } from '../../services/questionTypes.js';

const FORMAT_CHIPS = ['DOCX', 'PDF', 'TEX', 'MD'];

function fileExtensionBadge(filename) {
  if (typeof filename !== 'string') return 'FILE';
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toUpperCase() || 'FILE' : 'FILE';
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MiB`;
}

function UploadPaperIllustration({ isDragging }) {
  return (
    <div
      className={`s03-upload-illustration${isDragging ? ' is-dragging' : ''}`}
      aria-hidden="true"
    >
      <span className="s03-illus-sheet s03-illus-sheet--back" />
      <span className="s03-illus-sheet s03-illus-sheet--mid" />
      <span className="s03-illus-sheet s03-illus-sheet--front">
        <img
          src={sourcePaperclip}
          alt=""
          className="s03-illus-clip"
        />
        <span className="s03-illus-line s03-illus-line--title" />
        <span className="s03-illus-line s03-illus-line--body" />
        <span className="s03-illus-line s03-illus-line--short" />
      </span>
    </div>
  );
}

/**
 * S03A — Upload Desk:
 * Single-column focused workspace for importing an original exam source via
 * Vietnamese drag/drop, custom accessible file button, or direct text input.
 */
export default function S03UploadDesk({
  inputId,
  headerSlot = null,
  state,
  controller,
  inputDisabled,
  busy,
  shouldShowReload,
  isDragging,
  setIsDragging,
  fileInputRef,
  textInputRef,
  uploadPaperRef = null,
  onBackToReview = null,
  onSubmitForm,
}) {
  const [dropState, setDropState] = useState('idle');
  const dropTimerRef = useRef(null);
  useEffect(() => () => {
    if (dropTimerRef.current) clearTimeout(dropTimerRef.current);
  }, []);

  const triggerDropSettle = () => {
    if (dropTimerRef.current) clearTimeout(dropTimerRef.current);
    setDropState('dropped');
    dropTimerRef.current = setTimeout(() => {
      dropTimerRef.current = null;
      setDropState('idle');
    }, 300);
  };

  const charCount = [...state.text].length;
  const nearCharLimit = charCount > Math.floor(MAX_INGEST_TEXT_LENGTH * 0.9);
  const overCharLimit = charCount > MAX_INGEST_TEXT_LENGTH;
  const hasInlineError = Boolean(state.error && state.cause?.code === 'ERR_INGEST_INPUT');
  const submitDisabled = !controller.canSubmit()
    || (state.mode === 'file' ? !state.file : !state.text.trim() || overCharLimit);

  const openFilePicker = () => {
    if (inputDisabled) return;
    if (state.mode !== 'file') {
      controller.setMode('file');
    }
    fileInputRef.current?.click();
  };

  return (
    <div className="s03-upload-desk" data-testid="s03-upload-desk">
      <div className="s03-upload-shell">
        <div className="s03-upload-header-row">
          <div className="min-w-0 flex-1">{headerSlot}</div>
          {onBackToReview && (
            <button
              type="button"
              disabled={busy}
              onClick={onBackToReview}
              className="s03-btn-tactile shrink-0 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] px-4 py-2 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
            >
              Quay lại bản đọc
            </button>
          )}
        </div>

        <form
          id={`${inputId}-form`}
          aria-label="Nhập nguồn"
          ref={uploadPaperRef}
          className={`s03-paper-sheet s03-upload-paper${isDragging ? ' is-dragging' : ''}${
            dropState === 'dropped' ? ' is-dropped' : ''
          }`}
          onSubmit={onSubmitForm}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!inputDisabled && state.mode === 'file') setIsDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!inputDisabled && state.mode === 'file' && !isDragging) setIsDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setIsDragging(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            if (!inputDisabled) {
              if (state.mode !== 'file') controller.setMode('file');
              triggerDropSettle();
              controller.selectFiles(Array.from(event.dataTransfer.files));
            }
          }}
        >
          <div hidden={state.mode !== 'file'}>
            <input
              ref={fileInputRef}
              id={`${inputId}-file`}
              type="file"
              accept=".docx,.tex,.md,.pdf"
              disabled={inputDisabled}
              className="sr-only"
              aria-label="Chọn tệp đề nguồn"
              aria-describedby={`${inputId}-file-help${hasInlineError ? ` ${inputId}-inline-error` : ''}`}
              aria-invalid={hasInlineError}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                // Reset the native selection so choosing the same file after fixing triggers onChange.
                event.target.value = '';
                if (files.length) controller.selectFiles(files);
              }}
            />
          </div>

          {state.mode === 'file' ? (
            <div className="s03-dropzone-body">
              <UploadPaperIllustration isDragging={isDragging} />

              <div className="space-y-1.5 text-center">
                <h2 className="m-0 text-[20px] font-bold tracking-[-0.015em] text-[var(--atelier-ink)]">
                  Thêm đề gốc của bạn
                </h2>
                <p id={`${inputId}-file-help`} className="m-0 text-[14px] text-[var(--atelier-ink-secondary)]">
                  {isDragging ? 'Thả tệp để nạp vào khu vực chuẩn bị' : 'Kéo thả tệp vào khu vực này'}
                </p>
              </div>

              {state.file ? (
                <div className="s03-file-preview-wrap w-full max-w-[520px]">
                  <div className="source-paper-card s03-file-slip relative flex flex-wrap items-center justify-between gap-3 pl-5 pr-4 py-3.5">
                    <img
                      src={sourcePaperclip}
                      alt=""
                      aria-hidden="true"
                      className="absolute left-4 -top-2.5 h-[28px] w-[15px] pointer-events-none"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold tracking-[1.1px] text-[var(--atelier-selection-accent)]">
                          {fileExtensionBadge(state.file.name)}
                        </span>
                        {Number.isFinite(state.file.size) && state.file.size > 0 && (
                          <span className="s03-tabular text-[11px] font-medium text-[var(--atelier-ink-secondary)]">
                            {formatFileSize(state.file.size)}
                          </span>
                        )}
                      </div>
                      <span
                        title={state.file.name}
                        className="truncate text-[14px] font-semibold text-[var(--atelier-ink)]"
                      >
                        {state.file.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={inputDisabled}
                        onClick={openFilePicker}
                        className="s03-btn-tactile min-h-9 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
                      >
                        Đổi tệp
                      </button>
                      <button
                        type="button"
                        disabled={inputDisabled}
                        onClick={() => controller.clearFile()}
                        className="s03-btn-tactile min-h-9 rounded-full bg-[var(--atelier-canvas-band)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-surface-sand)] disabled:opacity-50"
                      >
                        Bỏ chọn tệp
                      </button>
                    </div>
                  </div>

                  {isPdfIngestFile(state.file) && (
                    <div
                      role="note"
                      data-testid="pdf-ai-warning"
                      className="mt-3 flex items-start gap-2 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-3.5 py-2.5 text-left text-xs leading-relaxed text-[var(--atelier-ink-emphasis-hover)]"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
                      <p className="m-0">
                        <strong>PDF được trích xuất bằng AI nên có thể sai sót.</strong> Đề bài, công thức, phương án
                        hoặc đáp án có thể bị chép sai; hãy kiểm tra kỹ từng câu trước khi xác nhận. Để chính xác nhất,
                        hãy dùng Word, LaTeX hoặc Markdown theo đề mẫu.
                      </p>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="submit"
                      form={`${inputId}-form`}
                      disabled={!controller.canSubmit()}
                      className="source-cta-cobalt s03-btn-tactile inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-highlight px-6 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-100"
                    >
                      {state.phase === 'submitting' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Đang nạp nguồn…</span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4" aria-hidden="true" />
                          <span>Nạp nguồn</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={inputDisabled}
                      onClick={() => {
                        setIsDragging(false);
                        controller.setMode('text');
                      }}
                      className="s03-btn-tactile min-h-[40px] rounded-full border border-[var(--atelier-seam-subtle)] bg-transparent px-4 py-2 text-[13.5px] font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
                    >
                      Nhập trực tiếp
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={inputDisabled}
                    onClick={openFilePicker}
                    className="source-cta-cobalt s03-btn-tactile inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-highlight px-6 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-100"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Chọn tệp</span>
                  </button>
                  <button
                    type="button"
                    disabled={inputDisabled}
                    onClick={() => {
                      setIsDragging(false);
                      controller.setMode('text');
                    }}
                    className="s03-btn-tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] px-5 py-2 text-[13.5px] font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
                  >
                    <FileText className="h-4 w-4 text-[var(--atelier-ink-secondary)]" aria-hidden="true" />
                    <span>Nhập trực tiếp</span>
                  </button>
                </div>
              )}

              <div className="s03-upload-formats" aria-label="Định dạng tệp hỗ trợ">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {FORMAT_CHIPS.map((ext) => (
                    <span key={ext} className="s03-format-chip">
                      {ext}
                    </span>
                  ))}
                </div>
                <p className="m-0 text-center text-[12px] leading-relaxed text-[var(--atelier-ink-secondary)]">
                  Tối đa 10 MiB. PDF tối đa 10 trang, {questionTypesEnabled ? '38' : '20'} câu; chưa hỗ trợ hình học hoặc đồ thị trong PDF.
                </p>
              </div>
            </div>
          ) : (
            <div className="s03-text-desk">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--atelier-seam-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={inputDisabled}
                    onClick={() => controller.setMode('file')}
                    className="s03-btn-tactile inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tải tệp</span>
                  </button>
                  <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--atelier-canvas-band)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink)]">
                    <FileText className="h-3.5 w-3.5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
                    <span>Nhập trực tiếp</span>
                  </span>
                </div>
                <span
                  className={`s03-tabular text-xs font-medium ${
                    overCharLimit
                      ? 'font-semibold text-[var(--atelier-danger)]'
                      : nearCharLimit
                        ? 'text-[var(--atelier-selection-accent)]'
                        : 'text-[var(--atelier-ink-secondary)]'
                  }`}
                >
                  {charCount.toLocaleString('vi-VN')} / 100.000 ký tự
                </span>
              </div>

              <div>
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
                  rows={8}
                  aria-describedby={`${inputId}-help${hasInlineError ? ` ${inputId}-inline-error` : ''}`}
                  aria-invalid={hasInlineError}
                  placeholder={questionTypesEnabled
                    ? 'Dán hoặc nhập đề thi kèm đáp án tại đây. Đề có thể gồm Phần I, Phần II, Phần III…'
                    : 'Dán hoặc nhập đề thi (1–20 câu, kèm phương án A–D và đáp án đúng) tại đây…'}
                  className="source-scrollbar min-h-[180px] max-h-[34vh] w-full resize-none rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] p-4 text-[14px] leading-[1.6] text-[var(--atelier-ink)] outline-none focus:border-[var(--atelier-ink-emphasis)]"
                />
              </div>

              <details className="rounded-[12px] border border-[var(--atelier-seam-subtle)] bg-[var(--atelier-canvas)] px-3.5 py-2.5 text-xs text-[var(--atelier-ink-secondary)]">
                <summary className="cursor-pointer select-none font-semibold text-[var(--atelier-ink)]">
                  Gợi ý định dạng đề nguồn chuẩn
                </summary>
                <pre className="mt-2 whitespace-pre-wrap rounded-[12px] border border-[var(--atelier-seam-subtle)] bg-[var(--atelier-paper-raised)] p-3 font-mono text-[11px] leading-relaxed text-[var(--atelier-ink)]">
                  {'Câu 1: Rút gọn $\\frac{x^2-9}{x-3}$, với $x \\neq 3$.\nA. $x-3$\nB. $x+3$\nC. $x$\nD. $3$\n\nĐáp án:\n1. B'}
                </pre>
                <p className="mt-2 mb-0 text-[11px] leading-relaxed text-[var(--atelier-ink-secondary)]">
                  Gom đáp án thành một mục "Đáp án:" ở cuối đề (1. A, 2. C…) hoặc in đậm nhãn phương án đúng (ví dụ **B.**). Không ghi "Đáp án: X" riêng dưới từng câu.
                </p>
              </details>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  form={`${inputId}-form`}
                  disabled={submitDisabled}
                  className="source-cta-cobalt s03-btn-tactile inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-highlight px-6 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-100"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Nạp nguồn</span>
                </button>
              </div>
            </div>
          )}

          <div className="s03-inline-error-slot" aria-live="polite">
            {hasInlineError && (
              <p
                id={`${inputId}-inline-error`}
                role="alert"
                className="s03-inline-error m-0"
              >
                {state.error}
              </p>
            )}
          </div>

          {(shouldShowReload || ['submitting', 'reloading'].includes(state.phase)) && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-[var(--atelier-seam-subtle)] pt-3">
              {shouldShowReload && (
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
              )}
              {['submitting', 'reloading'].includes(state.phase) && (
                <button
                  type="button"
                  onClick={() => controller.cancelRequest()}
                  className="s03-btn-tactile inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)] px-4 py-1.5 text-xs font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-surface-sand)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Dừng chờ</span>
                </button>
              )}
            </div>
          )}
        </form>

        <div className="flex justify-center pt-1">
          <SourceTemplateDownloads inline />
        </div>
      </div>
    </div>
  );
}
