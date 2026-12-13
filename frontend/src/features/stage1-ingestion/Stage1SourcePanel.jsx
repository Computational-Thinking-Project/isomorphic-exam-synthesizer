import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  KeyRound,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import { isPdfSource } from './pdfSourceMarker.js';
import { ingestFile, ingestText, isPdfIngestFile, MAX_INGEST_TEXT_LENGTH, reconcilePdfIngest, validateIngestFile, validateIngestText } from '../../services/ingestion.js';
import { getSessionDetail } from '../../services/sessions.js';
import { confirmSource, getSourceArtifactStatus, isSourceUuid, retrySourceArtifacts } from '../../services/sourceConfirmation.js';
import { useAuthStore } from '../auth/authStore.js';
import { sourcePaperclip } from '../paper-motion/sourcePaperAssets.js';
import { createConfirmationIntentStore } from './confirmationIntent.js';
import { createPdfIngestIntentStore } from './pdfIngestIntent.js';
import { createSourceIngestionController } from './sourceIngestion.js';
import BlueprintStatusCard from './BlueprintStatusCard.jsx';
import SourceQuestionPreview from './SourceQuestionPreview.jsx';
import SourceQuestionEditor from './SourceQuestionEditor.jsx';
import SourceEditorLeaveGuard from './SourceEditorLeaveGuard.jsx';
import { createSourceWriteIntentStore } from './sourceWriteIntent.js';
import { updateSourceQuestion, reconcileSourceWrite } from '../../services/sourceQuestions.js';
import Stage1FlowStepper from './Stage1FlowStepper.jsx';
import S03UploadDesk from './S03UploadDesk.jsx';
import { resolveS03StepperStep, resolveS03WorkspaceMode, S03_WORKSPACE_MODES } from './s03WorkspaceState.js';
import { useS03PaperMotion } from './useS03PaperMotion.js';
import { readIncompleteError } from './stage1Errors.js';
import IncompleteContentDialog from './IncompleteContentDialog.jsx';

const buttonClass =
  'source-pill-btn inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const primaryButtonClass =
  'source-cta-cobalt inline-flex items-center justify-center gap-1.5 rounded-full bg-highlight px-5 py-2.5 text-sm font-semibold text-white ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const retryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#b43c2e]/35 bg-[#b43c2e] px-4 py-2 text-sm font-semibold text-white ' +
  'hover:bg-[#993024] disabled:cursor-not-allowed disabled:opacity-50 transition-colors';

function fileExtensionBadge(filename) {
  if (typeof filename !== 'string') return 'FILE';
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toUpperCase() || 'FILE' : 'FILE';
}

export default function Stage1SourcePanel({ detail, isCurrent, onConfirmed, onSourceStateChange, headerSlot = null, viewSourceOnly = false }) {
  const inputId = useId();
  const [controller] = useState(() => createSourceIngestionController({
    initialDetail: detail,
    updateSourceQuestion,
    reconcileSourceWrite,
    sourceWriteStore: createSourceWriteIntentStore(useAuthStore.getState().session?.user.id, detail.id),
    ingestText,
    ingestFile,
    load: getSessionDetail,
    reconcilePdfIngest,
    pdfIntentStore: createPdfIngestIntentStore(useAuthStore.getState().session?.user.id, detail.id),
    validateText: validateIngestText,
    validateFile: validateIngestFile,
    isCurrent,
    confirmSource,
    readArtifacts: getSourceArtifactStatus,
    retryArtifacts: retrySourceArtifacts,
    onConfirmed,
    confirmationStore: createConfirmationIntentStore(useAuthStore.getState().session?.user.id, detail.id),
    initialMode: 'file',
  }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const editTrigger = useRef(null);
  const editingOriginal = useRef(null);
  const previousEditor = useRef(null);
  useLayoutEffect(() => {
    if (previousEditor.current && !state.editingQuestionId) editTrigger.current?.focus();
    previousEditor.current = state.editingQuestionId;
  }, [state.editingQuestionId]);
  const markEditorDirty = useCallback(dirty => controller.setEditorDirty(dirty), [controller]);
  const closeEditor = () => {
    if (state.editorDirty && !window.confirm('Bỏ các chỉnh sửa câu hỏi chưa lưu?')) return;
    controller.closeEditor();
  };
  const saveEditor = async payload => {
    await controller.saveQuestion(payload);
  };
  useLayoutEffect(() => {
    onSourceStateChange?.({ sessionId: state.detail.id, sourceRevision: state.detail.source_revision,
      status: state.detail.status });
    return () => onSourceStateChange?.(null);
  }, [onSourceStateChange, state.detail.id, state.detail.source_revision, state.detail.status]);
  const [dismissedCause, setDismissedCause] = useState(null);
  const [replacingSource, setReplacingSource] = useState(false);
  const [mobileTab, setMobileTab] = useState('input');
  const [isDragging, setIsDragging] = useState(false);
  const textInput = useRef(null);
  const fileInput = useRef(null);
  const uploadPaperRef = useRef(null);
  const readerCardRef = useRef(null);
  const sidebarRef = useRef(null);
  const pendingFocus = useRef(null);
  const incomplete = useMemo(() => readIncompleteError(state.cause), [state.cause]);
  const dialogOpen = incomplete !== null && dismissedCause !== state.cause && controller.canSubmit();
  useEffect(() => {
    void controller.restoreConfirmation();
    return () => controller.dispose();
  }, [controller]);
  useEffect(() => {
    if (!pendingFocus.current) return;
    const target = pendingFocus.current === 'file' ? fileInput.current : textInput.current;
    pendingFocus.current = null;
    if (controller.canSubmit()) target?.focus();
  }, [controller, state.mode, dismissedCause]);
  const retryInProgress = state.retryAccepted || state.retryOutcomeUnknown;
  const preparing = state.detail.status === 'blueprinted' && !state.canonicalReady
    && (!state.canonicalStatus || ['pending', 'running'].includes(state.canonicalStatus) || retryInProgress || state.retryUnresolved)
    && !state.unavailable;
  useEffect(() => {
    if (!preparing) return;
    // Controller guards prevent overlapping requests and stale account/session updates.
    const timer = setInterval(() => void controller.checkCanonicalStatus(), 2000);
    return () => clearInterval(timer);
  }, [controller, preparing]);

  const proceededBlueprint = useRef(null);
  useEffect(() => {
    if (viewSourceOnly || state.detail.status !== 'blueprinted' || !state.canonicalReady || state.phase !== 'idle'
        || state.retryAccepted || state.retryOutcomeUnknown || state.retryUnresolved || state.unavailable) return;
    const key = `${state.detail.id}:${state.detail.source_revision}`;
    if (proceededBlueprint.current === key) return;
    proceededBlueprint.current = key;
    controller.proceedToStage2();
  }, [controller, viewSourceOnly, state.canonicalReady, state.detail.id, state.detail.source_revision,
    state.detail.status, state.phase, state.retryAccepted, state.retryOutcomeUnknown,
    state.retryUnresolved, state.unavailable]);

  const busy = state.phase !== 'idle';
  const readOnly = state.detail.status !== 'draft';
  const inputDisabled = busy || readOnly || state.unavailable || Boolean(state.editingQuestionId)
    || state.sourceWritePending || state.sourceWriteStorageError;
  const uploadPercent = state.upload?.total === null || !state.upload ? undefined
    : Math.min(100, Math.floor(state.upload.loaded / state.upload.total * 100));
  const chooseInput = (mode) => {
    if (!controller.canSubmit()) return;
    pendingFocus.current = mode;
    setDismissedCause(state.cause);
    setIsDragging(false);
    controller.setMode(mode);
    // Keep the single picker mounted so this click stays in the user's gesture, even from text mode.
    if (mode === 'file') fileInput.current?.click();
  };

  const questionCount = state.detail.source_questions?.length ?? 0;
  const workspaceMode = resolveS03WorkspaceMode({
    status: state.detail.status,
    questionCount,
    replacingSource: replacingSource && state.detail.status === 'draft',
  });
  const stepperStep = resolveS03StepperStep(workspaceMode);
  const isUploadDesk = workspaceMode === S03_WORKSPACE_MODES.UPLOAD;
  const { captureUploadRect } = useS03PaperMotion({
    workspaceMode,
    uploadPaperRef,
    readerCardRef,
    sidebarRef,
  });
  const charCount = [...state.text].length;
  const nearCharLimit = charCount > Math.floor(MAX_INGEST_TEXT_LENGTH * 0.9);
  const overCharLimit = charCount > MAX_INGEST_TEXT_LENGTH;
  const missingRevision = !readOnly && questionCount > 0 && !isSourceUuid(state.detail.source_revision);
  const hasServerOrSyncError = Boolean(
    state.error && state.cause?.code !== 'ERR_INGEST_INPUT'
  );
  const shouldShowReload = !busy && Boolean(
    state.uncertain
    || state.requiresReload
    || state.unavailable
    || state.confirmationPending
    || hasServerOrSyncError
    || state.confirmationError
    || state.pdfPending
    || state.sourceWritePending
    || state.sourceWriteStorageError
    || missingRevision
  );

  const statusText = state.phase === 'submitting' ? state.upload
    ? state.upload.complete ? (isPdfIngestFile(state.file) ? 'Đã tải tệp lên. Đang đọc PDF…' : 'Đã tải tệp lên. Đang xử lý nguồn…')
      : `Đang tải tệp lên${uploadPercent === undefined ? '…' : `: ${uploadPercent}%…`}`
    : 'Đang gửi và xử lý nguồn…'
    : state.phase === 'reloading' ? 'Đang đọc lại nguồn đã lưu…'
      : state.phase === 'confirming' ? 'Đang xác nhận đề nguồn…'
        : state.phase === 'reconciling_pdf' ? 'Đang đối soát lượt nạp PDF…'
          : state.phase === 'reconciling' ? 'Đang kiểm tra kết quả xác nhận…'
            : state.phase === 'retrying_canonical' ? 'Đang yêu cầu chuẩn bị lại cấu trúc đề…' : state.message;

  const canConfirmReady = controller.canConfirm();
  const ingestIsPrimary = questionCount === 0 || state.isInputDirty;
  const confirmHelpText = state.isInputDirty
    ? 'Nội dung đã thay đổi. Nạp lại để cập nhật bản đọc.'
    : state.retryConfirmation
      ? 'Chưa thấy kết quả xác nhận. Bạn có thể thử lại lần xác nhận trước.'
      : missingRevision
        ? 'Bản đề này chưa thể xác nhận. Hãy đọc lại nguồn đã lưu.'
        : questionCount > 0
          ? 'Xác nhận bản đề đang hiển thị. Nếu đã sửa nội dung nhập, hãy nạp lại trước khi xác nhận.'
          : null;
  const hasConfirmWarning = state.isInputDirty || state.retryConfirmation || missingRevision;
  const showPanelFooter = (!readOnly && hasConfirmWarning && Boolean(confirmHelpText))
    || controller.canRecoverStorage();

  const handleFormSubmit = (event) => {
    event.preventDefault();
    if (!controller.canSubmit()) return;
    if (state.hasManualEdits && !window.confirm('Nạp lại nguồn sẽ thay thế các chỉnh sửa câu hỏi đã lưu. Tiếp tục?')) return;
    captureUploadRect();
    setDismissedCause(null);
    setReplacingSource(false);
    void controller.submit();
  };

  const inlineIngestError = isUploadDesk && state.error && state.cause?.code === 'ERR_INGEST_INPUT';

  return (
    <section
      aria-label="Nhập nguồn đề"
      data-s03-mode={workspaceMode}
      className="flex h-full min-h-0 flex-1 flex-col gap-3"
    >
      <div className="s03-topbar flex shrink-0 flex-wrap items-center justify-between gap-3">
        <Link
          to="/dashboard"
          className="s03-back-link"
        >
          <ArrowLeft className="h-[15px] w-[15px]" strokeWidth={1.8} aria-hidden="true" />
          <span>Tổng quan</span>
        </Link>
        <Stage1FlowStepper currentStep={stepperStep} />
      </div>

      <SourceEditorLeaveGuard blocked={state.editorDirty || state.sourceWritePending} />

      {isUploadDesk ? (
        <S03UploadDesk
          inputId={inputId}
          headerSlot={headerSlot}
          state={state}
          controller={controller}
          inputDisabled={inputDisabled}
          busy={busy}
          shouldShowReload={shouldShowReload}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
          fileInputRef={fileInput}
          textInputRef={textInput}
          uploadPaperRef={uploadPaperRef}
          onBackToReview={questionCount > 0 && replacingSource ? () => {
            setReplacingSource(false);
            setIsDragging(false);
          } : null}
          onSubmitForm={handleFormSubmit}
        />
      ) : (
        <>
          {!readOnly && (
        <div className="flex md:hidden rounded-xl border border-[#1d1813]/10 bg-[#fbf7ee] p-1 shrink-0" role="group" aria-label="Vùng làm việc">
          <button
            type="button"
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              mobileTab === 'input' ? 'bg-highlight text-white' : 'text-[#6f685b] hover:text-[#1d1813]'
            }`}
            aria-pressed={mobileTab === 'input'}
            onClick={() => setMobileTab('input')}
          >
            Bộ nạp nguồn
          </button>
          <button
            type="button"
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              mobileTab === 'preview' ? 'bg-highlight text-white' : 'text-[#6f685b] hover:text-[#1d1813]'
            }`}
            aria-pressed={mobileTab === 'preview'}
            onClick={() => setMobileTab('preview')}
          >
            {`Bản đọc (${questionCount} câu)`}
          </button>
        </div>
      )}

      <div className="grid h-full min-h-0 flex-1 grid-cols-1 md:grid-cols-12 gap-[clamp(20px,3vw,42px)]">
        {/* Left 4 columns: Paper Atelier source ingestion controls */}
        <div
          ref={sidebarRef}
          className={`source-controls-column md:col-span-4 z-10 min-h-0 ${
            readOnly || mobileTab === 'input' ? 'flex flex-col' : 'hidden md:flex md:flex-col'
          }`}
        >
          <div data-source-controls className="flex flex-col gap-[clamp(10px,1.5vh,16px)]">
            {headerSlot}

            {!readOnly && (
              <form
                id={`${inputId}-form`}
                aria-label="Nhập nguồn"
                className="flex flex-col gap-[clamp(10px,1.4vh,14px)]"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!controller.canSubmit()) return;
                  if (state.hasManualEdits && !window.confirm('Nạp lại nguồn sẽ thay thế các chỉnh sửa câu hỏi đã lưu. Tiếp tục?')) return;
                  setDismissedCause(null);
                  void controller.submit();
                }}
              >
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#1d1813]/10">
                  <div role="group" aria-label="Cách nhập nguồn" className="flex items-end gap-6">
                    <button
                      type="button"
                      className="flex flex-col items-center gap-2 bg-transparent border-0 p-0 disabled:opacity-50"
                      aria-pressed={state.mode === 'file'}
                      disabled={inputDisabled}
                      onClick={() => controller.setMode('file')}
                    >
                      <span className={`inline-flex items-center gap-1.5 text-[14px] leading-[1.2] ${
                        state.mode === 'file' ? 'font-semibold text-[#1d1813]' : 'font-medium text-[#6f685b]'
                      }`}>
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tải tệp</span>
                      </span>
                      <span className={`h-[2px] w-[62px] rounded-[2px] ${state.mode === 'file' ? 'bg-[#aa6627]' : 'bg-transparent'}`} />
                    </button>

                    <button
                      type="button"
                      className="flex flex-col items-center gap-2 bg-transparent border-0 p-0 disabled:opacity-50"
                      aria-pressed={state.mode === 'text'}
                      disabled={inputDisabled}
                      onClick={() => {
                        setIsDragging(false);
                        controller.setMode('text');
                      }}
                    >
                      <span className={`inline-flex items-center gap-1.5 text-[14px] leading-[1.2] ${
                        state.mode === 'text' ? 'font-semibold text-[#1d1813]' : 'font-medium text-[#6f685b]'
                      }`}>
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nhập trực tiếp</span>
                      </span>
                      <span className={`h-[2px] w-[96px] rounded-[2px] ${state.mode === 'text' ? 'bg-[#aa6627]' : 'bg-transparent'}`} />
                    </button>
                  </div>

                  {state.mode === 'text' && (
                    <span
                      className={`pb-2 text-xs font-medium tabular-nums ${
                        overCharLimit ? 'text-[#b43c2e] font-semibold' : nearCharLimit ? 'text-[#8c5828]' : 'text-[#6f685b]'
                      }`}
                    >
                      {charCount.toLocaleString('vi-VN')} / 100.000 ký tự
                    </span>
                  )}
                </div>

                {state.mode === 'text' && (
                  <div className="flex flex-col gap-2">
                    <div>
                      <label htmlFor={inputId} className="sr-only">
                        Nhập trực tiếp
                      </label>
                      <p id={`${inputId}-help`} className="sr-only">
                        Tối đa 100.000 ký tự. Đề và đáp án phải có trong cùng nội dung nhập.
                      </p>
                    </div>
                    <textarea
                      ref={textInput}
                      id={inputId}
                      value={state.text}
                      onChange={(event) => controller.setText(event.target.value)}
                      disabled={inputDisabled}
                      rows={5}
                      aria-describedby={`${inputId}-help${state.error ? ` ${inputId}-error` : ''}`}
                      aria-invalid={state.cause?.code === 'ERR_INGEST_INPUT'}
                      placeholder="Dán hoặc nhập đề thi (1–20 câu, kèm phương án A–D và đáp án đúng) tại đây…"
                      className="source-scrollbar max-h-[24vh] min-h-[120px] w-full resize-none rounded-[12px] border border-[#1d1813]/15 bg-[#fbf7ee] p-3.5 text-[14px] leading-[1.55] text-[#1d1813] outline-none focus:border-[#aa6627]"
                    />
                  </div>
                )}

                <div
                  hidden={state.mode !== 'file'}
                  className={
                    state.mode === 'file'
                      ? `relative flex flex-col gap-2.5 rounded-[16px] border border-dashed p-4 transition-colors ${
                          isDragging
                            ? 'border-[#304c9d] bg-[#efe8d9]/80'
                            : 'border-[#af8e68]/60 bg-[#fbf7ee]/75 hover:bg-[#fbf7ee]'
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
                  <div className="space-y-1">
                    <label htmlFor={`${inputId}-file`} className="text-[13.5px] font-semibold text-[#1d1813]">
                      Chọn hoặc kéo thả một tệp đề nguồn
                    </label>
                    <p id={`${inputId}-file-help`} className="m-0 text-[12.5px] leading-relaxed text-[#6f685b]">
                      DOCX, TeX, MD hoặc PDF, tối đa 10 MiB. DOCX, TeX, MD phải soạn theo đúng đề mẫu. PDF tối đa 10 trang, 20 câu. Chưa hỗ trợ câu hình học hoặc đồ thị trong PDF.
                    </p>
                  </div>

                  <input
                    ref={fileInput}
                    id={`${inputId}-file`}
                    type="file"
                    accept=".docx,.tex,.md,.pdf"
                    disabled={inputDisabled}
                    className="w-full min-w-0 bg-transparent p-0 text-xs text-[#6f685b] file:mr-2.5 file:min-h-9 file:py-1.5 file:px-3.5 file:rounded-full file:border-0 file:bg-[#efe8d9] file:text-xs file:font-semibold file:text-[#1d1813] hover:file:bg-[#e5dccb]"
                    aria-describedby={`${inputId}-file-help${state.error ? ` ${inputId}-error` : ''}`}
                    aria-invalid={state.cause?.code === 'ERR_INGEST_INPUT'}
                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? []);
                      // Reset the native selection so the same file can fire change after editing/retrying.
                      event.target.value = '';
                      if (files.length) controller.selectFiles(files);
                    }}
                  />

                  {state.file ? (
                    <div className="pt-2">
                      <div className="source-paper-card relative flex items-center justify-between gap-2 pl-5 pr-3.5 pt-4 pb-3.5">
                        <img
                          src={sourcePaperclip}
                          alt=""
                          aria-hidden="true"
                          className="absolute left-5 -top-3 w-[16px] h-[30px] pointer-events-none"
                        />
                        <div className="flex min-w-0 flex-col gap-0.5 pr-2">
                          <span className="text-[11px] font-bold tracking-[1.1px] text-[#aa6627]">
                            {fileExtensionBadge(state.file.name)}
                          </span>
                          <span className="text-[13.5px] font-semibold text-[#1d1813] break-all">
                            {state.file.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="shrink-0 min-h-9 rounded-full bg-[#efe8d9] px-3.5 py-1.5 text-xs font-semibold text-[#48443b] hover:bg-[#e5dccb] hover:text-[#1d1813] disabled:opacity-50"
                          disabled={inputDisabled}
                          onClick={() => controller.clearFile()}
                        >
                          Bỏ chọn tệp
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="m-0 text-xs text-[#6f685b]">Chưa chọn tệp.</p>
                  )}

                  {state.file && isPdfIngestFile(state.file) && (
                    <div
                      role="note"
                      data-testid="pdf-ai-warning"
                      className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <p className="m-0">
                        <strong>PDF được trích xuất bằng AI nên có thể sai sót.</strong> Đề bài, công thức, phương án
                        hoặc đáp án có thể bị chép sai; hãy kiểm tra kỹ từng câu trước khi xác nhận. Để chính xác nhất,
                        hãy dùng Word, LaTeX hoặc Markdown theo đề mẫu.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    form={`${inputId}-form`}
                    className={ingestIsPrimary ? primaryButtonClass : buttonClass}
                    disabled={!controller.canSubmit()}
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Nạp nguồn</span>
                  </button>

                  {shouldShowReload && (
                    <button
                      type="button"
                      className={retryButtonClass}
                      disabled={busy}
                      onClick={() => void controller.reload()}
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
                      className={buttonClass}
                      onClick={() => controller.cancelRequest()}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Dừng chờ</span>
                    </button>
                  )}
                </div>

                {/* Format hint sits below the submit row so opening it never hides "Nạp nguồn". */}
                {state.mode === 'text' && (
                  <details className="rounded-xl border border-[#1d1813]/10 bg-[#fbf7ee]/80 px-3 py-2 text-xs text-[#6f685b]">
                    <summary className="font-semibold text-[#48443b] select-none">
                      Gợi ý định dạng đề nguồn chuẩn
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-[#1d1813]/10 bg-[#f7f3e8] p-2.5 font-mono text-[11px] leading-relaxed text-[#1d1813]">
                      {'Câu 1: Rút gọn $\\frac{x^2-9}{x-3}$, với $x \\neq 3$.\nA. $x-3$\nB. $x+3$\nC. $x$\nD. $3$\n\nĐáp án:\n1. B'}
                    </pre>
                    <p className="mt-2 text-[11px] leading-relaxed text-[#6f685b]">
                      Gom đáp án thành một mục "Đáp án:" ở cuối đề (1. A, 2. C…) hoặc in đậm nhãn phương án đúng (ví dụ **B.**). Không ghi "Đáp án: X" riêng dưới từng câu.
                    </p>
                  </details>
                )}
              </form>
            )}

            {readOnly && shouldShowReload && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={retryButtonClass}
                  disabled={busy}
                  onClick={() => void controller.reload()}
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

            {!statusText && !state.upload && (
              <p role="status" aria-live="polite" className="sr-only" />
            )}
          </div>
        </div>

        {/* Right 8 columns: Paper Atelier manuscript reader */}
        <div
          className={`source-reader-column source-reader-column--progress md:col-span-8 min-h-0 z-10 ${
            readOnly || mobileTab === 'preview' ? 'flex flex-col' : 'hidden md:flex md:flex-col'
          }`}
        >
          <div ref={readerCardRef} className="source-reader flex flex-col overflow-hidden">
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-[clamp(20px,2.4vw,34px)] py-3.5 border-b border-[#1d1813]/[0.07]">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <h2 className="m-0 text-[18px] font-bold tracking-[-0.01em] text-[#1d1813]">
                  Bản đọc đề nguồn
                </h2>
                <span className="text-[14px] text-[#6f685b]">
                  {`${questionCount} câu nguồn`}
                </span>
              </div>

              {!readOnly && questionCount > 0 && (
                <button
                  type="button"
                  className={
                    state.retryConfirmation
                      ? 'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#aa6627]/35 bg-[#efe8d9] px-4 py-2 text-sm font-semibold text-[#8c5828] hover:bg-[#e5dccb] disabled:cursor-not-allowed disabled:opacity-50 transition-colors'
                      : ingestIsPrimary
                        ? buttonClass
                        : primaryButtonClass
                  }
                  disabled={dialogOpen || !canConfirmReady}
                  aria-describedby={`${inputId}-confirm-help`}
                  onClick={() => { if (!dialogOpen) void controller.confirm(); }}
                >
                  {state.retryConfirmation ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Thử xác nhận lại</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Xác nhận đề gốc và tiếp tục</span>
                      <ArrowRight className="source-cta-arrow h-3.5 w-3.5" aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </header>

            <div data-s03-reader-body className="source-scrollbar min-h-0 flex-1 overflow-y-auto px-[clamp(20px,2.4vw,34px)] py-5 flex flex-col gap-4">
              {state.isInputDirty && (
                <div role="status" className="shrink-0 flex items-start gap-2.5 rounded-xl border border-[#aa6627]/30 bg-[#efe8d9] p-3 text-xs text-[#8c5828] font-medium">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-bold block mb-0.5">Nguồn đã thay đổi — bản đọc chưa cập nhật</span>
                    <span>Nội dung đã thay đổi. Nạp lại để cập nhật bản đọc.</span>
                    <button type="button" className={`${buttonClass} mt-2`}
                      disabled={inputDisabled} onClick={() => controller.useSavedSource()}>
                      Bỏ đầu vào chưa nạp, dùng bản đã lưu
                    </button>
                  </div>
                </div>
              )}

              {state.detail.status === 'blueprinted' && (
                <BlueprintStatusCard
                  status={state.canonicalStatus}
                  failureCode={state.canonicalFailureCode}
                  ready={state.canonicalReady}
                  retryAccepted={state.retryAccepted}
                  retryOutcomeUnresolved={state.retryUnresolved}
                  retrySending={state.phase === 'retrying_canonical'}
                  retryOutcomeUnknown={state.retryOutcomeUnknown}
                  progress={state.canonicalProgress}
                  questionCount={questionCount}
                  busy={busy}
                  onRetry={() => void controller.retryCanonical()}
                  showContinue={viewSourceOnly && !state.unavailable}
                  onProceed={event => controller.proceedToStage2(event)}
                />
              )}

              {state.unavailable ? (
                <div className="rounded-xl border border-[#1d1813]/10 bg-[#f7f3e8] p-5 text-sm text-[#6f685b] flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#b43c2e]" aria-hidden="true" />
                  <p className="m-0">Chưa thể hiển thị nguồn. Hãy kiểm tra lại quyền truy cập phiên.</p>
                </div>
              ) : (
                <SourceQuestionPreview questions={state.editingQuestionId && editingOriginal.current
                  && !state.detail.source_questions.some(q => q.id === state.editingQuestionId)
                  ? [...state.detail.source_questions, editingOriginal.current] : state.detail.source_questions} embedded
                  fromPdf={state.sourceFromPdf || isPdfSource(state.detail.id, state.detail.source_revision)}
                  editable={!readOnly} disabled={!controller.canEdit()}
                  editingQuestionId={!readOnly ? state.editingQuestionId : null}
                  onEdit={(questionId, event) => {
                    editTrigger.current = event.currentTarget;
                    editingOriginal.current = state.detail.source_questions.find(q => q.id === questionId);
                    controller.openEditor(questionId);
                  }}
                  renderEditor={question => <SourceQuestionEditor key={question.id} question={question}
                    saving={state.phase === 'saving_source'}
                    disabled={busy || state.sourceWritePending || state.sourceWriteStorageError}
                    conflict={state.editorConflict} errors={{ form: state.editorError }}
                    onSave={saveEditor} onCancel={closeEditor} onDirtyChange={markEditorDirty} />}
                />
              )}
            </div>

            {!readOnly && confirmHelpText && !hasConfirmWarning && (
              <p id={`${inputId}-confirm-help`} className="sr-only">{confirmHelpText}</p>
            )}

            {showPanelFooter && (
              <footer className="shrink-0 border-t border-[#1d1813]/[0.07] bg-[#f7f3e8]/65 px-[clamp(20px,2.4vw,34px)] py-3 flex flex-wrap items-center justify-between gap-2">
                {!readOnly && confirmHelpText && hasConfirmWarning && (
                  <p
                    id={`${inputId}-confirm-help`}
                    className="m-0 text-xs leading-relaxed font-medium text-[#8c5828]"
                  >
                    {confirmHelpText}
                  </p>
                )}

                {controller.canRecoverStorage() && (
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => void controller.recoverConfirmationStorage()}
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Khôi phục thông tin xác nhận</span>
                  </button>
                )}
              </footer>
            )}
          </div>
        </div>
      </div>
        </>
      )}

      <AtelierToastStack>
        {(statusText || state.upload) && (
          <AtelierToast tone={busy && state.phase !== 'checking_status' ? 'loading' : 'success'} resetKey={statusText}>
            <p>{statusText}</p>
            {state.upload && (
              <progress
                aria-label="Tiến độ tải tệp lên"
                className="w-full h-1.5 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[#efe8d9] [&::-webkit-progress-value]:bg-[#304c9d] [&::-moz-progress-bar]:bg-[#304c9d]"
                max="100"
                value={uploadPercent}
              />
            )}
          </AtelierToast>
        )}
        {state.error && !inlineIngestError && (
          <AtelierToast
            id={`${inputId}-error`}
            tone="error"
            role="alert"
            resetKey={state.error}
            ariaHidden={dialogOpen || undefined}
          >
            <p>{state.error}</p>
          </AtelierToast>
        )}
        {state.confirmationError && (
          <AtelierToast tone="error" role="alert">
            <p>{state.confirmationError}</p>
          </AtelierToast>
        )}
        {state.canonicalError && (
          <AtelierToast
            tone="error"
            role="alert"
            actions={state.unavailable && !busy ? (
              <button
                type="button"
                className="atelier-toast-action"
                disabled={busy}
                onClick={() => void controller.checkCanonicalStatus()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kiểm tra trạng thái</span>
              </button>
            ) : null}
          >
            <p>{state.canonicalError}</p>
          </AtelierToast>
        )}
      </AtelierToastStack>

      <IncompleteContentDialog
        open={dialogOpen}
        errors={incomplete?.errors ?? []}
        onClose={() => setDismissedCause(state.cause)}
        onChooseFile={() => chooseInput('file')}
        onSwitchToText={() => chooseInput('text')}
      />
    </section>
  );
}
