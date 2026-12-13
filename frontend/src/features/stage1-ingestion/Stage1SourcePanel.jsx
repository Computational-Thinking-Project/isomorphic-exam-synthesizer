import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import { isPdfSource } from './pdfSourceMarker.js';
import { ingestFile, ingestText, isPdfIngestFile, reconcilePdfIngest, validateIngestFile, validateIngestText } from '../../services/ingestion.js';
import { getSessionDetail } from '../../services/sessions.js';
import { confirmSource, getSourceArtifactStatus, isSourceUuid, retrySourceArtifacts } from '../../services/sourceConfirmation.js';
import { useAuthStore } from '../auth/authStore.js';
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
import S03ReviewSidebar from './S03ReviewSidebar.jsx';
import S03QuestionNavigator from './S03QuestionNavigator.jsx';
import { useQuestionScrollSpy } from './useQuestionScrollSpy.js';
import { summarizeSourceSignals } from './sourceQuestionSignals.js';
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
  const readerScrollRef = useRef(null);
  const preservedScrollTopRef = useRef(null);
  useLayoutEffect(() => {
    const readerScroll = readerScrollRef.current;
    if (readerScroll && preservedScrollTopRef.current !== null) {
      readerScroll.scrollTop = preservedScrollTopRef.current;
      if (!state.editingQuestionId) {
        preservedScrollTopRef.current = null;
      }
    }
    if (previousEditor.current && !state.editingQuestionId) editTrigger.current?.focus();
    previousEditor.current = state.editingQuestionId;
  }, [state.editingQuestionId, state.detail.source_questions]);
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
  const [filterWarningsOnly, setFilterWarningsOnly] = useState(false);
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
    setReplacingSource(true);
    controller.setMode(mode);
    // Keep the single picker mounted so this click stays in the user's gesture, even from text mode.
    if (mode === 'file') fileInput.current?.click();
  };

  const questionCount = state.detail.source_questions?.length ?? 0;
  const workspaceMode = resolveS03WorkspaceMode({
    status: state.detail.status,
    questionCount,
  });
  const stepperStep = resolveS03StepperStep(workspaceMode);
  const isUploadDesk = workspaceMode === S03_WORKSPACE_MODES.UPLOAD;
  const isReviewDesk = workspaceMode === S03_WORKSPACE_MODES.REVIEW;
  const sourceQuestions = useMemo(
    () => (Array.isArray(state.detail.source_questions) ? state.detail.source_questions : []),
    [state.detail.source_questions],
  );
  const signalsSummary = useMemo(
    () => summarizeSourceSignals(sourceQuestions, state.editedQuestionIds),
    [sourceQuestions, state.editedQuestionIds],
  );
  const displayedQuestions = useMemo(() => {
    if (!isReviewDesk || !filterWarningsOnly) return sourceQuestions;
    return sourceQuestions.filter((q) => signalsSummary.signalsById[q.id]?.needsAttention);
  }, [filterWarningsOnly, isReviewDesk, signalsSummary.signalsById, sourceQuestions]);
  const questionIds = useMemo(
    () => displayedQuestions.map((q) => q.id),
    [displayedQuestions],
  );
  const [activeQuestionId, selectActiveQuestion] = useQuestionScrollSpy({
    scrollRootRef: readerScrollRef,
    questionIds,
    enabled: isReviewDesk,
  });
  const handleSelectNavigatorQuestion = useCallback((id) => {
    selectActiveQuestion(id);
    const root = readerScrollRef.current;
    const target = root?.querySelector(`[data-question-id="${id}"]`);
    if (target && typeof target.scrollIntoView === 'function') {
      const reduced = typeof window !== 'undefined'
        && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  }, [selectActiveQuestion]);
  const { captureUploadRect } = useS03PaperMotion({
    workspaceMode,
    uploadPaperRef,
    readerCardRef,
    sidebarRef,
  });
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

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    if (!controller.canSubmit()) return;
    if (state.hasManualEdits && !window.confirm('Nạp lại nguồn sẽ thay thế các chỉnh sửa câu hỏi đã lưu. Tiếp tục?')) return;
    captureUploadRect();
    setDismissedCause(null);
    await controller.submit();
    const after = controller.getSnapshot();
    if (!after.error && !after.uncertain && !after.requiresReload && !after.pdfPending) {
      setReplacingSource(false);
    }
  };

  const inlineIngestError = isUploadDesk && state.error && state.cause?.code === 'ERR_INGEST_INPUT';
  const sourceLabel = state.sourceFromPdf || isPdfSource(state.detail.id, state.detail.source_revision)
    ? (state.file?.name || 'Tệp PDF đã trích xuất')
    : (state.file?.name || state.detail.source_filename || 'Đề nguồn đã lưu');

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
                Điều hướng
              </button>
              <button
                type="button"
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  mobileTab === 'preview' ? 'bg-highlight text-white' : 'text-[#6f685b] hover:text-[#1d1813]'
                }`}
                aria-pressed={mobileTab === 'preview'}
                onClick={() => setMobileTab('preview')}
              >
                {`Đề gốc (${questionCount} câu)`}
              </button>
            </div>
          )}

          <div className="s03-adaptive-split">
        {/* Left ~30%: Adaptive sidebar (Review Sidebar in S03B; Preparation Sidebar in S03C) */}
        <div
          ref={sidebarRef}
          className={`s03-sidebar-column source-controls-column z-10 min-h-0 ${
            readOnly || mobileTab === 'input' ? 'flex flex-col' : 'hidden md:flex md:flex-col'
          }`}
        >
          {isReviewDesk ? (
            <S03ReviewSidebar
              inputId={inputId}
              headerSlot={headerSlot}
              questionCount={questionCount}
              warningCount={signalsSummary.warningCount}
              sourceLabel={sourceLabel}
              replacingSource={replacingSource}
              onToggleReplaceSource={(next) => {
                setReplacingSource(next);
                setIsDragging(false);
              }}
              state={state}
              controller={controller}
              inputDisabled={inputDisabled}
              busy={busy}
              shouldShowReload={shouldShowReload}
              isDragging={isDragging}
              setIsDragging={setIsDragging}
              fileInputRef={fileInput}
              textInputRef={textInput}
              onSubmitForm={handleFormSubmit}
              filterSlot={(signalsSummary.warningCount > 0 || filterWarningsOnly) ? (
                <button
                  type="button"
                  aria-pressed={filterWarningsOnly}
                  onClick={() => setFilterWarningsOnly((prev) => !prev)}
                  className={`s03-btn-tactile flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
                    filterWarningsOnly
                      ? 'border-[#a66b32] bg-[#fbf3e4] text-[#7c4d1e]'
                      : 'border-[#251d16]/12 bg-[#fffcf5] text-[#48443b] hover:bg-[#efe8d9]'
                  }`}
                >
                  <span>Chỉ xem câu cần sửa</span>
                  <span className="s03-tabular rounded-full bg-[#efe8d9] px-2 py-0.5 text-[11px] text-[#251d16]">
                    {signalsSummary.warningCount}
                  </span>
                </button>
              ) : null}
              navigatorSlot={(
                <S03QuestionNavigator
                  questions={sourceQuestions}
                  activeQuestionId={activeQuestionId}
                  signalsById={signalsSummary.signalsById}
                  onSelectQuestion={(id) => {
                    if (filterWarningsOnly && !signalsSummary.signalsById[id]?.needsAttention) {
                      setFilterWarningsOnly(false);
                    }
                    handleSelectNavigatorQuestion(id);
                  }}
                />
              )}
            />
          ) : (
            <div data-source-controls className="flex flex-col gap-[clamp(10px,1.5vh,16px)]">
              {headerSlot}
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
            </div>
          )}

          {!statusText && !state.upload && (
            <p role="status" aria-live="polite" className="sr-only" />
          )}
        </div>

        {/* Right ~70%: Paper Atelier manuscript reader */}
        <div
          className={`s03-reader-column source-reader-column source-reader-column--progress min-h-0 z-10 ${
            readOnly || mobileTab === 'preview' ? 'flex flex-col' : 'hidden md:flex md:flex-col'
          }`}
        >
          <div ref={readerCardRef} className="source-reader flex flex-col overflow-hidden">
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-[clamp(20px,2.4vw,34px)] py-3.5 border-b border-[#251d16]/[0.08]">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <h2 className="m-0 text-[17px] font-bold tracking-[-0.01em] text-[#251d16]">
                  {readOnly ? 'Đề gốc đã xác nhận' : 'Đề gốc'}
                </h2>
                <span className="s03-tabular rounded-full bg-[#efe8d9] px-2.5 py-0.5 text-[12px] font-semibold text-[#74695c]">
                  {`${questionCount} câu`}
                </span>
              </div>
            </header>

            <div ref={readerScrollRef} data-s03-reader-body className="source-scrollbar min-h-0 flex-1 overflow-y-auto px-[clamp(20px,2.4vw,34px)] py-5 flex flex-col gap-4">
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
              ) : isReviewDesk && filterWarningsOnly && displayedQuestions.length === 0 ? (
                <div className="rounded-xl border border-[#32654f]/25 bg-[#ebf3ee]/70 p-5 text-sm text-[#32654f] flex flex-wrap items-center justify-between gap-3">
                  <p className="m-0 font-semibold">Không còn câu nào cần kiểm tra.</p>
                  <button
                    type="button"
                    onClick={() => setFilterWarningsOnly(false)}
                    className="s03-btn-tactile rounded-full border border-[#32654f]/30 bg-[#fffcf5] px-4 py-1.5 text-xs font-semibold text-[#32654f] hover:bg-[#ebf3ee]"
                  >
                    Hiện tất cả câu
                  </button>
                </div>
              ) : (
                <SourceQuestionPreview questions={state.editingQuestionId && editingOriginal.current
                  && !displayedQuestions.some(q => q.id === state.editingQuestionId)
                  ? [...displayedQuestions, editingOriginal.current] : displayedQuestions} embedded
                  signalsById={signalsSummary.signalsById}
                  fromPdf={state.sourceFromPdf || isPdfSource(state.detail.id, state.detail.source_revision)}
                  editable={!readOnly} disabled={!controller.canEdit()}
                  editingQuestionId={!readOnly ? state.editingQuestionId : null}
                  onEdit={(questionId, event) => {
                    preservedScrollTopRef.current = readerScrollRef.current?.scrollTop ?? null;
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

            {((!readOnly && questionCount > 0) || showPanelFooter) && (
              <footer className="s03-reader-footer shrink-0 border-t border-[#251d16]/[0.08] bg-[#f7f2e7]/80 px-[clamp(20px,2.4vw,34px)] py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {!readOnly && confirmHelpText && hasConfirmWarning && (
                    <p
                      id={`${inputId}-confirm-help`}
                      className="m-0 text-xs leading-relaxed font-medium text-[#a66b32]"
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
                </div>

                {!readOnly && questionCount > 0 && (
                  <button
                    type="button"
                    aria-busy={state.phase === 'confirming' ? 'true' : undefined}
                    className={
                      state.retryConfirmation
                        ? 's03-btn-tactile s03-confirm-cta inline-flex min-h-[42px] min-w-[204px] items-center justify-center gap-1.5 rounded-full border border-[#a66b32]/35 bg-[#efe8d9] px-5 py-2 text-sm font-semibold text-[#8c5828] hover:bg-[#e5dccb] disabled:cursor-not-allowed disabled:opacity-50'
                        : ingestIsPrimary
                          ? `${buttonClass} s03-btn-tactile s03-confirm-cta min-h-[42px] min-w-[244px]`
                          : `${primaryButtonClass} s03-btn-tactile s03-confirm-cta min-h-[42px] min-w-[244px]`
                    }
                    disabled={dialogOpen || !canConfirmReady}
                    aria-describedby={`${inputId}-confirm-help`}
                    onClick={() => { if (!dialogOpen) void controller.confirm(); }}
                  >
                    {state.retryConfirmation ? (
                      <>
                        {state.phase === 'confirming'
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>Thử xác nhận lại</span>
                      </>
                    ) : (
                      <>
                        {state.phase === 'confirming'
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>Xác nhận đề gốc và tiếp tục</span>
                        {state.phase !== 'confirming' && (
                          <ArrowRight className="source-cta-arrow h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </>
                    )}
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
