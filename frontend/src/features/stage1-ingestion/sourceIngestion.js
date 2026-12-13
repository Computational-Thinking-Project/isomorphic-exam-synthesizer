import { isSourceUuid } from '../../services/sourceConfirmation.js';
import { isPdfIngestFile } from '../../services/ingestion.js';
import { clearPdfSource, markPdfSource } from './pdfSourceMarker.js';
import { readPdfFailure } from './stage1Errors.js';

const UNCERTAIN_MESSAGE = 'Chưa xác nhận được kết quả nạp nguồn. Đọc lại nguồn đã lưu để kiểm tra; không gửi lại khi thao tác trước chưa rõ kết quả.';
const PDF_UNCERTAIN = 'Chưa rõ kết quả nạp PDF. Hãy đối soát lượt nạp trước khi tiếp tục.';
const PDF_STORAGE_ERROR = 'Không lưu được mã đối soát trong tab này. Bạn có thể nhập nguồn bằng cách khác.';
const PDF_REVISED = 'Đề nguồn đã thay đổi. Hãy xem lại bản đang hiển thị.';
const CONFIRM_UNCERTAIN = 'Chưa rõ kết quả xác nhận. Đọc lại trạng thái phiên trước khi thử lại.';
const CONFIRM_CHANGED = 'Đề nguồn đã thay đổi. Hãy xem và xác nhận lại bản đang hiển thị.';
const CONFIRM_STORAGE = 'Chưa thể lưu thông tin xác nhận trong tab này. Hãy kiểm tra lại rồi thử lại.';
const CONFIRM_RECOVERY = 'Không khôi phục được mã xác nhận cũ. Hãy nạp lại nguồn; chỉ xác nhận sau khi bản mới đã được lưu.';
// This bounds UI observation only; it does not cancel or time out production.
const RETRY_OBSERVATION_MS = 30_000;
const RETRY_UNRESOLVED = 'Chưa xác định được kết quả tạo lại. Bạn có thể thử lại an toàn; tiến độ vẫn tự cập nhật.';
const isUnavailable = (status) => [401, 403, 404].includes(status);

function canonicalFailureCode(artifact) {
  const failed = Array.isArray(artifact?.production)
    ? artifact.production.filter((item) => item?.status === 'failed') : [];
  return artifact?.canonical_status === 'failed' && failed.length > 0
    && failed.every((item) => item.error_code === 'API_SERVICE_UNAVAILABLE')
    ? 'API_SERVICE_UNAVAILABLE' : null;
}

function errorMessage(cause) {
  if (cause?.code === 'ERR_INGEST_INPUT') return cause.message;
  switch (cause?.response?.status) {
    case 400: return 'Đầu vào không hợp lệ. Kiểm tra nội dung rồi gửi lại.';
    case 401: return 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.';
    case 403: return 'Bạn không có quyền truy cập phiên này.';
    case 404: return 'Không tìm thấy phiên hoặc bạn không có quyền truy cập.';
    case 409: return 'Trạng thái phiên đã thay đổi. Đọc lại phiên trước khi tiếp tục.';
    case 413: return 'Tệp tải lên vượt giới hạn cho phép.';
    case 422: return 'Chưa đọc được đầy đủ nội dung đề. Kiểm tra câu hỏi, các phương án và đáp án rồi gửi lại.';
    case 429: return 'Bạn thao tác quá nhanh. Hãy chờ một chút rồi gửi lại.';
    default: return 'Không nạp được nguồn. Kiểm tra lại phiên trước khi gửi lại.';
  }
}

// One instance per account/route. Inputs and last saved source remain separate.
export function createSourceIngestionController({ initialDetail, ingestText, ingestFile, load,
  validateText, validateFile, isCurrent = () => true, confirmSource, readArtifacts,
  retryArtifacts, now = () => Date.now(),
  updateSourceQuestion, reconcileSourceWrite, sourceWriteStore,
  pdfIntentStore, reconcilePdfIngest, newPdfOperationId = () => globalThis.crypto.randomUUID(),
  confirmationStore, newConfirmationKey = () => globalThis.crypto.randomUUID(), onConfirmed = () => {},
  initialMode = 'text' }) {
  const id = initialDetail.id;
  const startMode = initialMode === 'file' ? 'file' : 'text';
  let intent = null;
  let pdfIntent = null;
  let pdfStorageBlocked = false;
  let expectedPdfRevision = null;
  let replacementBaseRevision = null;
  let sourceIntent = null;
  let sourceStorageBlocked = false;
  let recoveryWriteRevision = null;
  try { sourceIntent = sourceWriteStore?.read() ?? null; }
  catch { sourceStorageBlocked = true; }
  try { pdfIntent = pdfIntentStore?.read() ?? null; }
  catch { pdfStorageBlocked = true; }
  let storageBlocked = false;
  let recoveryRevision = null;
  let confirmationConflict = false;
  try { intent = confirmationStore?.read() ?? null; }
  catch { storageBlocked = true; }
  if (intent?.kind === 'replace-required') {
    recoveryRevision = intent.sourceRevision.toLowerCase();
    intent = null;
  }
  const initialCanonicalReady = initialDetail?.blueprint_summary?.is_ready === true;
  const initialCanonicalStatus = initialCanonicalReady
    ? 'ready'
    : null;
  let state = {
    detail: initialDetail, text: '', mode: startMode, file: null, upload: null,
    phase: 'idle', error: pdfIntent ? PDF_UNCERTAIN : '', message: '', cause: null,
    pdfPending: Boolean(pdfIntent), sourceFromPdf: false,
    uncertain: Boolean(pdfIntent), requiresReload: false, unavailable: false,
    confirmationError: storageBlocked ? CONFIRM_STORAGE : recoveryRevision ? CONFIRM_RECOVERY : intent ? CONFIRM_UNCERTAIN : '',
    confirmationPending: Boolean(intent), retryConfirmation: false,
    canonicalStatus: initialCanonicalStatus,
    canonicalReady: initialCanonicalReady,
    canonicalError: '',
    canonicalFailureCode: null,
    canonicalProgress: null,
    retryAccepted: false,
    retryOutcomeUnknown: false,
    retryUnresolved: false,
    isInputDirty: false,
    editingQuestionId: null, editorBaseRevision: null, editorDirty: false,
    editorConflict: false, editorError: '', sourceWritePending: Boolean(sourceIntent),
    sourceWriteStorageError: sourceStorageBlocked, hasManualEdits: false, editedQuestionIds: [],
  };
  const listeners = new Set();
  let revision = 0;
  let request;
  let retryStartedAt = null;
  let retryTargets = null;
  let retryObservedRunning = false;
  let hasIngested = (initialDetail?.source_questions?.length ?? 0) > 0;
  let lastIngested = {
    mode: state.mode,
    text: state.text,
    file: null,
  };
  let pendingReplacedIngestion = false;
  let pendingSubmittedInput = null;
  const checkIsDirty = (mode, text, file, detail = state.detail) => {
    if (!hasIngested || (detail?.source_questions?.length ?? 0) === 0) return false;
    if (mode !== lastIngested.mode) return true;
    if (mode === 'text' && text !== lastIngested.text) return true;
    if (mode === 'file' && file !== lastIngested.file) return true;
    return false;
  };
  const applySavedDraftRevision = (detail, baselineInput = null) => {
    if (recoveryRevision) {
      if (
        detail.status !== 'draft' ||
        !isSourceUuid(detail.source_revision) ||
        recoveryRevision === detail.source_revision.toLowerCase()
      ) {
        return false;
      }
      if (baselineInput) {
        hasIngested = true;
        lastIngested = baselineInput;
      }
      try {
        confirmationStore?.clear();
        recoveryRevision = null;
      } catch {
        storageBlocked = true;
      }
      return true;
    }
    if (baselineInput) {
      hasIngested = true;
      lastIngested = baselineInput;
    }
    return true;
  };
  const publish = (next) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const busy = () => state.phase !== 'idle';
  const canWrite = () => !busy() && !pdfIntent && !state.uncertain && !state.requiresReload
    && !sourceIntent && !sourceStorageBlocked && !state.sourceLocked
    && !state.unavailable && state.detail.status === 'draft' && isCurrent();
  const canSubmit = () => canWrite() && !state.editingQuestionId && !intent && !storageBlocked;
  const sameRevision = (detail) => isSourceUuid(detail.source_revision)
    && detail.source_revision.toLowerCase() === intent?.sourceRevision.toLowerCase();
  const canConfirm = () => Boolean(confirmSource && confirmationStore && !storageBlocked && !recoveryRevision && canWrite()
    && !state.editingQuestionId
    && !state.isInputDirty
    && isSourceUuid(state.detail.source_revision) && state.detail.source_questions.length
    && (!intent || (state.retryConfirmation && sameRevision(state.detail))));
  const invalidate = () => { revision++; request?.abort(); };
  const begin = () => {
    invalidate();
    request = new AbortController();
    const currentRevision = revision;
    const signal = request.signal;
    return { signal, current: () => revision === currentRevision && !signal.aborted && isCurrent() };
  };
  const assertSameSession = (actual) => {
    if (typeof actual !== 'string' || actual.toLowerCase() !== id.toLowerCase()) {
      throw new Error('Unexpected session response');
    }
  };
  async function readDetail(signal) {
    const detail = await load(id, { signal });
    assertSameSession(detail.id);
    if (!Array.isArray(detail.source_questions)) throw new Error('Unexpected detail response');
    return detail;
  }

  function clearIntent() {
    if (intent || recoveryRevision) confirmationStore.clear();
    intent = null;
  }

  function markBlueprinted(
    detail,
    canonicalStatus = null,
    canonicalReady = false,
    canonicalError = '',
    notify = Boolean(intent),
    failureCode = null,
    canonicalProgress = undefined,
  ) {
    try { clearIntent(); } catch { /* a later verified GET may clear the entry */ }
    storageBlocked = false;
    recoveryRevision = null;
    confirmationConflict = false;
    retryStartedAt = null;
    retryTargets = null;
    retryObservedRunning = false;
    publish({
      detail: { ...detail, status: 'blueprinted' },
      phase: 'idle',
      confirmationPending: false,
      retryConfirmation: false,
      requiresReload: false,
      unavailable: false,
      confirmationError: '',
      message: notify ? 'Đã xác nhận đề nguồn.' : '',
      canonicalStatus,
      canonicalFailureCode: failureCode,
      canonicalReady,
      canonicalError,
      ...(canonicalProgress !== undefined ? { canonicalProgress } : {}),
      retryAccepted: false,
      retryOutcomeUnknown: false,
      retryUnresolved: false,
      retryPendingCycles: 0,
      editingQuestionId: null, editorDirty: false,
    });
  }

  async function recoverBlueprintedDetail(detail, operation) {
    if (!operation.current()) return;
    if (detail.blueprint_summary?.is_ready === true) {
      const total = detail.blueprint_summary?.total_questions ?? detail.source_questions?.length ?? 0;
      markBlueprinted(detail, 'ready', true, '', Boolean(intent), null, total > 0 ? { completed: total, total } : undefined);
      return;
    }
    let cStatus = null;
    let cReady = false;
    let cError = '';
    let failureCode = null;
    let cProgress;
    let updatedDetail = detail;
    if (readArtifacts) {
      try {
        const artifact = await readArtifacts(id, { signal: operation.signal });
        if (!operation.current()) return;
        const validStatuses = ['pending', 'running', 'failed', 'ready'];
        if (validStatuses.includes(artifact?.canonical_status)) {
          cStatus = artifact.canonical_status;
          failureCode = canonicalFailureCode(artifact);
          cReady = artifact.ready === true && artifact.canonical_status === 'ready';
          if (Number.isInteger(artifact.completed_count) && Number.isInteger(artifact.total_questions)) {
            cProgress = { completed: artifact.completed_count, total: artifact.total_questions };
          }
          if (cReady) {
            updatedDetail = {
              ...detail,
              blueprint_summary: {
                ...(detail.blueprint_summary || {}),
                is_ready: true,
                supported_modes: artifact.supported_modes,
                total_questions: artifact.total_questions,
              },
            };
          }
        } else {
          cStatus = null;
          cReady = false;
        }
      } catch {
        if (!operation.current()) return;
        cStatus = null;
        cReady = false;
        cError = 'Không xác định được trạng thái Blueprint. Vui lòng kiểm tra lại.';
      }
    }
    markBlueprinted(updatedDetail, cStatus, cReady, cError, Boolean(intent), failureCode, cProgress);
  }

  function finishConfirmation(detail) {
    // The server has confirmed the source. Storage failure cannot change that outcome.
    try { clearIntent(); } catch { /* a later verified GET may clear the entry */ }
    storageBlocked = false;
    recoveryRevision = null;
    confirmationConflict = false;
    publish({ detail, phase: 'idle', editingQuestionId: null, editorDirty: false, confirmationPending: false, retryConfirmation: false,
      requiresReload: false, unavailable: false, confirmationError: '', message: 'Đã xác nhận đề nguồn.' });
    onConfirmed(detail);
  }

  async function reconcile(operation, conflict = false) {
    try {
      let detail = await readDetail(operation.signal);
      if (!operation.current()) return;
      let absent = false;
      if (detail.status === 'draft' && sameRevision(detail) && !conflict) {
        try {
          await readArtifacts(id, { signal: operation.signal });
        } catch (cause) {
          if (cause?.response?.status !== 404) throw cause;
          absent = true;
        }
        if (!operation.current()) return;
        if (!absent) detail = await readDetail(operation.signal);
        if (!operation.current()) return;
      }
      if (detail.status === 'blueprinted') {
        await recoverBlueprintedDetail(detail, operation);
        return;
      }
      if (['configured', 'generating'].includes(detail.status)) {
        finishConfirmation(detail);
        return;
      }
      const newPreview = detail.status === 'draft' && isSourceUuid(detail.source_revision)
        && (conflict || !sameRevision(detail));
      if (newPreview || detail.status !== 'draft') clearIntent();
      if (newPreview || detail.status !== 'draft') confirmationConflict = false;
      const retryConfirmation = Boolean(intent && absent && sameRevision(detail));
      publish({ detail, phase: 'idle', requiresReload: confirmationConflict, unavailable: false,
        confirmationPending: Boolean(intent), retryConfirmation,
        confirmationError: newPreview ? CONFIRM_CHANGED
          : confirmationConflict || (intent && !retryConfirmation) ? CONFIRM_UNCERTAIN : '' });
    } catch (cause) {
      if (operation.current()) publish({ phase: 'idle', retryConfirmation: false,
        unavailable: state.unavailable || isUnavailable(cause?.response?.status),
        confirmationError: CONFIRM_UNCERTAIN });
    }
  }

  function clearPdfIntent() {
    if (!pdfIntent) return;
    pdfIntentStore.clear();
    pdfIntent = null;
  }

  function persistWrite(kind, questionId) {
    if (!sourceWriteStore) throw new Error('Source write storage unavailable');
    const next = { version: 1, kind, sessionId: id,
      expectedSourceRevision: kind === 'source-edit' ? state.editorBaseRevision : state.detail.source_revision,
      ...(kind === 'source-edit' ? { questionId } : {}) };
    sourceWriteStore.save(next);
    sourceIntent = next;
    publish({ sourceWritePending: true });
  }
  function clearWrite() {
    sourceWriteStore?.clear();
    sourceIntent = null;
    sourceStorageBlocked = false;
  }
  async function reconcileWrite(operation) {
    publish({ phase: 'reconciling_source', error: '', message: '' });
    try {
      let expected = sourceIntent?.expectedSourceRevision ?? recoveryWriteRevision;
      if (!expected) {
        // Corrupt/unreadable metadata cannot establish that no previous write ran.
        const current = await readDetail(operation.signal);
        if (!operation.current()) return;
        expected = current.source_revision;
        recoveryWriteRevision = expected;
      }
      const recovered = await reconcileSourceWrite(id, expected, { signal: operation.signal });
      if (!operation.current()) return;
      assertSameSession(recovered.session_id);
      if (!isSourceUuid(recovered.source_revision) || !Array.isArray(recovered.source_questions)) throw new Error();
      const kind = sourceIntent?.kind;
      clearWrite();
      recoveryWriteRevision = null;
      pendingSubmittedInput = null;
      pendingReplacedIngestion = false;
      expectedPdfRevision = null;
      replacementBaseRevision = null;
      const detail = { ...state.detail, status: recovered.status,
        source_questions: recovered.source_questions, source_revision: recovered.source_revision,
        blueprint_summary: null };
      const replaced = state.editingQuestionId && !detail.source_questions.some(q => q.id === state.editingQuestionId);
      publish({ detail, phase: 'idle', uncertain: false, requiresReload: false, unavailable: false,
        sourceWritePending: false, sourceWriteStorageError: false,
        editedQuestionIds: [],
        sourceLocked: recovered.outcome === 'source_locked',
        editorConflict: Boolean(state.editingQuestionId),
        editorError: state.editingQuestionId ? replaced
          ? 'Câu nguồn đã được thay thế. Hủy bản sửa và mở câu hiện hành để tiếp tục.'
          : 'Đã đối soát nguồn. Hủy bản sửa và mở lại để kiểm tra trước khi lưu.' : '',
        message: 'Đã đối soát nguồn đã lưu. Hãy kiểm tra bản đọc trước khi tiếp tục.',
        ...(recovered.outcome === 'source_locked' ? { editingQuestionId: null, editorDirty: false } : {}),
        ...(kind === 'legacy-ingest' ? { isInputDirty: true, recoveredInput: true } : {}) });
      // A fence is never proof of replacement: recoveryRevision stays intact.
      if (recovered.status === 'blueprinted') await recoverBlueprintedDetail(detail, operation);
    } catch (cause) {
      if (operation.current()) publish({ phase: 'idle', cause, uncertain: true,
        sourceWritePending: Boolean(sourceIntent), sourceWriteStorageError: sourceStorageBlocked,
        error: 'Chưa đối soát được kết quả ghi. Đọc lại nguồn để thử đối soát lần nữa.' });
    }
  }

  async function saveQuestion(payload) {
    if (!state.editingQuestionId || !canWrite() || state.editorConflict || intent || recoveryRevision
      || !updateSourceQuestion || state.editorBaseRevision !== state.detail.source_revision) return;
    const questionId = state.editingQuestionId;
    try { persistWrite('source-edit', questionId); }
    catch {
      sourceStorageBlocked = true;
      publish({ sourceWriteStorageError: true, editorError: 'Không lưu được mã đối soát. Hãy đọc lại nguồn trước khi thử lại.' });
      return;
    }
    const operation = begin();
    publish({ phase: 'saving_source', editorError: '', message: '' });
    try {
      const result = await updateSourceQuestion(id, questionId,
        { ...payload, source_revision: state.editorBaseRevision }, { signal: operation.signal });
      if (!operation.current()) return;
      assertSameSession(result.session_id);
      if (result.question?.id !== questionId || !isSourceUuid(result.source_revision)) throw new Error();
      clearWrite();
      publish({ detail: { ...state.detail, source_revision: result.source_revision,
        source_questions: state.detail.source_questions.map(q => q.id === questionId ? result.question : q),
        blueprint_summary: null }, phase: 'idle', sourceWritePending: false, sourceWriteStorageError: false,
        editingQuestionId: null, editorBaseRevision: null, editorDirty: false, editorConflict: false,
        hasManualEdits: true,
        editedQuestionIds: state.editedQuestionIds.includes(questionId)
          ? state.editedQuestionIds
          : [...state.editedQuestionIds, questionId],
        message: 'Đã lưu thay đổi câu hỏi.', error: '' });
    } catch (cause) {
      if (!operation.current()) return;
      const status = cause?.response?.status;
      const definitive = [400, 401, 403, 404, 409, 422, 429].includes(status) && !cause?.outcomeUncertain;
      if (definitive) {
        try { clearWrite(); } catch { sourceStorageBlocked = true; }
      }
      publish({ phase: 'idle', cause, sourceWritePending: Boolean(sourceIntent),
        sourceWriteStorageError: sourceStorageBlocked, uncertain: !definitive,
        requiresReload: status === 409, editorConflict: status === 409,
        editorError: status === 422 ? 'Nội dung hoặc phương án chưa hợp lệ. Kiểm tra lại trước khi lưu.'
          : status === 409 ? 'Đề nguồn đã thay đổi hoặc đã xác nhận. Đọc lại nguồn và mở lại câu để sửa.'
            : definitive ? 'Không thể lưu thay đổi. Kiểm tra phiên đăng nhập và nội dung.'
              : 'Chưa xác định được kết quả lưu. Đọc lại nguồn để đối soát trước khi tiếp tục.' });
      if (status === 409) {
        try {
          const detail = await readDetail(operation.signal);
          if (operation.current()) publish({ detail, requiresReload: false,
            ...(detail.status !== 'draft' ? { editingQuestionId: null, editorDirty: false } : {}) });
        } catch { /* Keep draft and reload guard. */ }
      }
    }
  }

  async function reload() {
    if (busy() || !isCurrent()) return;
    if (storageBlocked && (sourceIntent || sourceStorageBlocked)) return recoverConfirmationStorage();
    const operation = begin();
    let pdfOutcome;
    if (pdfIntent) {
      publish({ phase: 'reconciling_pdf', message: '', error: '' });
      try {
        pdfOutcome = await reconcilePdfIngest(id, pdfIntent, { signal: operation.signal });
        if (!operation.current()) return;
        expectedPdfRevision = pdfOutcome.source_revision ?? null;
        replacementBaseRevision = pdfIntent.sourceRevision;
        clearPdfIntent();
        pendingReplacedIngestion = pdfOutcome.outcome === 'committed' && Boolean(pendingSubmittedInput);
        if (pdfOutcome.outcome === 'closed_without_write') pendingSubmittedInput = null;
        if (pdfOutcome.outcome === 'committed') markPdfSource(id, pdfOutcome.source_revision);
        publish({ pdfPending: false, uncertain: false, requiresReload: true,
          ...(pdfOutcome.outcome === 'committed' ? { sourceFromPdf: true, editedQuestionIds: [] } : {}) });
      } catch (cause) {
        if (operation.current()) publish({ phase: 'idle', error: PDF_UNCERTAIN, cause });
        return;
      }
    }
    if (intent || confirmationConflict) {
      publish({ phase: 'reconciling', message: '', retryConfirmation: false });
      await reconcile(operation, confirmationConflict);
      return;
    }
    if (sourceIntent || sourceStorageBlocked) return reconcileWrite(operation);
    publish({ phase: 'reloading', message: '', error: '' });
    try {
      const detail = await readDetail(operation.signal);
      if (!operation.current()) return;
      if (detail.status === 'blueprinted') {
        pendingSubmittedInput = null;
        pendingReplacedIngestion = false;
        await recoverBlueprintedDetail(detail, operation);
        return;
      }
      if (['configured', 'generating'].includes(detail.status)) {
        pendingSubmittedInput = null;
        pendingReplacedIngestion = false;
        finishConfirmation(detail);
        return;
      }
      let nextDirty = state.isInputDirty;
      if (expectedPdfRevision && detail.source_revision === replacementBaseRevision
        && detail.source_revision !== expectedPdfRevision) {
        publish({ phase: 'idle', requiresReload: true, error: 'Bản đọc chưa cập nhật. Hãy đọc lại nguồn đã lưu.' });
        return;
      }
      const superseded = expectedPdfRevision && detail.source_revision !== expectedPdfRevision;
      if (superseded) {
        pendingSubmittedInput = null;
        pendingReplacedIngestion = false;
      }
      expectedPdfRevision = null;
      replacementBaseRevision = null;
      if (pendingReplacedIngestion) {
        if (applySavedDraftRevision(detail, pendingSubmittedInput)) {
          pendingSubmittedInput = null;
          pendingReplacedIngestion = false;
        }
        nextDirty = checkIsDirty(state.mode, state.text, state.file, detail);
      }
      publish({
        detail,
        phase: 'idle',
        requiresReload: false,
        unavailable: false,
        cause: null,
        isInputDirty: nextDirty,
        confirmationError: storageBlocked ? CONFIRM_STORAGE : recoveryRevision ? CONFIRM_RECOVERY : '',
        message: pdfOutcome?.outcome === 'closed_without_write' ? 'Lượt PDF đã kết thúc mà chưa thay nguồn.'
          : pdfOutcome?.outcome === 'committed' && !superseded
            ? `Đã nạp ${pdfOutcome.total_questions} câu nguồn.` : 'Đã đọc lại nguồn đã lưu.',
        error: superseded ? PDF_REVISED : state.uncertain ? UNCERTAIN_MESSAGE : '',
        ...(state.editingQuestionId && state.editorBaseRevision !== detail.source_revision
          ? { editorConflict: true, editorError: 'Đề nguồn đã thay đổi. Hủy bản sửa và mở lại câu để tiếp tục.' } : {}),
      });
      // A GET is a snapshot; it cannot establish that an earlier ingest POST has stopped.
    } catch (cause) {
      if (!operation.current()) return;
      publish({ phase: 'idle', cause, requiresReload: true,
        unavailable: state.unavailable || isUnavailable(cause?.response?.status),
        error: 'Chưa đọc lại được phiên. Nguồn đang hiển thị là bản đã biết trước đó.' });
    }
  }

  async function recoverConfirmationStorage() {
    if (!storageBlocked || busy() || !isCurrent()) return;
    const operation = begin();
    publish({ phase: 'reconciling', confirmationError: '' });
    try {
      const detail = await readDetail(operation.signal);
      if (!operation.current()) return;
      if (detail.status === 'blueprinted') {
        await recoverBlueprintedDetail(detail, operation);
        return;
      }
      if (['configured', 'generating'].includes(detail.status)) { finishConfirmation(detail); return; }
      if (detail.status !== 'draft' || !isSourceUuid(detail.source_revision)) throw new Error('Recovery unavailable');
      let restored;
      try { restored = confirmationStore.read(); }
      catch (cause) {
        if (cause?.code !== 'ERR_CONFIRM_STORAGE_CORRUPT') throw cause;
      }
      if (restored && restored.kind !== 'replace-required') {
        intent = restored;
        storageBlocked = false;
        await reconcile(operation);
        return;
      }
      // A missing/corrupt key cannot authorize a new confirmation of the same
      // revision. Explicit ingestion must first replace it under the server lock.
      const baseline = restored?.sourceRevision ?? detail.source_revision;
      confirmationStore.saveRecovery(baseline);
      storageBlocked = false;
      recoveryRevision = baseline.toLowerCase();
      publish({ detail, phase: 'idle', confirmationPending: false, retryConfirmation: false,
        confirmationError: CONFIRM_RECOVERY });
    } catch {
      if (operation.current()) publish({ phase: 'idle', confirmationError: CONFIRM_STORAGE });
    }
  }

  function observedRetry(artifact) {
    if (artifact?.ready === true && artifact.canonical_status === 'ready') return true;
    if (retryTargets?.length) {
      return retryTargets.every(id => artifact.production?.some(item => item.source_question_id === id
        && ['running', 'ready'].includes(item.status)));
    }
    return artifact?.canonical_status === 'running' && retryObservedRunning;
  }

  async function checkCanonicalStatus() {
    if (busy() || !isCurrent() || !readArtifacts) return;
    const operation = begin();
    publish({ phase: 'checking_status', canonicalError: '' });
    try {
      const artifact = await readArtifacts(id, { signal: operation.signal });
      if (!operation.current()) return;
      const isReady = artifact.ready === true && artifact.canonical_status === 'ready';
      const waiting = state.retryAccepted || state.retryOutcomeUnknown;
      const observed = observedRetry(artifact);
      const unresolved = waiting && !observed;
      const expired = unresolved && retryStartedAt !== null && now() - retryStartedAt >= RETRY_OBSERVATION_MS;
      const nextPendingCycles = unresolved && !expired ? (state.retryPendingCycles ?? 0) + 1 : 0;

      const hasMeasuredCounts = Number.isInteger(artifact.completed_count)
        && Number.isInteger(artifact.total_questions);

      publish({
        phase: 'idle',
        canonicalStatus: artifact.canonical_status,
        canonicalFailureCode: canonicalFailureCode(artifact),
        ...(hasMeasuredCounts
          ? { canonicalProgress: { completed: artifact.completed_count, total: artifact.total_questions } }
          : {}),
        canonicalReady: isReady,
        canonicalError: expired || (state.retryUnresolved && !observed) ? RETRY_UNRESOLVED : '',
        retryUnresolved: Boolean((expired || state.retryUnresolved) && !observed),
        retryAccepted: nextPendingCycles > 0 && state.retryAccepted,
        retryOutcomeUnknown: nextPendingCycles > 0 && state.retryOutcomeUnknown,
        retryPendingCycles: nextPendingCycles,
        ...(isReady ? {
          detail: {
            ...state.detail,
            blueprint_summary: {
              ...(state.detail.blueprint_summary || {}),
              is_ready: true,
              supported_modes: artifact.supported_modes,
              total_questions: artifact.total_questions,
            },
          },
        } : {}),
      });
    } catch (cause) {
      if (!operation.current()) return;
      publish({
        phase: 'idle',
        canonicalReady: false,
        unavailable: isUnavailable(cause?.response?.status),
        canonicalError: 'Chưa cập nhật được tiến độ. Hệ thống sẽ tự kết nối lại.',
        ...((state.retryAccepted || state.retryOutcomeUnknown) && retryStartedAt !== null && now() - retryStartedAt >= RETRY_OBSERVATION_MS
          ? { retryAccepted: false, retryOutcomeUnknown: false, retryUnresolved: true } : {}),
      });
    }
  }

  async function retryCanonical() {
    if (busy() || !isCurrent() || !retryArtifacts || state.retryAccepted || state.retryOutcomeUnknown) return;
    const operation = begin();
    retryStartedAt = now();
    publish({ phase: 'retrying_canonical', canonicalError: '', retryUnresolved: false, message: '' });
    let outcomeUnknown = false;
    let retryResponse;
    try {
      retryResponse = await retryArtifacts(id, { signal: operation.signal });
    } catch (cause) {
      if (!operation.current()) return;
      if (cause?.response?.status) {
        publish({
          phase: 'idle',
          canonicalError: 'Không thể thử lại tạo Blueprint. Vui lòng kiểm tra lại.',
        });
        return;
      }
      outcomeUnknown = true;
    }
    if (!operation.current()) return;
    retryTargets = Array.isArray(retryResponse?.production)
      ? retryResponse.production.filter(item => ['pending', 'failed'].includes(item.status)).map(item => item.source_question_id)
      : null;
    retryObservedRunning = Array.isArray(retryResponse?.production) && retryTargets.length === 0;
    let artifact = retryResponse;
    let canonicalError = '';
    if (readArtifacts && retryResponse?.canonical_status !== 'ready' && retryResponse?.canonical_status !== 'running') {
      try {
        artifact = await readArtifacts(id, { signal: operation.signal });
      } catch {
        canonicalError = outcomeUnknown
          ? 'Chưa đọc được trạng thái chuẩn bị đề. Hệ thống sẽ tự kết nối lại.'
          : 'Đã tiếp nhận yêu cầu tạo lại nhưng chưa đọc được trạng thái. Vui lòng kiểm tra lại.';
      }
    }
    if (!operation.current()) return;
    const isReady = artifact?.canonical_status === 'ready' && artifact.ready === true;
    // Without a per-source snapshot, a later transition from non-running to running
    // is the best available evidence; the POST aggregate alone may include old work.
    if (!retryTargets && retryResponse?.canonical_status !== 'running') retryObservedRunning = true;
    const awaitingProducer = !observedRetry(artifact);
    publish({
      phase: 'idle',
      canonicalStatus: artifact?.canonical_status ?? state.canonicalStatus,
      canonicalFailureCode: artifact ? canonicalFailureCode(artifact) : state.canonicalFailureCode,
      canonicalReady: isReady,
      canonicalError,
      retryAccepted: awaitingProducer && !outcomeUnknown,
      retryOutcomeUnknown: awaitingProducer && outcomeUnknown,
      retryPendingCycles: 0,
      ...(awaitingProducer && !outcomeUnknown ? { message: 'Đã tiếp nhận yêu cầu tạo lại Blueprint.' } : {}),
      ...(artifact && Number.isInteger(artifact.completed_count) && Number.isInteger(artifact.total_questions) ? {
        canonicalProgress: { completed: artifact.completed_count, total: artifact.total_questions },
      } : {}),
      ...(isReady ? {
        detail: {
          ...state.detail,
          blueprint_summary: {
            ...(state.detail.blueprint_summary || {}),
            is_ready: true,
            supported_modes: artifact.supported_modes,
            total_questions: artifact.total_questions,
          },
        },
      } : {}),
    });
  }

  function proceedToStage2(triggerEvent) {
    if (busy() || !state.canonicalReady || !isCurrent()) return;
    const detailWithReady = {
      ...state.detail,
      status: 'blueprinted',
      blueprint_summary: {
        ...(state.detail.blueprint_summary || {}),
        is_ready: true,
      },
    };
    onConfirmed(detailWithReady, triggerEvent);
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    canSubmit,
    canConfirm,
    canEdit: () => Boolean(updateSourceQuestion && sourceWriteStore && !recoveryRevision && !state.isInputDirty
      && isSourceUuid(state.detail.source_revision) && canSubmit()),
    openEditor(questionId) {
      if (!updateSourceQuestion || !sourceWriteStore || recoveryRevision || state.isInputDirty || !canSubmit()
        || !isSourceUuid(state.detail.source_revision) || !state.detail.source_questions.some(q => q.id === questionId)) return;
      publish({ editingQuestionId: questionId, editorBaseRevision: state.detail.source_revision,
        editorDirty: false, editorConflict: false, editorError: '', message: '' });
    },
    setEditorDirty(dirty) {
      if (state.editingQuestionId && state.editorDirty !== dirty) publish({ editorDirty: dirty });
    },
    closeEditor() {
      if (busy() || sourceIntent || sourceStorageBlocked) return;
      publish({ editingQuestionId: null, editorBaseRevision: null, editorDirty: false,
        editorConflict: false, editorError: '' });
    },
    saveQuestion,
    useSavedSource() {
      if (busy() || !isCurrent() || sourceIntent || sourceStorageBlocked || state.editingQuestionId) return;
      hasIngested = state.detail.source_questions.length > 0;
      lastIngested = { mode: state.mode, text: '', file: null };
      pendingSubmittedInput = null;
      pendingReplacedIngestion = false;
      publish({ text: '', file: null, upload: null, isInputDirty: false, recoveredInput: false, error: '', cause: null });
    },
    canRecoverStorage: () => storageBlocked && !busy() && isCurrent(),
    recoverConfirmationStorage,
    dispose() {
      invalidate();
      // React's development effect replay must be able to restart a read-only recovery.
      if (['reconciling', 'reconciling_pdf', 'reconciling_source', 'checking_status'].includes(state.phase)) state = { ...state, phase: 'idle' };
    },
    restoreConfirmation() {
      if (intent || pdfIntent || sourceIntent || sourceStorageBlocked) return reload();
      if (state.detail.status === 'blueprinted' && !state.canonicalReady) {
        return checkCanonicalStatus();
      }
    },
    checkCanonicalStatus,
    retryCanonical,
    proceedToStage2,
    reload,
    setMode(mode) {
      if (busy() || !isCurrent() || state.editingQuestionId || sourceIntent || sourceStorageBlocked || !['text', 'file'].includes(mode)) return;
      const isInputDirty = checkIsDirty(mode, state.text, state.file);
      publish({ mode, isInputDirty, ...(state.cause?.code === 'ERR_INGEST_INPUT' ? { error: '', cause: null } : {}) });
    },
    selectFiles(files) {
      if (busy() || !isCurrent() || state.editingQuestionId || sourceIntent || sourceStorageBlocked) return;
      try {
        if (files.length !== 1) {
          throw Object.assign(new Error('Vui lòng chọn đúng một tệp đề nguồn.'), { code: 'ERR_INGEST_INPUT' });
        }
        const file = validateFile(files[0]);
        const isInputDirty = checkIsDirty(state.mode, state.text, file);
        publish({ file, upload: null, message: '', isInputDirty,
          ...(state.cause?.code === 'ERR_INGEST_INPUT' ? { error: '', cause: null } : {}) });
      } catch (cause) {
        // An invalid replacement must not accidentally submit the previously selected file.
        const isInputDirty = checkIsDirty(state.mode, state.text, null);
        publish({ file: null, upload: null, message: '', isInputDirty,
          ...(!state.uncertain && !state.requiresReload && !state.unavailable
            ? { error: errorMessage(cause), cause } : {}) });
      }
    },
    clearFile() {
      if (busy() || !isCurrent() || state.editingQuestionId || sourceIntent || sourceStorageBlocked) return;
      const isInputDirty = checkIsDirty(state.mode, state.text, null);
      publish({ file: null, upload: null, isInputDirty,
        ...(state.cause?.code === 'ERR_INGEST_INPUT' ? { error: '', cause: null } : {}) });
    },
    setText(text) {
      if (busy() || !isCurrent() || state.editingQuestionId || sourceIntent || sourceStorageBlocked) return;
      const isInputDirty = checkIsDirty(state.mode, text, state.file);
      publish({ text, isInputDirty, ...(state.cause?.code === 'ERR_INGEST_INPUT' ? { error: '', cause: null } : {}) });
    },
    cancelRequest() {
      if (!['submitting', 'reloading'].includes(state.phase) || !isCurrent()) return;
      const wasWriting = state.phase === 'submitting';
      invalidate();
      publish({ phase: 'idle', upload: null, message: '',
        ...(wasWriting ? { uncertain: true, error: pdfIntent ? PDF_UNCERTAIN : UNCERTAIN_MESSAGE }
          : { error: 'Đã dừng đọc lại phiên. Nguồn đang hiển thị là bản đã biết trước đó.' }) });
    },
    async submit() {
      if (!canSubmit()) return;
      const fileMode = state.mode === 'file';
      const submittedInput = { mode: state.mode, text: state.text, file: state.file };
      let input;
      try { input = fileMode ? validateFile(state.file) : validateText(state.text); }
      catch (cause) { publish({ error: errorMessage(cause), cause, message: '' }); return; }
      const pdfMode = fileMode && isPdfIngestFile(input);
      if (!isSourceUuid(state.detail.source_revision)) {
        publish({ requiresReload: true, error: 'Hãy đọc lại phiên trước khi nạp nguồn.' });
        return;
      }
      if (pdfMode) {
        if (!isSourceUuid(state.detail.source_revision)) {
          publish({ requiresReload: true, error: 'Hãy đọc lại phiên trước khi nạp PDF.' });
          return;
        }
        try {
          if (pdfStorageBlocked || !pdfIntentStore || !reconcilePdfIngest) throw new Error();
          const operationId = newPdfOperationId();
          if (!isSourceUuid(operationId)) throw new Error();
          const next = { operationId, sourceRevision: state.detail.source_revision };
          pdfIntentStore.save(next);
          pdfIntent = next;
          pendingSubmittedInput = submittedInput;
        } catch {
          publish({ error: PDF_STORAGE_ERROR });
          return;
        }
      }
      if (!pdfMode) {
        try { persistWrite('legacy-ingest'); }
        catch {
          sourceStorageBlocked = true;
          publish({ sourceWriteStorageError: true, error: 'Không lưu được mã đối soát. Hãy đọc lại nguồn để thử lại.' });
          return;
        }
      }
      const operation = begin();
      replacementBaseRevision = state.detail.source_revision;
      publish({ phase: 'submitting', pdfPending: Boolean(pdfIntent), upload: fileMode ? { complete: false, loaded: 0, total: null } : null,
        error: '', message: '', cause: null });
      let count;
      try {
        const config = { signal: operation.signal, sourceRevision: state.detail.source_revision };
        if (pdfMode) config.pdfIntent = pdfIntent;
        if (fileMode) config.onUploadProgress = (event) => {
          if (!operation.current() || state.phase !== 'submitting' || state.upload.complete) return;
          const loaded = Number.isFinite(event.loaded) && event.loaded >= 0 ? event.loaded : 0;
          const total = Number.isFinite(event.total) && event.total > 0 ? event.total : null;
          publish({ upload: { loaded, total, complete: total !== null && loaded >= total } });
        };
        const result = await (fileMode ? ingestFile(id, input, config) : ingestText(id, input, config));
        if (!operation.current()) return;
        assertSameSession(result.session_id);
        if (!Array.isArray(result.questions) || !isSourceUuid(result.source_revision)) throw new Error('Unexpected source response');
        count = result.questions.length;
        expectedPdfRevision = result.source_revision;
        if (pdfMode) {
          clearPdfIntent();
          markPdfSource(id, result.source_revision);
          publish({ pdfPending: false, sourceFromPdf: true, editedQuestionIds: [] });
        } else {
          clearPdfSource(id);
          clearWrite();
          publish({ sourceWritePending: false, sourceWriteStorageError: false, sourceFromPdf: false, editedQuestionIds: [] });
        }
        pendingSubmittedInput = submittedInput;
        pendingReplacedIngestion = true;
      } catch (cause) {
        if (!operation.current()) return;
        const status = cause?.response?.status;
        const pdfFailure = readPdfFailure(cause, pdfIntent?.operationId);
        if (pdfIntent && (pdfFailure || [400, 401, 403, 404, 413, 422, 429].includes(status)
            || cause?.code === 'ERR_INGEST_INPUT')) {
          try {
            clearPdfIntent();
            pendingSubmittedInput = null;
          } catch { /* Keep the intent pending for reconciliation. */ }
        }
        const uncertain = pdfMode ? Boolean(pdfIntent) : cause?.code !== 'ERR_INGEST_INPUT'
          && (cause?.outcomeUncertain === true || !status || status >= 500 || status === 408);
        if (!pdfMode && !uncertain) {
          try { clearWrite(); } catch { sourceStorageBlocked = true; }
        }
        publish({ phase: 'idle', upload: null, cause, uncertain, pdfPending: Boolean(pdfIntent),
          sourceWritePending: Boolean(sourceIntent), sourceWriteStorageError: sourceStorageBlocked,
          error: uncertain ? (pdfMode ? PDF_UNCERTAIN : UNCERTAIN_MESSAGE)
            : pdfFailure || errorMessage(cause),
          requiresReload: status === 409,
          unavailable: isUnavailable(status) });
        return;
      }
      // Bind input consumption to the committed revision; a later GET can be superseded.
      publish({ phase: 'reloading', upload: null, requiresReload: true, confirmationError: '' });
      try {
        const detail = await readDetail(operation.signal);
        if (!operation.current()) return;
        if (expectedPdfRevision && detail.source_revision === replacementBaseRevision
          && detail.source_revision !== expectedPdfRevision) {
          publish({ phase: 'idle', requiresReload: true, error: 'Đã nạp đề nhưng bản đọc chưa cập nhật. Hãy đọc lại nguồn đã lưu.' });
          return;
        }
        if (detail.status === 'blueprinted') {
          pendingSubmittedInput = null;
          pendingReplacedIngestion = false;
          await recoverBlueprintedDetail(detail, operation);
          return;
        }
        if (['configured', 'generating'].includes(detail.status)) {
          pendingSubmittedInput = null;
          pendingReplacedIngestion = false;
          finishConfirmation(detail);
          return;
        }
        const superseded = expectedPdfRevision && detail.source_revision !== expectedPdfRevision;
        expectedPdfRevision = null;
        replacementBaseRevision = null;
        const consumed = !superseded && applySavedDraftRevision(detail, pendingSubmittedInput);
        if (consumed || superseded) {
          pendingSubmittedInput = null;
          pendingReplacedIngestion = false;
        }
        publish({
          detail,
          phase: 'idle',
          requiresReload: false,
          unavailable: false,
          isInputDirty: checkIsDirty(state.mode, state.text, state.file, detail),
          confirmationError: storageBlocked ? CONFIRM_STORAGE : recoveryRevision ? CONFIRM_RECOVERY : '',
          ...(consumed
            ? { message: `Đã nạp ${count} câu nguồn.` }
            : { error: superseded ? PDF_REVISED : 'Đã nạp đề nhưng bản đọc về chưa cập nhật. Hãy đọc lại nguồn đã lưu.' }),
        });
      } catch (cause) {
        if (!operation.current()) return;
        publish({ phase: 'idle', unavailable: isUnavailable(cause?.response?.status),
          error: 'Đã nạp đề nhưng chưa đọc được bản mới. Hãy đọc lại nguồn đã lưu.' });
      }
    },
    async confirm() {
      if (!canConfirm()) return;
      if (!intent) {
        try {
          const next = { sourceRevision: state.detail.source_revision, idempotencyKey: newConfirmationKey() };
          if (!isSourceUuid(next.idempotencyKey)) throw new Error('Invalid confirmation key');
          confirmationStore.save(next);
          intent = next;
        } catch {
          publish({ confirmationError: CONFIRM_STORAGE });
          return;
        }
      }
      const operation = begin();
      publish({ phase: 'confirming', confirmationPending: true, retryConfirmation: false,
        confirmationError: '', error: '', cause: null, message: '' });
      try {
        const confirmResult = await confirmSource(id, { ...intent, signal: operation.signal });
        if (!operation.current()) return;
        const initialStatus = confirmResult?.canonical_status ?? 'pending';
        const isReady = initialStatus === 'ready';
        const totalQuestions = Number.isInteger(confirmResult?.total_questions)
          ? confirmResult.total_questions
          : state.detail.source_questions?.length ?? 0;
        const completedCount = Number.isInteger(confirmResult?.total_blueprints)
          ? confirmResult.total_blueprints
          : 0;
        const initialProgress = totalQuestions > 0
          ? { completed: isReady ? totalQuestions : Math.min(totalQuestions, completedCount), total: totalQuestions }
          : null;
        const nextDetail = {
          ...state.detail,
          status: 'blueprinted',
          ...(isReady ? {
            blueprint_summary: {
              ...(state.detail.blueprint_summary || {}),
              is_ready: true,
            },
          } : {}),
        };
        markBlueprinted(nextDetail, initialStatus, isReady, '', true, null, initialProgress);
      } catch (cause) {
        if (!operation.current()) return;
        const status = cause?.response?.status;
        if (status === 409) {
          confirmationConflict = true;
          publish({ phase: 'reconciling', requiresReload: true, confirmationPending: Boolean(intent) });
          await reconcile(operation, true);
          return;
        }
        if (status === 400 || status === 422 || cause?.code === 'ERR_CONFIRM_INPUT') {
          try { clearIntent(); } catch { storageBlocked = true; }
          publish({ phase: 'idle', confirmationPending: Boolean(intent),
            confirmationError: intent ? CONFIRM_STORAGE : 'Không thể xác nhận bản đề này. Hãy kiểm tra đề và thử lại.' });
          return;
        }
        publish({ phase: 'idle', unavailable: isUnavailable(status),
          confirmationError: isUnavailable(status) ? errorMessage(cause) : CONFIRM_UNCERTAIN });
      }
    },
  };
}
