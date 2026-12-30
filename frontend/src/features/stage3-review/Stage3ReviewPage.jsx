import { useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate, useLocation, useNavigationType } from 'react-router-dom';
import { reviewOperationStore, validateReviewResponse, clearReviewOperations } from './reviewOperationStore.js';
import { useAuthStore } from '../auth/authStore.js';
import { consumeS05ReviewArrival } from '../stage2-config/s05ReviewArrival.js';
import { useReviewArrival } from './arrival/useReviewArrival.js';
import { exportPath, stage2Path, stage3PreviewPath } from '../../sessionPaths.js';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  Eye,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import Stage3InspectionDialog from './Stage3InspectionDialog.jsx';
import Stage3ReviewNotifications from './Stage3ReviewNotifications.jsx';
import Stage3ReviewHeader from './Stage3ReviewHeader.jsx';
import Stage3QuestionIndexBar from './Stage3QuestionIndexBar.jsx';
import { questionNames } from '../../services/questionTypes.js';
import { getVariantWarningFlags, optionReviewWarning, reviewPairPresentation, summarizeReviewQuestion } from './stage3ReviewPresentation.js';
import Stage3Comparison, { ReviewQuestionContent, ReviewSolution } from './Stage3Comparison.jsx';
import ShuffleOnlyConfirmRetry from './ShuffleOnlyConfirmRetry.jsx';
import Stage3ReviewSkeleton from './Stage3ReviewSkeleton.jsx';
import './stage3Review.css';
import './arrival/reviewArrival.css';
import { getSessionDetail } from '../../services/sessions.js';
import { retryGeneration, updateGenerationFocus } from '../../services/stage2Service.js';
import {
  acceptQuestion,
  rejectAndRegenerateQuestion,
  revertQuestion,
  unapproveQuestion,
  fetchReviewSnapshot,
  recoverReviewSession,
  adaptReviewSnapshot,
} from '../../services/stage3Service.js';

/**
 * Trích xuất an toàn chuỗi thông báo lỗi từ response HTTP
 */
function extractErrorString(err, fallback = 'Đã xảy ra lỗi.') {
  const resData = err?.response?.data;
  if (typeof resData?.error_message === 'string') return resData.error_message;
  if (typeof resData?.message === 'string') return resData.message;
  if (typeof resData?.detail === 'string') return resData.detail;
  if (typeof resData?.detail?.message === 'string') return resData.detail.message;
  if (typeof resData?.detail?.error === 'string') return resData.detail.error;
  if (typeof resData?.error === 'string') return resData.error;
  if (typeof err?.message === 'string') return err.message;
  return fallback;
}

function isVariantApproved(variant, approvedSet) {
  if (!variant) return false;
  if (variant.status === 'approved') return true;
  const candId = variant.id || variant.candidate_id || variant.question_id;
  return Boolean(candId && approvedSet?.has(candId));
}

/**
 * Thu thập toàn bộ ID, candidate_id của các câu đã được duyệt
 */
function extractApprovedIds(sessionData) {
  const approved = new Set();
  if (!sessionData) return approved;

  if (Array.isArray(sessionData.version_questions)) {
    sessionData.version_questions.forEach((q) => {
      if (q.status === 'approved') {
        if (q.id) approved.add(q.id);
        if (q.candidate_id) approved.add(q.candidate_id);
        if (q.question_id) approved.add(q.question_id);
      }
    });
  }

  if (Array.isArray(sessionData.exam_versions)) {
    sessionData.exam_versions.forEach((ver) => {
      const qList = ver.questions || ver.version_questions || [];
      qList.forEach((q) => {
        if (q.status === 'approved') {
          if (q.id) approved.add(q.id);
          if (q.candidate_id) approved.add(q.candidate_id);
          if (q.question_id) approved.add(q.question_id);
        }
      });
    });
  }

  return approved;
}

/**
 * Adapter tìm kiếm biến thể câu hỏi linh hoạt hỗ trợ nhiều cấu trúc dữ liệu từ Backend:
 * - Nested questions trong exam_versions[i].questions hoặc exam_versions[i].version_questions
 * - Flat questions trong session.version_questions (so khớp theo version_id hoặc version_index/code)
 */
function findVariantInSession(session, versionIndex, questionNo) {
  if (!session) return null;

  const versions = session.exam_versions || [];
  const targetCode = String(100 + versionIndex);

  // Tìm phiên bản tương ứng
  const v = versions.find((ver, idx) => {
    const vIdx = ver.version_index ?? ver.index ?? idx + 1;
    const code = String(ver.version_code || '');
    return vIdx === versionIndex || code === targetCode || code === String(versionIndex);
  });

  // 1. Kiểm tra nested trong version
  if (v) {
    const vQuestions = v.questions || v.version_questions || [];
    const found = vQuestions.find((q) => {
      const qNum = q.question_no ?? q.number;
      return qNum === questionNo;
    });
    if (found) return found;
  }

  // 2. Kiểm tra mảng phẳng version_questions ở session root
  if (Array.isArray(session.version_questions)) {
    const found = session.version_questions.find((q) => {
      const qNum = q.question_no ?? q.number;
      if (qNum !== questionNo) return false;

      if (v?.id && q.version_id) {
        return q.version_id === v.id;
      }
      const qVIdx = q.version_index ?? q.version_code;
      return qVIdx === versionIndex || String(qVIdx) === targetCode;
    });
    if (found) return found;
  }

  return null;
}

function findReadySlot(session, sourceNumbers, preferredVersion, preferredQuestion) {
  if (!session || !Array.isArray(sourceNumbers) || sourceNumbers.length === 0) return null;
  const versions = Array.isArray(session.exam_versions) ? session.exam_versions : [];
  const checkQuestion = (qNo) => {
    if (qNo == null) return null;
    if (preferredVersion && findVariantInSession(session, preferredVersion, qNo)) {
      return { version: preferredVersion, questionNo: qNo };
    }
    for (let idx = 0; idx < versions.length; idx++) {
      const vIdx = versions[idx].version_index ?? versions[idx].index ?? idx + 1;
      if (findVariantInSession(session, vIdx, qNo)) {
        return { version: vIdx, questionNo: qNo };
      }
    }
    return null;
  };
  return checkQuestion(preferredQuestion);
}

function findNextUnreviewed(session, version, number, approvedIds = new Set(), { wrapAround = false, pendingActions = new Map() } = {}) {
  if (!session) return null;
  const versions = session.config?.n_versions || session.exam_versions?.length || 0;
  const sourceNumbers = (session.source_questions ?? []).map(
    (source, index) => source.question_no ?? source.number ?? index + 1
  );
  if (versions <= 0 || sourceNumbers.length === 0) return null;
  const startQ = Math.max(0, sourceNumbers.indexOf(number));
  const needsReview = (nextVersion, nextNumber) => {
    const candidate = findVariantInSession(session, nextVersion, nextNumber);
    const id = candidate?.candidate_id || candidate?.id || candidate?.question_id;
    return !candidate || (!isVariantApproved(candidate, approvedIds) && pendingActions.get(id) !== 'accept');
  };
  // Automatic Accept finishes siblings and moves forward; only manual navigation wraps.
  const destinations = [];
  for (let nextVersion = 1; nextVersion <= versions; nextVersion++) {
    if (nextVersion !== version) destinations.push({ version: nextVersion, number: sourceNumbers[startQ] });
  }
  const appendSources = (start, end) => {
    for (let q = start; q < end; q++) for (let v = 1; v <= versions; v++) {
      destinations.push({ version: v, number: sourceNumbers[q] });
    }
  };
  appendSources(startQ + 1, sourceNumbers.length);
  if (wrapAround) {
    appendSources(0, startQ);
    destinations.push({ version, number: sourceNumbers[startQ] });
  }
  return destinations.find(next => needsReview(next.version, next.number)) || null;
}

function versionLabel(session, index) {
  const version = session?.exam_versions?.find((item, offset) => (item.version_index ?? item.index ?? offset + 1) === index);
  return version?.version_code ? `Mã đề #${version.version_code}` : `Đề ${index}`;
}

/**
 * Đếm tổng số câu hỏi biến thể thực sự đã được nạp trong dữ liệu phiên
 */
function countTotalLoadedVariants(session) {
  if (!session) return 0;
  let count = 0;
  if (Array.isArray(session.version_questions)) {
    count += session.version_questions.length;
  }
  if (Array.isArray(session.exam_versions)) {
    session.exam_versions.forEach((v) => {
      const qList = v.questions || v.version_questions || [];
      count += qList.length;
    });
  }
  return count;
}

/**
 * Sinh UUID v4 cho Idempotency-Key
 */
function generateClientUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // Fallback nếu crypto.randomUUID không khả dụng
    }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Stage3ReviewPage: Màn hình Xem & Duyệt đề thi đẳng cấu (Giai đoạn 3)
 * Route: /session/:sessionId/stage3
 */
const RECONCILE_RETRY_DELAYS_MS = [500, 1500];
const MAX_SUPERSEDED_RETRIES = 3;
const FOCUS_MAX_RETRIES = 2;

const getHttpStatus = (err) => err?.response?.status ?? err?.status ?? null;

const extractErrorCode = (err) => (
  err?.response?.data?.detail?.code ??
  err?.response?.data?.error_code ??
  err?.response?.data?.code ??
  err?.errorCode ??
  null
);

const isNetworkOrTimeoutError = (err) => !getHttpStatus(err) && (
  Boolean(err?.isAxiosError) ||
  ['ECONNABORTED', 'ERR_NETWORK', 'ETIMEDOUT'].includes(err?.code) ||
  /network|timeout|aborted/i.test(err?.message || '')
);

const getRetryAfterMs = (err) => {
  const raw = err?.response?.headers?.['retry-after'] ?? err?.response?.headers?.['Retry-After'];
  if (raw == null || raw === '') return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const parsedDate = Date.parse(String(raw));
  if (Number.isFinite(parsedDate)) {
    const diff = parsedDate - Date.now();
    return diff > 0 ? diff : 0;
  }
  return 0;
};

const EMPTY_SLIDE_STATE = { qDir: null, vDir: null, vKind: null };

export const APPROVE_AUTO_ADVANCE_MS = 380;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function deriveSlideState(meta, { ready, sessionId, questionNo, versionIndex, contentKey, sourceNumbers }) {
  if (!ready || !meta || meta.sessionId !== sessionId || meta.questionNo === null || questionNo === null) {
    return EMPTY_SLIDE_STATE;
  }

  if (meta.questionNo !== questionNo) {
    const prevIdx = sourceNumbers.indexOf(meta.questionNo);
    const nextIdx = sourceNumbers.indexOf(questionNo);
    const forward = (prevIdx >= 0 && nextIdx >= 0) ? nextIdx > prevIdx : questionNo > meta.questionNo;
    const dir = forward ? 'forward' : 'backward';
    return { qDir: dir, vDir: dir, vKind: 'question' };
  }

  if (meta.versionIndex !== versionIndex) {
    return {
      qDir: meta.qDir,
      vDir: versionIndex > meta.versionIndex ? 'forward' : 'backward',
      vKind: 'version',
    };
  }

  if (meta.contentKey !== contentKey) {
    return { qDir: meta.qDir, vDir: null, vKind: null };
  }

  return { qDir: meta.qDir, vDir: meta.vDir, vKind: meta.vKind };
}

export default function Stage3ReviewPage({
  loadSession = fetchReviewSnapshot,
  recoverSession = recoverReviewSession,
  loadSessionDetail = getSessionDetail,
  retryGen = retryGeneration,
  updateGenerationFocusFn = updateGenerationFocus,
  acceptQuestionFn = acceptQuestion,
  regenerateQuestionFn = rejectAndRegenerateQuestion,
  revertQuestionFn = revertQuestion,
  unapproveQuestionFn = unapproveQuestion,
  confirmShuffleOnlyFn = undefined,
  autoAdvanceDelayMs = APPROVE_AUTO_ADVANCE_MS,
}) {
  const params = useParams();
  const sessionId = params.sessionId || params.id;
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const accountKey = useAuthStore(state => `${state.user?.id ?? ''}:${state.sessionVersion}`);
  useEffect(() => useAuthStore.subscribe((state, previous) => {
    if (previous.user?.id && state.user?.id !== previous.user.id) {
      try { clearReviewOperations(previous.user.id); } catch { /* Storage may be disabled. */ }
    }
  }), []);
  const currentAccountRef = useRef(accountKey);
  currentAccountRef.current = accountKey;
  const arrivalVisit = useRef(null);
  const arrivalInteracted = useRef(false);
  const arrivalFocused = useRef(false);
  const [reviewArrival, setReviewArrival] = useState(null);
  useLayoutEffect(() => {
    const key = `${location.key}:${sessionId}:${accountKey}`;
    if (arrivalVisit.current === key) return;
    arrivalVisit.current = key;
    arrivalInteracted.current = false;
    arrivalFocused.current = false;
    setReviewArrival(consumeS05ReviewArrival(sessionId, accountKey, location.state, navigationType));
  }, [location.key, location.state, sessionId, accountKey, navigationType]);

  const [session, setSession] = useState(null);
  const [lockedDetail, setLockedDetail] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [activeVersionTab, setActiveVersionTab] = useState(1);
  const [selectedQuestionNo, setSelectedQuestionNo] = useState(1);
  const [isRetryingAll, setIsRetryingAll] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [reviewSyncRequired, setReviewSyncRequired] = useState(false);

  // Trạng thái modal Kiểm tra đáp án (SolutionDialog)
  const [inspection, setInspection] = useState(null);
  const inspectedVariant = inspection && findVariantInSession(session, inspection.versionIndex, inspection.qNo);
  const selectedSolution = useMemo(() => inspectedVariant ? { ...inspection, variant: inspectedVariant } : null,
    [inspection, inspectedVariant]);
  const [approvalFocus, setApprovalFocus] = useState(null);
  const workspaceRef = useRef(null);
  const [pendingActions, setPendingActions] = useState(new Map());
  const [isShuffle409, setIsShuffle409] = useState(false);
  const [approvedVariantIds, setApprovedVariantIds] = useState(new Set());
  const [optimisticApprovedIds, setOptimisticApprovedIds] = useState(new Set());
  const toastNonceRef = useRef(0);

  const loadOperationRef = useRef(0);
  const retryOperationRef = useRef(0);
  const mutationOperationRef = useRef(0);
  const isMountedRef = useRef(true);
  const activeSessionIdRef = useRef(sessionId);
  // EXT-02 F06/F07: changes on every session switch (A -> B -> A included), not on reloads.
  const reviewVisitRef = useRef({ sessionId: null, id: 0 });
  const currentReviewVisit = useCallback(() => (
    isMountedRef.current ? `${reviewVisitRef.current.sessionId}:${reviewVisitRef.current.id}` : null
  ), []);
  const navigationTimerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);
  const cancelAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);
  const navigationEpoch = useRef(0);
  const pendingRef = useRef(new Map());
  // Network requests can finish before their outcomes are authoritatively read.
  const unresolvedRef = useRef(new Map());
  const [unresolvedCount, setUnresolvedCount] = useState(0);
  const [activeRecovery, setActiveRecovery] = useState(false);
  const actionKeysRef = useRef(new Map());
  const [persistenceError, setPersistenceError] = useState(null);
  const recoveryStorageBlockedRef = useRef(false);
  const persistOperations = useCallback(() => {
    if (recoveryStorageBlockedRef.current) throw new Error('Review recovery storage is blocked');
    const userId = useAuthStore.getState().user?.id;
    try {
      if (userId) reviewOperationStore(userId, sessionId).write([...unresolvedRef.current.entries()]);
    } catch (error) {
      recoveryStorageBlockedRef.current = true;
      setPersistenceError('Không lưu được trạng thái thao tác. Hãy kiểm tra lại bộ nhớ phục hồi.');
      throw error;
    }
  }, [sessionId]);
  const focusCommandsRef = useRef(null);
  const [focusSyncRequired, setFocusSyncRequired] = useState(false);
  const restoredViewRef = useRef(null);
  const reconcileTimerRef = useRef(null);
  const reconcileSupersededRef = useRef(0);
  const reconcileInFlightRef = useRef(false);
  const reconcilePendingRef = useRef(false);
  const reconcilePendingManualRef = useRef(false);
  const reconcileFlightTokenRef = useRef(0);
  const wakeAfterRef = useRef(0);
  const runReconciliationRef = useRef(null);

  const clearReconcileTimer = useCallback(() => {
    if (reconcileTimerRef.current) {
      clearTimeout(reconcileTimerRef.current);
      reconcileTimerRef.current = null;
    }
  }, []);

  const reconcileAppliedSnapshot = useCallback((data, readOperation) => {
    let message = null;
    let finalizeCandidate = null;
    for (const [id, record] of unresolvedRef.current) {
      // A request watermark establishes causal eligibility, not database order.
      if (record.watermark === null || readOperation <= record.watermark) continue;
      const candidate = findVariantInSession(data, record.versionIndex, record.qNo);
      const candidateId = candidate?.candidate_id || candidate?.id || candidate?.question_id;
      if (record.status === 'unknown' || record.status === 'pending') continue;
      const confirmed = record.status === 'confirmed' && (record.action === 'accept'
        ? candidateId === id && candidate.status === 'approved'
        : record.action === 'unapprove'
        ? candidateId === id && candidate.status === 'pending_review'
        : candidateId && candidateId === record.response?.question_id
          && (record.action === 'reject' ? candidateId !== id : candidate.is_reverted));

      if (confirmed) {
        unresolvedRef.current.delete(id);
        actionKeysRef.current.delete(record.binding);
        if (record.action === 'accept') finalizeCandidate = record;
        else setInspection(prev => prev?.initialConfirmation ? null : prev);
        continue;
      }

      // Candidate was replaced in snapshot: retire old accept overlay without affecting new candidate.
      if (record.status === 'confirmed' && candidateId && candidateId !== (['accept', 'unapprove'].includes(record.action) ? id : record.response?.question_id)) {
        unresolvedRef.current.delete(id);
        actionKeysRef.current.delete(record.binding);
        message = {
          type: record.status === 'failed' ? 'error' : 'info',
          candidateId: id,
          nonce: ++toastNonceRef.current,
          text: record.status === 'failed'
            ? `Chưa lưu được thao tác duyệt câu ${record.qNo} (${versionLabel(data, record.versionIndex)}). Đã hoàn tác biến thể này.`
            : `Biến thể câu ${record.qNo} (${versionLabel(data, record.versionIndex)}) đã được thay thế.`,
        };
        continue;
      }

      // Only settle as failed when POST itself returned a deterministic failure.
      if (record.status === 'failed') {
        unresolvedRef.current.delete(id);
        const failure = record.failure;
        const code = extractErrorCode(failure);
        const httpStatus = getHttpStatus(failure);
        const rejectedBeforeReservation = record.action === 'reject'
          && httpStatus === 503 && code === 'ERR_AI_SERVICE_UNAVAILABLE';
        if ((!record.previousAttempt && rejectedBeforeReservation)
            || ['ERR_OPERATION_FINISHED', 'ERR_ATTEMPT_REPLAYED'].includes(code)) {
          actionKeysRef.current.delete(record.binding);
        }
        message = {
          type: 'error',
          candidateId: id,
          nonce: record.failureNonce || ++toastNonceRef.current,
          text: record.action === 'accept'
            ? `Chưa lưu được thao tác duyệt câu ${record.qNo} (${versionLabel(data, record.versionIndex)}). Đã hoàn tác biến thể này. ${failure ? extractErrorString(failure, '') : ''}`
            : extractErrorString(failure, 'Thao tác chưa đối soát được. Vui lòng đọc lại trạng thái.'),
        };
      }
    }
    try { persistOperations(); } catch { /* Keep in-memory evidence if storage becomes unavailable. */ }
    setUnresolvedCount(unresolvedRef.current.size);
    setReviewSyncRequired([...unresolvedRef.current.values()].some(record => record.needsSync));
    setOptimisticApprovedIds(prev => new Set([...prev].filter(cid => unresolvedRef.current.has(cid))));
    if (message) setActionMessage(message);
    else if (unresolvedRef.current.size === 0) setActionMessage(prev => prev?.reconciliation ? null : prev);
    if (finalizeCandidate && unresolvedRef.current.size === 0 && pendingRef.current.size === 0
        && data.progress?.ready && data.status === 'reviewed' && !data.read_only
        && finalizeCandidate.completionEpoch === navigationEpoch.current) setApprovalFocus('finalize');
  }, [persistOperations]);

  const loadData = useCallback(async ({ background = false, recover = true, quiet = false, reconcile = false } = {}) => {
    if (!sessionId) {
      if (isMountedRef.current) {
        setIsLoading(false);
        setError('Không có mã lượt tạo đề hợp lệ.');
      }
      return;
    }

    const currentOp = ++loadOperationRef.current;
    const targetSessionId = sessionId;
    const targetAccountKey = currentAccountRef.current;
    const targetVisit = currentReviewVisit();

    if (!background) setIsLoading(true);
    setError(null);
    setIsShuffle409(false);
    setLockedDetail(null);

    const isStillValidContext = () => (
      isMountedRef.current &&
      activeSessionIdRef.current === targetSessionId &&
      currentAccountRef.current === targetAccountKey &&
      currentReviewVisit() === targetVisit
    );

    try {
      const rawData = await loadSession(targetSessionId);
      if (!isStillValidContext()) {
        return reconcile ? { status: 'cancelled' } : undefined;
      }
      let data = adaptReviewSnapshot(rawData);
      // A superseded read still reconciles its own mutation; it cannot repaint UI.
      if (loadOperationRef.current !== currentOp) {
        return reconcile ? { status: 'superseded', data } : undefined;
      }
      let active = data?.exam_versions?.some(v => v.questions?.some(q => q.status === 'regenerating'));
      if (active && recover && !data.read_only && data.generation_mode !== 'shuffle_only') {
        const response = await recoverSession(targetSessionId);
        if (!isStillValidContext()) return reconcile ? { status: 'cancelled' } : undefined;
        if (loadOperationRef.current !== currentOp) {
          return reconcile ? { status: 'superseded', data } : undefined;
        }
        data = adaptReviewSnapshot(response.snapshot);
        active = response.has_active_operation;
      }
      setActiveRecovery(Boolean(active));
      if (!background) setInspection(null);
      setSession(data);
      setLockedDetail(null);

      const initialApproved = extractApprovedIds(data);
      setApprovedVariantIds(initialApproved);
      reconcileAppliedSnapshot(data, currentOp);
      setIsLoading(false);
      return reconcile ? { status: 'applied', data, superseded: false } : data;
    } catch (err) {
      if (!isStillValidContext()) {
        return reconcile ? { status: 'cancelled', error: err } : undefined;
      }
      if (loadOperationRef.current !== currentOp) {
        return reconcile ? { status: 'superseded', error: err } : undefined;
      }

      if (quiet || reconcile) {
        return reconcile ? { status: 'failed', error: err } : undefined;
      }
      const httpStatus = err?.response?.status ?? err?.status;
      const errCode =
        err?.response?.data?.error_code ??
        err?.response?.data?.code ??
        err?.errorCode;
      const isLocked423 = httpStatus === 423 || errCode === 'ERR_SESSION_LOCKED';
      const isShuffle409 =
        httpStatus === 409 &&
        ['ERR_SHUFFLE_REQUIRED', 'ERR_STAGE_FINALIZING'].includes(errCode);

      if (isShuffle409) {
        setIsShuffle409(true);
        setError('Lượt tạo đề đã chốt thứ tự đề thi. Vui lòng chuyển sang màn hình Xem trước & Phê duyệt.');
        setIsLoading(false);
        return;
      }

      if (isLocked423) {
        try {
          const detail = await loadSessionDetail(targetSessionId);
          if (
            !isMountedRef.current ||
            loadOperationRef.current !== currentOp ||
            activeSessionIdRef.current !== targetSessionId
          ) {
            return;
          }
          if (['approved', 'exported'].includes(detail?.status)) {
            setLockedDetail(detail);
            setIsLoading(false);
            return;
          }
          setError('Trạng thái phiên không khớp điều kiện khóa duyệt. Vui lòng thử lại hoặc về Dashboard.');
          setIsLoading(false);
          return;
        } catch (detailErr) {
          if (
            !isMountedRef.current ||
            loadOperationRef.current !== currentOp ||
            activeSessionIdRef.current !== targetSessionId
          ) {
            return;
          }
          setError(
            extractErrorString(
              detailErr,
              extractErrorString(err, 'Không thể tải chi tiết lượt tạo đề.'),
            ),
          );
          setIsLoading(false);
          return;
        }
      }

      if (background) {
        setReviewSyncRequired(true);
        setActionMessage({ type: 'error', text: 'Thao tác chưa đối soát được. Vui lòng đọc lại trạng thái.' });
      }
      else setError(extractErrorString(err, 'Không thể tải chi tiết lượt tạo đề.'));
      setIsLoading(false);
    }
  }, [sessionId, loadSession, loadSessionDetail, recoverSession, reconcileAppliedSnapshot, currentReviewVisit]);

  const runBoundedReconciliation = useCallback(async ({ manual = false } = {}) => {
    const targetSessionId = sessionId;
    const targetAccountKey = currentAccountRef.current;
    const targetVisit = currentReviewVisit();
    const validContext = () => (
      isMountedRef.current &&
      activeSessionIdRef.current === targetSessionId &&
      currentAccountRef.current === targetAccountKey &&
      currentReviewVisit() === targetVisit
    );

    if (reconcileInFlightRef.current) {
      reconcilePendingRef.current = true;
      if (manual) reconcilePendingManualRef.current = true;
      return;
    }

    clearReconcileTimer();

    if (manual) {
      reconcileSupersededRef.current = 0;
      for (const record of unresolvedRef.current.values()) {
        record.retryCount = 0;
        record.needsSync = false;
      }
      setReviewSyncRequired(false);
    }

    const flightToken = ++reconcileFlightTokenRef.current;
    reconcileInFlightRef.current = true;
    reconcilePendingRef.current = false;
    reconcilePendingManualRef.current = false;

    try {
      // First establish ownership/readability before replaying an uncertain request.
      const contextRead = await loadData({ background: true, recover: false, reconcile: true });
      if (!validContext()) return;
      let replayed = false;
      for (const [id, record] of unresolvedRef.current) {
        if (recoveryStorageBlockedRef.current || contextRead?.status !== 'applied' || record.status !== 'unknown' || !record.attempt) continue;
        replayed = true;
        record.previousAttempt = record.attempt;
        try {
          const response = record.action === 'reject'
            ? await regenerateQuestionFn(targetSessionId, id, record.attempt.key, { reasons: record.attempt.reasons })
            : await ({ accept: acceptQuestionFn, unapprove: unapproveQuestionFn }[record.action] || revertQuestionFn)(targetSessionId, id, record.attempt.key);
          if (!validContext()) return;
          record.response = response;
          if (validateReviewResponse(record.action, targetSessionId, id, response)) record.status = 'confirmed';
        } catch (error) {
          if (!validContext()) return;
          record.failure = error;
          const status = getHttpStatus(error);
          if ((status >= 400 && status < 500 && !(status === 409 && extractErrorCode(error) === 'ERR_QUESTION_BUSY') && status !== 429)
            || (status === 503 && extractErrorCode(error) === 'ERR_AI_SERVICE_UNAVAILABLE')) {
            record.status = 'failed';
            if (record.action === 'accept') setOptimisticApprovedIds(previous => new Set([...previous].filter(candidate => candidate !== id)));
          }
        }
      }
      try { persistOperations(); } catch { /* Preserve in-memory identity. */ }
      const result = replayed && contextRead?.status === 'applied'
        ? await loadData({ background: true, recover: false, reconcile: true }) : contextRead;
      if (!validContext()) return;
      if (result?.status === 'cancelled') return;

      if (result?.status === 'applied') {
        reconcileSupersededRef.current = 0;
      }

      if (unresolvedRef.current.size === 0) {
        return;
      }

      if (reconcilePendingRef.current) {
        return;
      }

      if (result?.status === 'superseded') {
        reconcileSupersededRef.current += 1;
        if (reconcileSupersededRef.current <= MAX_SUPERSEDED_RETRIES) {
          reconcileTimerRef.current = setTimeout(() => {
            reconcileTimerRef.current = null;
            void runBoundedReconciliation();
          }, 500);
        } else {
          for (const record of unresolvedRef.current.values()) {
            if (record.watermark !== null) record.needsSync = true;
          }
          setReviewSyncRequired(true);
        }
        return;
      }

      let nextDelay = null;
      for (const record of unresolvedRef.current.values()) {
        if (record.watermark === null) continue;
        const attemptIndex = record.retryCount ?? 0;
        if (attemptIndex < RECONCILE_RETRY_DELAYS_MS.length) {
          record.retryCount = attemptIndex + 1;
          const candidateDelay = RECONCILE_RETRY_DELAYS_MS[attemptIndex];
          nextDelay = nextDelay === null ? candidateDelay : Math.min(nextDelay, candidateDelay);
        } else {
          record.needsSync = true;
          // Snapshot failure never changes an authoritative mutation outcome.
        }
      }

      const retryAfter = getHttpStatus(result?.error) === 429 ? getRetryAfterMs(result.error) : 0;
      if (retryAfter > 30000) {
        for (const record of unresolvedRef.current.values()) {
          if (record.watermark !== null) record.needsSync = true;
        }
        setReviewSyncRequired(true);
        return;
      }

      if (nextDelay !== null) {
        const delay = Math.max(nextDelay, retryAfter);
        reconcileTimerRef.current = setTimeout(() => {
          reconcileTimerRef.current = null;
          void runBoundedReconciliation();
        }, delay);
      } else {
        setReviewSyncRequired([...unresolvedRef.current.values()].some(r => r.needsSync));
      }
    } finally {
      if (reconcileFlightTokenRef.current === flightToken) {
        reconcileInFlightRef.current = false;
        const pending = reconcilePendingRef.current;
        const pendingManual = reconcilePendingManualRef.current;
        reconcilePendingRef.current = false;
        reconcilePendingManualRef.current = false;
        if (pending && validContext()) {
          void runBoundedReconciliation({ manual: pendingManual });
        }
      }
    }
  }, [clearReconcileTimer, currentReviewVisit, loadData, sessionId, persistOperations, regenerateQuestionFn, acceptQuestionFn, revertQuestionFn, unapproveQuestionFn]);
  runReconciliationRef.current = runBoundedReconciliation;

  useEffect(() => {
    isMountedRef.current = true;
    activeSessionIdRef.current = sessionId;
    if (reviewVisitRef.current.sessionId !== sessionId) {
      reviewVisitRef.current = { sessionId, id: reviewVisitRef.current.id + 1 };
    }
    loadOperationRef.current += 1;
    mutationOperationRef.current += 1;
    retryOperationRef.current += 1;

    if (navigationTimerRef.current) {
      clearTimeout(navigationTimerRef.current);
      navigationTimerRef.current = null;
    }
    cancelAutoAdvance();
    clearReconcileTimer();
    reconcileSupersededRef.current = 0;
    reconcileInFlightRef.current = false;
    reconcilePendingRef.current = false;
    reconcilePendingManualRef.current = false;
    reconcileFlightTokenRef.current += 1;

    // Reset sạch sẽ dữ liệu của phiên trước để tránh rò rỉ hoặc hiển thị nhầm khi đang tải phiên mới
    setSession(null);
    setLockedDetail(null);
    setError(null);
    setIsShuffle409(false);
    setActiveVersionTab(1);
    setSelectedQuestionNo(1);
    setIsRetryingAll(false);
    setReviewSyncRequired(false);
    setInspection(null);
    setApprovalFocus(null);
    setApprovedVariantIds(new Set());
    setOptimisticApprovedIds(new Set());
    setActionMessage(null);
    setPendingActions(new Map());
    actionKeysRef.current.clear();
    focusCommandsRef.current = null;
    setFocusSyncRequired(false);
    restoredViewRef.current = null;
    pendingRef.current.clear();
    unresolvedRef.current.clear();
    recoveryStorageBlockedRef.current = false;
    setPersistenceError(null);
    setUnresolvedCount(0);
    setActiveRecovery(false);

    const userId = useAuthStore.getState().user?.id;
    if (userId) {
      try {
        for (const [id, saved] of reviewOperationStore(userId, sessionId).read()) {
          const record = { ...saved, watermark: 0, retryCount: 0, needsSync: true, status: saved.status === 'confirmed' && validateReviewResponse(saved.action, sessionId, id, saved.response) ? 'confirmed' : saved.status === 'failed' ? 'failed' : 'unknown' };
          unresolvedRef.current.set(id, record);
          actionKeysRef.current.set(record.binding, record.attempt);
        }
        setUnresolvedCount(unresolvedRef.current.size);
        setReviewSyncRequired(unresolvedRef.current.size > 0);
      } catch { recoveryStorageBlockedRef.current = true; setPersistenceError('Không đọc được trạng thái thao tác đã lưu. Dữ liệu phục hồi được giữ nguyên.'); setReviewSyncRequired(true); }
    }
    loadData().then(() => {
      if (unresolvedRef.current.size && isMountedRef.current) void runReconciliationRef.current?.();
    });

    return () => {
      isMountedRef.current = false;
      loadOperationRef.current += 1;
      mutationOperationRef.current += 1;
      retryOperationRef.current += 1;
      if (navigationTimerRef.current) {
        clearTimeout(navigationTimerRef.current);
        navigationTimerRef.current = null;
      }
      cancelAutoAdvance();
      clearReconcileTimer();
      reconcileSupersededRef.current = 0;
      reconcileInFlightRef.current = false;
      reconcilePendingRef.current = false;
      reconcilePendingManualRef.current = false;
      reconcileFlightTokenRef.current += 1;
    };
  }, [cancelAutoAdvance, clearReconcileTimer, loadData, sessionId, accountKey]);

  const retryPersistenceRecovery = async () => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId || pendingRef.current.size) return;
    try {
      const saved = reviewOperationStore(userId, sessionId).read();
      const merged = new Map(unresolvedRef.current);
      for (const [id, record] of saved) {
        const retained = merged.get(id);
        if (retained && (retained.attempt.key !== record.attempt.key
            || JSON.stringify(retained.attempt.reasons) !== JSON.stringify(record.attempt.reasons))) {
          throw new Error('Conflicting recovery identity');
        }
        if (!retained) merged.set(id, { ...record, watermark: 0, retryCount: 0, needsSync: true,
          status: record.status === 'confirmed' && validateReviewResponse(record.action, sessionId, id, record.response)
            ? 'confirmed' : record.status === 'failed' ? 'failed' : 'unknown' });
      }
      // Write only after the existing recovery data has been read and validated.
      reviewOperationStore(userId, sessionId).write([...merged.entries()]);
      unresolvedRef.current = merged;
      for (const record of merged.values()) actionKeysRef.current.set(record.binding, record.attempt);
      recoveryStorageBlockedRef.current = false;
      setPersistenceError(null);
      setUnresolvedCount(merged.size);
      await runReconciliationRef.current?.({ manual: true });
    } catch {
      recoveryStorageBlockedRef.current = true;
      setPersistenceError('Chưa khôi phục được bộ nhớ thao tác. Dữ liệu phục hồi được giữ nguyên.');
    }
  };

  const handleOpenSolutionModal = (_variant, qNo, versionIndex, initialConfirmation = null) => {
    cancelAutoAdvance();
    setSelectedQuestionNo(qNo);
    setInspection({ qNo, versionIndex, initialConfirmation });
  };

  const isFinalLocked = ['approved', 'exported'].includes(session?.status);
  const isPreviewBlocked = isFinalLocked || Boolean(session?.read_only);
  const isShuffleOnly = session?.generation_mode === 'shuffle_only';
  const isReviewReadOnly = isPreviewBlocked || isShuffleOnly;
  const canRetryPartial = session?.status === 'partial_generated' && !isFinalLocked && !isShuffleOnly;

  async function mutate(action, selection, reasons = []) {
    if (recoveryStorageBlockedRef.current || !selection || isReviewReadOnly || isRetryingAll) return;
    const { variant, versionIndex, qNo } = selection;
    const id = variant.candidate_id || variant.id || variant.question_id;
    if (!id || pendingRef.current.has(id) || unresolvedRef.current.has(id) || variant.status === 'regenerating') return;
    if (action === 'reject' && (variant.result_kind === 'ORIGINAL_CLONE' || activeRecovery || [...pendingRef.current.values()].includes('reject'))) return;
    const op = mutationOperationRef.current;
    const targetAccountKey = currentAccountRef.current;
    const current = () => isMountedRef.current && activeSessionIdRef.current === sessionId && currentAccountRef.current === targetAccountKey && mutationOperationRef.current === op;
    const binding = JSON.stringify([action, id]);
    const previousAttempt = actionKeysRef.current.get(binding);
    const attempt = previousAttempt || { key: generateClientUUID(), reasons };
    const { key } = attempt;
    actionKeysRef.current.set(binding, attempt);
    pendingRef.current.set(id, action);
    setPendingActions(new Map(pendingRef.current));
    const record = { action, versionIndex, qNo, binding, previousAttempt, watermark: null, needsSync: false, status: 'pending', retryCount: 0, attempt };
    unresolvedRef.current.set(id, record);
    try { persistOperations(); } catch {
      record.status = 'unknown'; record.watermark = loadOperationRef.current;
      pendingRef.current.delete(id);
      setUnresolvedCount(unresolvedRef.current.size);
      setPendingActions(new Map(pendingRef.current));
      setActionMessage({ type: 'error', text: 'Không lưu được trạng thái thao tác. Vui lòng thử lại.' });
      return;
    }
    setUnresolvedCount(unresolvedRef.current.size);
    if (action !== 'accept') {
      cancelAutoAdvance();
    }
    if (action === 'unapprove') {
      setOptimisticApprovedIds(prev => (prev.has(id) ? new Set([...prev].filter(candidate => candidate !== id)) : prev));
    }
    if (action === 'accept') {
      setOptimisticApprovedIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      // Navigate after brief optimistic feedback; missing slots are real destinations.
      const scheduledEpoch = ++navigationEpoch.current;
      setInspection(null);
      const approved = new Set([...approvedVariantIds, ...optimisticApprovedIds, id]);
      for (const [pendingId, pendingAction] of pendingRef.current) {
        if (pendingAction === 'accept') approved.add(pendingId);
      }
      const next = findNextUnreviewed(session, versionIndex, qNo, approved, { pendingActions: pendingRef.current });
      if (next) {
        const performAdvance = () => {
          if (!current() || navigationEpoch.current !== scheduledEpoch) return;
          setActiveVersionTab(next.version);
          setSelectedQuestionNo(next.number);
          setApprovalFocus(next.number === qNo ? { version: next.version } : next.number);
          if (session.status === 'generating' && session.generation_focus && next.number !== qNo) {
            const position = sourceNumbers.indexOf(next.number) + 1;
            if (position > 0) changeFocus(session.generation_focus, position);
          }
        };
        const delayMs = prefersReducedMotion() ? 0 : Math.max(0, Number(autoAdvanceDelayMs) || 0);
        cancelAutoAdvance();
        if (delayMs <= 0) {
          performAdvance();
        } else {
          autoAdvanceTimerRef.current = setTimeout(() => {
            autoAdvanceTimerRef.current = null;
            performAdvance();
          }, delayMs);
        }
      }
    }
    ++loadOperationRef.current;
    setActionMessage(null);
    const completionEpoch = navigationEpoch.current;
    let response;
    let failure;
    try {
      if (action === 'reject') response = await regenerateQuestionFn(sessionId, id, key, { reasons: attempt.reasons });
      else response = await ({ accept: acceptQuestionFn, unapprove: unapproveQuestionFn }[action] || revertQuestionFn)(sessionId, id, key);
    } catch (err) {
      failure = err;
    }
    if (!current()) return;
    pendingRef.current.delete(id);
    setPendingActions(new Map(pendingRef.current));

    if (!failure) {
      record.status = validateReviewResponse(action, sessionId, id, response) ? 'confirmed' : 'unknown';
    } else {
      const httpStatus = getHttpStatus(failure);
      const code = extractErrorCode(failure);
      const knownPreReservationFailure =
        action === 'reject' &&
        httpStatus === 503 &&
        code === 'ERR_AI_SERVICE_UNAVAILABLE';
      const uncertain =
        httpStatus == null ||
        isNetworkOrTimeoutError(failure) ||
        (httpStatus === 409 && code === 'ERR_QUESTION_BUSY') ||
        (httpStatus >= 500 && !knownPreReservationFailure);
      record.status = uncertain ? 'unknown' : 'failed';
      if (!uncertain && action === 'accept') {
        cancelAutoAdvance();
        setOptimisticApprovedIds(previous => new Set([...previous].filter(candidate => candidate !== id)));
        setActionMessage({ type: 'error', candidateId: id, nonce: (record.failureNonce = ++toastNonceRef.current), text: `Chưa lưu được thao tác duyệt câu ${qNo} (${versionLabel(session, versionIndex)}). Đã hoàn tác biến thể này. ${extractErrorString(failure, '')}` });
      }
    }

    record.response = response;
    record.failure = failure;
    record.completionEpoch = completionEpoch;
    record.watermark = loadOperationRef.current;
    try { persistOperations(); } catch { record.needsSync = true; }
    await runBoundedReconciliation();
  }

  const handleRetryAllMissing = async () => {
    if (!canRetryPartial || isRetryingAll) return;
    const currentOp = ++retryOperationRef.current;
    const targetSessionId = sessionId;

    setIsRetryingAll(true);
    setActionMessage(null);

    try {
      await retryGen(targetSessionId);
      if (
        !isMountedRef.current ||
        retryOperationRef.current !== currentOp ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }

      setActionMessage({
        type: 'success',
        text: 'Đã kích hoạt sinh bổ sung các câu còn thiếu. Đang chuyển hướng về tiến trình sinh đề...',
      });

      navigationTimerRef.current = setTimeout(() => {
        if (
          isMountedRef.current &&
          retryOperationRef.current === currentOp &&
          activeSessionIdRef.current === targetSessionId
        ) {
          navigate(stage2Path(targetSessionId));
        }
      }, 1200);
    } catch (err) {
      if (
        !isMountedRef.current ||
        retryOperationRef.current !== currentOp ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }
      setActionMessage({
        type: 'error',
        text: extractErrorString(err, 'Không thể kích hoạt sinh bổ sung toàn bộ.'),
      });
    } finally {
      if (isMountedRef.current && retryOperationRef.current === currentOp) {
        setIsRetryingAll(false);
      }
    }
  };

  const numVersions = session?.config?.n_versions || session?.exam_versions?.length || 1;
  const totalSourceQuestions = session?.source_questions?.length || 0;
  const sourceNumbers = useMemo(() => (session?.source_questions ?? []).map(
    (source, index) => source.question_no ?? source.number ?? index + 1
  ), [session?.source_questions]);
  const generationFocus = session?.status === 'generating' ? session.generation_focus : null;
  const totalLoadedVariants = countTotalLoadedVariants(session);
  const isPartial = session?.status === 'partial_generated';
  const hasLoadedAnyVariants = totalLoadedVariants > 0 || Boolean(session?.raw_snapshot?.versions);
  const totalExpectedSlots = numVersions * totalSourceQuestions;

  // F01: Tự động đưa activeVersionTab về 1 nếu số lượng mã đề của phiên mới nhỏ hơn tab đang chọn
  useEffect(() => {
    if (numVersions > 0 && activeVersionTab > numVersions) {
      setActiveVersionTab(1);
    }
  }, [activeVersionTab, numVersions]);

  const effectiveApprovedIds = useMemo(() => {
    if (optimisticApprovedIds.size === 0) return approvedVariantIds;
    const merged = new Set(approvedVariantIds);
    for (const optId of optimisticApprovedIds) merged.add(optId);
    return merged;
  }, [approvedVariantIds, optimisticApprovedIds]);

  // Tính số câu đã duyệt
  const approvedCount = useMemo(() => {
    let count = 0;
    for (let vIdx = 1; vIdx <= numVersions; vIdx++) {
      for (const qNo of sourceNumbers) {
        const v = findVariantInSession(session, vIdx, qNo);
        if (isVariantApproved(v, effectiveApprovedIds)) {
          count++;
        }
      }
    }
    return count;
  }, [session, numVersions, sourceNumbers, effectiveApprovedIds]);

  // All source positions stay reachable, including missing and already approved pairs.
  const currentQuestionNo = selectedSolution?.versionIndex === activeVersionTab
    ? selectedSolution.qNo
    : sourceNumbers.includes(selectedQuestionNo) ? selectedQuestionNo : sourceNumbers[0] ?? null;
  const currentVariant = findVariantInSession(session, activeVersionTab, currentQuestionNo);
  const names = useMemo(() => questionNames(session?.source_questions), [session?.source_questions]);
  const questionName = (number) => names.get(number)?.name ?? `Câu ${number}`;
  const currentSource = session?.source_questions?.find((source) =>
    currentVariant?.source_question_id && (source.source_question_id || source.id) === currentVariant.source_question_id
  ) || session?.source_questions?.find((source) => (source.question_no ?? source.number) === currentQuestionNo);
  const generationState = (version, number) => session?.exam_versions?.[version - 1]?.slots
    ?.find(slot => slot.question_no === number)?.generation_state;
  const missingLabel = (version, number) => ({
    waiting: 'Chưa sinh',
    generating: 'Đang sinh',
    failed: 'Cần thử lại',
  })[generationState(version, number)] ?? 'Thiếu câu';

  const changeFocus = useCallback((focus, position, retry = false) => {
    const targetAccountKey = currentAccountRef.current;
    const targetVisit = currentReviewVisit();
    let commands = focusCommandsRef.current;
    if (
      commands?.snapshot !== focus.snapshot_id ||
      commands?.sessionId !== sessionId ||
      commands?.accountKey !== targetAccountKey ||
      commands?.reviewVisit !== targetVisit
    ) {
      commands = {
        snapshot: focus.snapshot_id,
        sessionId,
        accountKey: targetAccountKey,
        reviewVisit: targetVisit,
        focus,
        sequence: 0,
        tail: Promise.resolve(),
      };
      focusCommandsRef.current = commands;
    }
    if (focus.revision > commands.focus.revision) commands.focus = focus;
    if (retry && commands.pending && commands.pendingRetryPosition === position) {
      return commands.tail;
    }
    const sequence = ++commands.sequence;
    commands.pending = true;
    if (retry) commands.pendingRetryPosition = position;

    const isLatestValid = () => (
      focusCommandsRef.current === commands &&
      sequence === commands.sequence &&
      isMountedRef.current &&
      activeSessionIdRef.current === sessionId &&
      currentAccountRef.current === targetAccountKey &&
      currentReviewVisit() === targetVisit
    );

    commands.tail = commands.tail.then(async () => {
      if (!isLatestValid()) return;
      try {
        for (let attempt = 0; attempt <= FOCUS_MAX_RETRIES; attempt += 1) {
          if (!isLatestValid()) return;
          try {
            commands.focus = await updateGenerationFocusFn(sessionId, commands.focus, position, retry);
            if (isLatestValid()) setFocusSyncRequired(false);
            return;
          } catch (err) {
            if (!isLatestValid()) return;
            const httpStatus = getHttpStatus(err);
            const code = extractErrorCode(err);
            const latest = err?.response?.data?.detail?.focus;
            if (latest?.snapshot_id === commands.snapshot && latest.revision >= commands.focus.revision) {
              commands.focus = latest;
            }

            if (httpStatus === 401 || httpStatus === 403 || httpStatus === 422) {
              setFocusSyncRequired(true);
              setActionMessage({ type: 'error', text: extractErrorString(err, 'Chưa đồng bộ được vị trí sinh câu đang xem.') });
              return;
            }

            if (httpStatus === 409 && code === 'ERR_CONFIG_CONFLICT') {
              await loadData({ background: true, recover: false, quiet: true });
              if (isLatestValid()) setFocusSyncRequired(true);
              return;
            }

            if (httpStatus === 409 && code === 'ERR_GENERATION_FOCUS_CONFLICT') {
              if (retry) {
                await loadData({ background: true, recover: false, quiet: true });
                if (isLatestValid()) {
                  setFocusSyncRequired(true);
                  setActionMessage({
                    type: 'info',
                    text: 'Vị trí sinh câu đã thay đổi. Cần kiểm tra trạng thái trước khi thử lại.',
                  });
                }
                return;
              }
              if (latest?.source_position === position) {
                if (isLatestValid()) setFocusSyncRequired(false);
                return;
              }
              if (attempt >= FOCUS_MAX_RETRIES) {
                if (isLatestValid()) {
                  setFocusSyncRequired(true);
                  setActionMessage({
                    type: 'error',
                    text: 'Một tab khác đã đổi vị trí sinh câu. Chọn lại câu để tiếp tục.',
                  });
                }
                return;
              }
              continue;
            }

            const retryable = isNetworkOrTimeoutError(err) || httpStatus === 429 || (httpStatus >= 500 && httpStatus < 600);
            if (!retryable) {
              setFocusSyncRequired(true);
              return;
            }

            if (retry) {
              await loadData({ background: true, recover: false, quiet: true });
              if (isLatestValid()) {
                setActionMessage({
                  type: 'info',
                  text: 'Chưa xác minh được thao tác thử lại câu này. Vui lòng kiểm tra trạng thái sinh câu.',
                });
              }
              return;
            }

            const snap = await loadData({ background: true, recover: false, quiet: true, reconcile: true });
            if (!isLatestValid()) return;
            const latestFocus = snap?.data?.generation_focus;
            if (latestFocus?.snapshot_id === commands.snapshot) {
              if (latestFocus.revision >= commands.focus.revision) commands.focus = latestFocus;
              if (latestFocus.source_position === position) {
                setFocusSyncRequired(false);
                return;
              }
            }

            const retryAfter = httpStatus === 429 ? getRetryAfterMs(err) : 0;
            if (attempt >= FOCUS_MAX_RETRIES || retryAfter > 30000) {
              setFocusSyncRequired(true);
              return;
            }

            const delay = retryAfter > 0 ? retryAfter : 500 * (attempt + 1);
            await new Promise((resolve) => setTimeout(resolve, delay));
          }
        }
      } finally {
        if (sequence === commands.sequence) {
          commands.pending = false;
          commands.pendingRetryPosition = null;
        }
      }
    });
    return commands.tail;
  }, [currentReviewVisit, loadData, sessionId, updateGenerationFocusFn]);

  const lazySnapshotId = generationFocus?.snapshot_id;
  const viewedSourcePosition = sourceNumbers.indexOf(currentQuestionNo) + 1;
  const viewedTargetRef = useRef({ version: activeVersionTab, questionNo: currentQuestionNo });
  viewedTargetRef.current = { version: activeVersionTab, questionNo: currentQuestionNo };
  useEffect(() => {
    if (!lazySnapshotId || session?.status !== 'generating') return;
    let active = true;
    let timer;
    const refresh = async () => {
      if (reconcileInFlightRef.current) {
        if (active) timer = setTimeout(refresh, 2000);
        return;
      }
      let nextDelay = 2000;
      {
        const data = await loadData({ background: true, recover: false, quiet: true });
        const focus = data?.generation_focus;
        const commands = focusCommandsRef.current;
        if (active && focus && !focusSyncRequired && focus.source_position === viewedSourcePosition
            && !focus.lease_active && Date.now() >= wakeAfterRef.current) {
          const hasWaiting = data.exam_versions.some(version => version.slots
            .slice(focus.source_position - 1, focus.window_end)
            .some(slot => slot.generation_state === 'waiting'));
          const needsFinish = data.progress?.expected_slots > 0 &&
            data.progress.current_slots === data.progress.expected_slots;
          if ((hasWaiting || needsFinish) &&
              (!commands || (!commands.pending && commands.focus.revision <= focus.revision))) {
            wakeAfterRef.current = Date.now() + 6000;
            await changeFocus(focus, focus.source_position);
          }
        }
        const { version: targetVersion, questionNo: targetQuestionNo } = viewedTargetRef.current;
        const viewedSlot = data?.exam_versions?.[targetVersion - 1]?.slots
          ?.find(slot => slot.question_no === targetQuestionNo);
        if (viewedSlot && !viewedSlot.candidate && viewedSlot.generation_state !== 'failed') {
          nextDelay = 1000;
        }
      }
      if (active) timer = setTimeout(refresh, nextDelay);
    };
    timer = setTimeout(refresh, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [changeFocus, focusSyncRequired, lazySnapshotId, loadData, session?.status, viewedSourcePosition]);

  const selectVersion = (version) => {
    cancelAutoAdvance();
    ++navigationEpoch.current;
    const question = currentQuestionNo ?? selectedQuestionNo;
    setSelectedQuestionNo(question);
    setActiveVersionTab(version);
    setInspection(null);
  };
  const handleVersionKeyDown = (event, version) => {
    const next = event.key === 'ArrowRight' ? version % numVersions + 1
      : event.key === 'ArrowLeft' ? (version + numVersions - 2) % numVersions + 1
      : event.key === 'Home' ? 1 : event.key === 'End' ? numVersions : null;
    if (next === null) return;
    event.preventDefault();
    selectVersion(next);
    event.currentTarget.parentNode?.querySelector(`[data-review-version="${next}"]`)?.focus();
  };
  const goToNextUnreviewed = () => {
    cancelAutoAdvance();
    ++navigationEpoch.current;
    if (reviewSyncRequired || persistenceError) {
      setActionMessage({ type: 'error', text: 'Cần đọc lại trạng thái review trước khi tiếp tục.' });
      return;
    }
    const next = findNextUnreviewed(session, activeVersionTab, currentQuestionNo ?? sourceNumbers[0] ?? 1,
      effectiveApprovedIds, { wrapAround: true, pendingActions: pendingRef.current });
    if (next) {
      const changedQuestion = next.number !== currentQuestionNo;
      setSelectedQuestionNo(next.number);
      setActiveVersionTab(next.version);
      setInspection(null);
      if (generationFocus && changedQuestion) {
        const nextPos = sourceNumbers.indexOf(next.number) + 1;
        if (nextPos > 0) changeFocus(generationFocus, nextPos);
      }
      return;
    }
    setActionMessage(pendingRef.current.size > 0
      ? { type: 'info', text: 'Đang lưu các thao tác kiểm duyệt.' }
      : isFinalizeDisabled
      ? { type: 'info', text: 'Đang chờ phiên sẵn sàng xem trước.' }
      : { type: 'success', text: 'Không còn câu chưa duyệt.' });
  };

  const handleSelectNavigatorQuestion = (qNo) => {
    cancelAutoAdvance();
    ++navigationEpoch.current;
    setSelectedQuestionNo(qNo);
    setInspection(null);
    if (generationFocus && (focusSyncRequired || qNo !== currentQuestionNo || generationFocus.source_position !== sourceNumbers.indexOf(qNo) + 1)) {
      changeFocus(generationFocus, sourceNumbers.indexOf(qNo) + 1);
    }
  };

  useEffect(() => {
    const viewKey = `${accountKey}:${sessionId}`;
    if (!session || session.id !== sessionId || restoredViewRef.current === viewKey) return;
    restoredViewRef.current = viewKey;
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(`review-view:${sessionId}`) || 'null');
    } catch { /* The saved view is optional. */ }
    const preferredVersion = Number.isInteger(saved?.version) && saved.version >= 1 && saved.version <= numVersions
      ? saved.version : 1;
    setActiveVersionTab(preferredVersion);
    if (session.status === 'generating' && session.generation_focus) {
      const focusNumber = sourceNumbers[session.generation_focus.source_position - 1];
      const readySlot = findReadySlot(session, sourceNumbers, preferredVersion, focusNumber);
      if (readySlot) {
        setSelectedQuestionNo(readySlot.questionNo);
        setActiveVersionTab(readySlot.version);
      } else if (focusNumber !== undefined) {
        setSelectedQuestionNo(focusNumber);
      }
    } else if (sourceNumbers.includes(saved?.question)) setSelectedQuestionNo(saved.question);
  }, [session, sessionId, accountKey, numVersions, sourceNumbers]);
  useEffect(() => {
    if (!session || session.id !== sessionId || restoredViewRef.current !== `${accountKey}:${sessionId}`) return;
    try {
      sessionStorage.setItem(`review-view:${sessionId}`, JSON.stringify({
        version: activeVersionTab, question: currentQuestionNo,
      }));
    } catch { /* Storage may be unavailable. */ }
  }, [session, sessionId, accountKey, activeVersionTab, currentQuestionNo]);

  useEffect(() => {
    if (approvalFocus === null || selectedSolution) return;
    const selector = approvalFocus === 'finalize'
      ? '[data-review-finalize]'
      : typeof approvalFocus === 'object' && approvalFocus.version
      ? `[data-review-version="${approvalFocus.version}"]`
      : `[data-review-nav-q="${approvalFocus}"]`;
    workspaceRef.current?.querySelector(selector)?.focus();
    setApprovalFocus(null);
  }, [approvalFocus, selectedSolution]);

  const isFinalizeDisabled =
    session?.progress?.ready !== true || session?.status !== 'reviewed' || activeRecovery || isPreviewBlocked || reviewSyncRequired || Boolean(persistenceError) || pendingActions.size > 0 || unresolvedCount > 0 || isRetryingAll;

  const isSelectedVariantApproved = useMemo(() => {
    return isVariantApproved(selectedSolution?.variant, effectiveApprovedIds);
  }, [selectedSolution, effectiveApprovedIds]);

  const currentArrival = reviewArrival?.sessionId === sessionId && reviewArrival?.accountKey === accountKey ? reviewArrival : null;
  const arrival = useReviewArrival({ rootRef: workspaceRef,
    visitKey: `${location.key}:${sessionId}:${accountKey}`,
    requested: Boolean(currentArrival), ready: !isLoading && Boolean(session) && !activeRecovery,
    blocked: Boolean(error || persistenceError || lockedDetail || reviewSyncRequired || session && session.status !== 'generated') });
  const settleArrival = () => {
    arrivalInteracted.current = true;
    if (arrival.phase !== 'complete') arrival.settle();
  };

  useEffect(() => {
    if (!currentArrival || isLoading || error || lockedDetail || arrival.phase === 'chrome') return;
    if (!arrivalInteracted.current && !arrivalFocused.current) {
      workspaceRef.current?.querySelector(`[data-review-nav-q="${currentQuestionNo}"]`)?.focus({ preventScroll: true });
      arrivalFocused.current = true;
    }
  }, [currentArrival, isLoading, error, lockedDetail, currentQuestionNo, arrival.phase]);



  const currentContentKey = currentVariant?.candidate_id || currentVariant?.id || currentVariant?.question_id || 'missing';
  const slideMetaRef = useRef({ sessionId: null, questionNo: null, versionIndex: null, contentKey: null, ...EMPTY_SLIDE_STATE });
  const canComputeSlide = !isLoading
    && Boolean(session)
    && session.id === sessionId
    && arrival.phase === 'complete'
    && !prefersReducedMotion();
  const slideState = deriveSlideState(slideMetaRef.current, {
    ready: canComputeSlide,
    sessionId,
    questionNo: currentQuestionNo,
    versionIndex: activeVersionTab,
    contentKey: currentContentKey,
    sourceNumbers,
  });

  useLayoutEffect(() => {
    if (!canComputeSlide || currentQuestionNo === null) {
      slideMetaRef.current = {
        sessionId: null,
        questionNo: null,
        versionIndex: null,
        contentKey: null,
        ...EMPTY_SLIDE_STATE,
      };
      return;
    }
    slideMetaRef.current = {
      sessionId,
      questionNo: currentQuestionNo,
      versionIndex: activeVersionTab,
      contentKey: currentContentKey,
      qDir: slideState.qDir,
      vDir: slideState.vDir,
      vKind: slideState.vKind,
    };
  }, [canComputeSlide, sessionId, currentQuestionNo, activeVersionTab, currentContentKey, slideState.qDir, slideState.vDir, slideState.vKind]);

  if (isLoading) {
    return <Stage3ReviewSkeleton arrivalPending={Boolean(currentArrival)} />;
  }

  if (lockedDetail) {
    return (
      <main className="paper-ui stage3-review-workspace stage3-review-state">
        <div
          role="status"
          data-testid="stage3-banner-locked"
          className="atelier-sheet border-[var(--atelier-success-border)] bg-[var(--atelier-success-bg)] p-8 text-center"
        >
          <Lock className="mx-auto h-12 w-12 text-[var(--atelier-success)]" />
          <h2 className="mt-4 text-xl font-bold text-[var(--atelier-ink-strong)]">
            Đề thi đã được phê duyệt và khóa nội dung vĩnh viễn
          </h2>
          {lockedDetail.title && (
            <p className="mt-2 text-sm font-medium text-[var(--atelier-success)]">{lockedDetail.title}</p>
          )}
          <p className="mt-2 text-sm text-[var(--atelier-ink-muted)]">
            Lượt tạo đề đã được phê duyệt. Mọi thao tác duyệt hoặc tạo lại biến thể đã được khóa; bạn có thể chuyển sang màn hình Xuất đề để tải gói đề thi.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" data-testid="stage3-btn-goto-export" onClick={() => navigate(exportPath(sessionId))}
              className="atelier-btn atelier-btn--primary">
              Đi đến xuất đề
            </button>

            <button
              type="button"
              data-testid="stage3-btn-goto-preview"
              onClick={() => navigate(stage3PreviewPath(sessionId))}
              className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 !text-xs border-[var(--atelier-success-border)] text-[var(--atelier-success)]"
            >
              Xem lại bản rà soát (chỉ đọc)
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="paper-ui stage3-review-workspace stage3-review-state">
        <div className="mx-auto max-w-xl">
          <div
            role="alert"
            className="atelier-sheet border-[var(--atelier-danger-border)] bg-[var(--atelier-danger-bg)] p-6 text-center"
          >
            <AlertCircle className="mx-auto h-10 w-10 text-[var(--atelier-danger)]" />
            <h2 className="mt-3 text-lg font-bold text-[var(--atelier-ink-strong)]">Không thể tải đề thi</h2>
            <p className="mt-1 text-sm text-[var(--atelier-danger)]">{error}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {isShuffle409 ? (
                <button
                  type="button"
                  data-testid="stage3-btn-goto-preview-409"
                  onClick={() => navigate(stage3PreviewPath(sessionId))}
                  className="atelier-btn atelier-btn--primary !min-h-[38px] !px-4 !text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Chuyển tới Xem trước & Phê duyệt
                </button>
              ) : (
                <button
                  type="button"
                  onClick={loadData}
                  className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 !text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Thử lại
                </button>
              )}
              <button type="button" onClick={() => navigate(stage2Path(sessionId))}
                className="stage3-return-progress">Xem tiến trình tạo đề</button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const isAllApproved = !isFinalizeDisabled;
  const headerBadge = isFinalLocked
    ? { label: 'Đã phê duyệt & Khóa đề', className: 'border-[var(--atelier-success-border)] bg-[var(--atelier-success-bg)] text-[var(--atelier-success)]' }
    : isReviewReadOnly
    ? { label: 'Chỉ xem', className: 'border-[var(--atelier-seam)] bg-[var(--atelier-canvas-band)] text-[var(--atelier-structural)]' }
    : isPartial
    ? { label: 'Thiếu câu hỏi', className: 'border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] text-[var(--atelier-ochre)]' }
    : isAllApproved
    ? { label: 'Đủ điều kiện xem trước', className: 'border-[var(--atelier-success-border)] bg-[var(--atelier-success-bg)] text-[var(--atelier-success)]' }
    : { label: 'Đang duyệt', className: 'border-[var(--atelier-seam)] bg-[var(--atelier-selection-soft)] text-[var(--atelier-ink-emphasis)]' };

  const currentCandidateId = currentVariant?.candidate_id || currentVariant?.id || currentVariant?.question_id;
  const currentBusy = Boolean(currentCandidateId && (pendingActions.has(currentCandidateId) || unresolvedRef.current.has(currentCandidateId))) || currentVariant?.status === 'regenerating';
  const currentApproved = isVariantApproved(currentVariant, effectiveApprovedIds);
  const currentOptimisticApproved = Boolean(currentCandidateId && optimisticApprovedIds.has(currentCandidateId));
  const currentUnapproving = Boolean(currentCandidateId && pendingActions.get(currentCandidateId) === 'unapprove');
  const mirrorActions = <>
    {!isReviewReadOnly && <div className="stage3-mutation-actions">
      {currentVariant && session?.confirmation_id && session?.job_snapshot_id && <button type="button"
        className="stage3-action-link" data-review-card-revert
        disabled={currentBusy || isRetryingAll || Boolean(persistenceError) || !currentCandidateId}
        onClick={() => handleOpenSolutionModal(currentVariant, currentQuestionNo, activeVersionTab, 'revert')}>Khôi phục đề gốc</button>}
      {currentVariant && currentVariant.result_kind !== 'ORIGINAL_CLONE' && <button type="button" data-review-card-regenerate
        disabled={currentBusy || isRetryingAll || Boolean(persistenceError) || activeRecovery || [...pendingActions.values()].includes('reject') || !currentCandidateId}
        onClick={() => handleOpenSolutionModal(currentVariant, currentQuestionNo, activeVersionTab, 'regenerate')}>Tạo lại</button>}
      {currentVariant && currentVariant.result_kind === 'ORIGINAL_CLONE' && (
        <span
          data-review-clone-note
          className="text-xs font-medium text-[var(--atelier-ink-muted)]"
        >
          Đang dùng bản dự phòng từ đề gốc
        </span>
      )}
      <button type="button" data-review-inline-approve
        data-optimistic-approved={currentOptimisticApproved ? 'true' : undefined}
        className={`stage3-primary-button inline-flex items-center justify-center gap-1.5${currentApproved ? ' is-approved' : ''}`}
        aria-pressed={currentApproved}
        title={currentApproved ? 'Bấm lần nữa để bỏ duyệt' : undefined}
        disabled={currentBusy || isRetryingAll || Boolean(persistenceError) || !currentCandidateId}
        onClick={() => void mutate(currentApproved ? 'unapprove' : 'accept', { variant: currentVariant, qNo: currentQuestionNo, versionIndex: activeVersionTab })}>
        {currentUnapproving ? (
          'Đang xử lý…'
        ) : currentApproved ? (
          <>
            <CheckCircle className="h-4 w-4" aria-hidden="true" />
            <span>Đã duyệt</span>
          </>
        ) : currentBusy ? (
          'Đang xử lý…'
        ) : (
          'Duyệt biến thể'
        )}
      </button>
    </div>}
  </>;

  return (
    <div ref={workspaceRef} className="paper-ui stage3-review-workspace stage3-atelier"
      data-review-phase={arrival.phase} data-review-strategy={arrival.strategy ?? ''}
      data-review-reason={arrival.reason ?? ''}
      data-review-shells={arrival.shellsVisible ? 'true' : 'false'}
      onPointerDownCapture={settleArrival} onKeyDownCapture={settleArrival} onClickCapture={settleArrival}>
      <main className="stage3-shell">
      <div className="stage3-top-bar">
        <div className="stage3-top-bar-inner">
          <Stage3ReviewHeader
            title={session?.title}
            badge={headerBadge}
            generatingInBackground={session?.status === 'generating'}
          />
          {totalSourceQuestions > 0 && <Stage3QuestionIndexBar activeQuestion={currentQuestionNo}
            disabled={isRetryingAll} onSelect={handleSelectNavigatorQuestion}
            items={sourceNumbers.map((number) => {
              const pairs = Array.from({ length: numVersions }, (_, offset) => {
                const variant = findVariantInSession(session, offset + 1, number);
                return reviewPairPresentation(variant, {
                  approved: isVariantApproved(variant, effectiveApprovedIds),
                  busy: Boolean(variant && pendingActions.has(variant.candidate_id || variant.id || variant.question_id)),
                });
              });
              const activePair = pairs[activeVersionTab - 1];
              const label = activePair.state === 'missing' ? missingLabel(activeVersionTab, number) : activePair.label;
              return { number, name: questionName(number), short: names.get(number)?.short, ...activePair, label, ...summarizeReviewQuestion(pairs) };
            })} />}
        </div>
      </div>

      <Stage3ReviewNotifications key={sessionId} message={actionMessage} />
      {focusSyncRequired && generationFocus && <div role="alert" className="stage3-session-notice">
        Chưa đồng bộ được vị trí sinh câu đang xem.
        <button type="button" className="text-highlight underline"
          onClick={() => void changeFocus(generationFocus, sourceNumbers.indexOf(currentQuestionNo) + 1)}>
          Đồng bộ vị trí sinh câu
        </button>
      </div>}
      <ShuffleOnlyConfirmRetry session={session} sessionId={sessionId} onConfirmed={loadData} loadDetail={loadSessionDetail}
        confirmFn={confirmShuffleOnlyFn} currentVisit={currentReviewVisit} />
      {activeRecovery && <div role="status">Đang tạo lại câu hỏi. <button type="button"
        onClick={() => void loadData()}>Kiểm tra lại</button></div>}
      {persistenceError && <div role="alert" className="stage3-session-notice">
        {persistenceError}
        <button type="button" onClick={() => void retryPersistenceRecovery()}>Thử lại bộ nhớ phục hồi</button>
      </div>}
      {reviewSyncRequired && <div role="alert" className="stage3-session-notice">
        {[...unresolvedRef.current.values()].every(record => record.status === 'confirmed')
          ? 'Thao tác đã được lưu. Chưa cập nhật được trạng thái hiển thị.'
          : 'Chưa xác định được kết quả thao tác. Vui lòng kiểm tra lại.'}
        <button type="button" className="text-highlight underline" onClick={() => void runBoundedReconciliation({ manual: true })}>Đọc lại trạng thái</button>
      </div>}

      {/* Cảnh báo phiên đã khóa nội dung (approved / exported) */}
      {isFinalLocked && (
        <div
          role="status"
          data-testid="stage3-banner-locked"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[var(--atelier-success-border)] bg-[var(--atelier-success-bg)] p-4 text-[var(--atelier-success)]"
        >
          <div className="flex items-center gap-3">
            <Lock className="h-5 w-5 shrink-0 text-[var(--atelier-success)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--atelier-ink-strong)]">
                Đề thi đã được phê duyệt và khóa nội dung vĩnh viễn
              </h3>
              <p className="text-xs text-[var(--atelier-success)]">
                Mọi thao tác duyệt hoặc tạo lại biến thể đã bị khóa ở chế độ chỉ xem.
              </p>
            </div>
          </div>
          <button type="button" data-testid="stage3-btn-goto-export" onClick={() => navigate(exportPath(sessionId))}
            className="stage3-primary-button">Tới màn hình Xuất bản</button>
        </div>
      )}

      {/* Cảnh báo trạng thái sinh một phần (partial_generated) */}
      {isPartial && (
        <div
          role="alert"
          className="stage3-session-notice rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] text-[var(--atelier-ochre)]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[var(--atelier-ochre)]" />
            <div>
              <h3 className="text-base font-bold text-[var(--atelier-ink-strong)]">
                Đề thi còn thiếu câu hỏi
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--atelier-ochre)]">
                Một số câu hỏi chưa được tạo thành công. Bạn có thể duyệt các câu đã có
                và sinh bù các câu còn thiếu trước khi xem trước toàn bộ đề.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Thông báo khi backend chưa nạp dữ liệu chi tiết câu hỏi */}
      {!hasLoadedAnyVariants && (
        <div className="stage3-session-notice rounded-[12px] border border-[var(--atelier-seam)] bg-[var(--atelier-paper)] text-center text-[var(--atelier-ink)]">
          <Info className="mx-auto h-8 w-8 text-[var(--atelier-ink-emphasis)]" />
          <h3 className="mt-3 text-base font-semibold text-[var(--atelier-ink-strong)]">
            Đang tải nội dung các mã đề
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--atelier-ink-secondary)]">
            {isPartial
              ? 'Đang tải các câu đã tạo. Vui lòng chờ trước khi sinh bù câu còn thiếu.'
              : 'Các mã đề đã được tạo. Đang tải nội dung từng câu hỏi.'}
          </p>
        </div>
      )}

      <Stage3Comparison source={currentSource} questionNo={currentQuestionNo} questionName={questionName(currentQuestionNo)} versionIndex={activeVersionTab}
        paperReadable={arrival.paperReadable} mirrorReadable={arrival.mirrorReadable}
        contentKey={currentContentKey}
        questionSlideDir={slideState.qDir}
        versionSlideDir={slideState.vDir}
        versionSlideKind={slideState.vKind}
        actions={mirrorActions} tabs={<>
{Array.from({ length: numVersions }, (_, i) => i + 1).map((vIdx) => {
            const isTabActive = activeVersionTab === vIdx;
            return (
              <button
                key={vIdx}
                type="button"
                disabled={isRetryingAll}
                id={`stage3-version-${vIdx}`}
                data-review-version={vIdx}
                role="tab"
                aria-controls="stage3-variant-panel"
                tabIndex={isTabActive ? 0 : -1}
                onKeyDown={(event) => handleVersionKeyDown(event, vIdx)}
                onClick={() => selectVersion(vIdx)}
                aria-selected={isTabActive}

              >
                <span>{versionLabel(session, vIdx)}</span><span className="stage3-tab-count">
                  {Array.from({length: totalSourceQuestions}, (_, i) => i+1).filter(n => isVariantApproved(findVariantInSession(session,vIdx,n), effectiveApprovedIds)).length}/{totalSourceQuestions}
                </span>
              </button>
            );
          })}
      </>}>
        {!currentQuestionNo && <div className="stage3-empty" role="status">Chưa có câu nguồn để đối chiếu.</div>}
        {[currentQuestionNo].filter(Boolean).map((qNo) => {
          const variant = selectedSolution?.qNo === qNo && selectedSolution?.versionIndex === activeVersionTab ? selectedSolution.variant : findVariantInSession(session, activeVersionTab, qNo);
          const isMissing = !variant;

          if (isMissing) {
            if (!hasLoadedAnyVariants) {
              return <p key={qNo} role="status">Đang tải nội dung biến thể để đối chiếu…</p>;
            }

            const firstReadyQNo = sourceNumbers.find(
              (n) => n !== qNo && Boolean(findVariantInSession(session, activeVersionTab, n)),
            );

            return (
              <div
                key={qNo}
                style={{scrollMarginTop: 24}}
                id={`review-${activeVersionTab}-${qNo}`}
                className="rounded-2xl border border-danger-border bg-danger-soft p-5 shadow-soft transition-all"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-xs font-bold text-danger">
                      {names.get(qNo)?.short ?? qNo}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-strong">
                        {questionName(qNo)} ({versionLabel(session, activeVersionTab)}) — {generationFocus
                          ? missingLabel(activeVersionTab, qNo)
                          : 'Chưa được sinh thành công'}
                      </h4>
                      {!generationFocus && <p className="mt-0.5 text-xs text-muted">
                        Chưa có câu cho vị trí này. Hãy sử dụng nút &quot;Sinh bổ sung các câu còn thiếu&quot; để sinh tiếp.
                      </p>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {firstReadyQNo != null && (
                      <button
                        type="button"
                        data-testid="stage3-jump-first-ready"
                        onClick={() => handleSelectNavigatorQuestion(firstReadyQNo)}
                        className="inline-flex items-center gap-1.5 rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-selection-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink-emphasis)] hover:bg-[var(--atelier-canvas-band)] transition-colors"
                      >
                        Tới câu đã sẵn sàng ({questionName(firstReadyQNo)})
                      </button>
                    )}

                    {generationFocus ? generationState(activeVersionTab, qNo) === 'failed' && (
                      <button
                        type="button"
                        data-testid="stage3-retry-generation"
                        className="quiet-button"
                        onClick={() => changeFocus(generationFocus, sourceNumbers.indexOf(qNo) + 1, true)}
                      >
                        Thử lại câu này
                      </button>
                    ) : <button
                      type="button"
                      onClick={handleRetryAllMissing}
                      disabled={isRetryingAll || !canRetryPartial}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-accent-border bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-strong hover:bg-accent disabled:opacity-50 transition-colors"
                    >
                      {isRetryingAll ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>Sinh bổ sung các câu còn thiếu</span>

                    </button>}
                  </div>
                </div>
              </div>
            );
          }

          // Hiển thị câu hỏi đã hoàn tất
          const isApproved = isVariantApproved(variant, effectiveApprovedIds);

          const { isFallback, hasWarning } = getVariantWarningFlags(variant);

          const warningMsg =
            optionReviewWarning(variant) ||
            variant.warning_message ||
            variant.validation_report?.warning ||
            variant.validation_report?.message ||
            'Câu hỏi có cảnh báo nghiệm hoặc ràng buộc cần lưu ý.';

          const busyAction = pendingActions.get(variant.candidate_id || variant.id || variant.question_id);
          const isCardBusy = Boolean(busyAction) || variant.status === 'regenerating';
          return (
            <div
              key={qNo}
              style={{scrollMarginTop: 24}} id={`review-${activeVersionTab}-${qNo}`}
              className="stage3-variant-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--atelier-seam)] pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[12px] border border-[var(--atelier-seam)] bg-[var(--atelier-selection-soft)] text-xs font-bold text-[var(--atelier-ink-emphasis)]">
                    {names.get(qNo)?.short ?? qNo}
                  </span>
                  <span className="text-xs font-semibold text-[var(--atelier-ink-strong)]">
                    {questionName(qNo)} ({versionLabel(session, activeVersionTab)})
                  </span>

                  {/* Badge trạng thái duyệt */}
                  {isApproved ? null : isCardBusy ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-seam)] bg-[var(--atelier-selection-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ink-emphasis)]">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {busyAction === 'reject' || variant.status === 'regenerating' ? 'Đang tạo lại' : busyAction === 'revert' ? 'Đang khôi phục' : 'Đang duyệt'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-seam)] bg-[var(--atelier-canvas-band)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ink)]">
                      Chưa duyệt
                    </span>
                  )}

                  {/* Provenance badges */}
                  {variant.origin === 'original_clone' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-seam)] bg-[var(--atelier-selection-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ink-emphasis)]">
                      <Info className="h-3 w-3" />
                      Giữ nguyên từ đề gốc
                    </span>
                  )}
                  {(variant.is_reverted || variant.origin === 'reverted') && !isApproved && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ochre)]">
                      <RotateCcw className="h-3 w-3" />
                      Đã khôi phục đề gốc — cần duyệt lại
                    </span>
                  )}
                  {(variant.is_reverted || variant.origin === 'reverted') && isApproved && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-seam)] bg-[var(--atelier-selection-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ink-emphasis)]">
                      <RotateCcw className="h-3 w-3" />
                      Đã khôi phục từ đề gốc
                    </span>
                  )}
                  {variant.origin === 'unknown' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-seam)] bg-[var(--atelier-canvas-band)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ink-secondary)]">
                      Chưa xác định nguồn tạo câu
                    </span>
                  )}

                  {/* Badge phản ánh chất lượng thẩm định nếu chưa duyệt */}
                  {!isApproved && hasWarning && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--atelier-ochre)]">
                      <AlertTriangle className="h-3 w-3" />
                      Cần thẩm định (Có cảnh báo)
                    </span>
                  )}

                </div>

              </div>

              {/* Badge Fallback */}
              {isFallback && variant.origin !== 'original_clone' && (
                <div className="mt-3 flex items-center gap-2 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] p-2.5 text-xs text-[var(--atelier-ochre)]">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--atelier-ochre)]" />
                  <span className="font-semibold">
                    Không tạo được biến thể hợp lệ; đã dùng đề gốc đã xác nhận
                  </span>
                  <span className="sr-only"> (Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc)</span>
                </div>
              )}

              {/* Thông báo chi tiết cảnh báo nếu có và không phải fallback */}
              {!isFallback && hasWarning && (
                <div className="mt-3 flex items-start gap-2 rounded-[12px] border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] p-2.5 text-xs text-[var(--atelier-ochre)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--atelier-ochre)]" />
                  <span>{warningMsg}</span>
                </div>
              )}

              <ReviewQuestionContent question={variant} />
              <ReviewSolution question={variant} />




            </div>
          );
        })}
      </Stage3Comparison>

      {selectedSolution && <Stage3InspectionDialog
        key={`${sessionId}-${selectedSolution.versionIndex}-${selectedSolution.qNo}-${selectedSolution.variant.candidate_id || selectedSolution.variant.id}`}
        boundReasons={actionKeysRef.current.get(JSON.stringify(['reject', selectedSolution.variant.candidate_id ||
          selectedSolution.variant.id || selectedSolution.variant.question_id]))?.reasons}
        selection={selectedSolution} questionName={questionName(selectedSolution.qNo)} initialConfirmation={selectedSolution.initialConfirmation} versionLabel={versionLabel(session, selectedSolution.versionIndex)}
        message={actionMessage} readOnly={isReviewReadOnly || Boolean(persistenceError) || reviewSyncRequired || selectedSolution.variant.status === 'regenerating'} approved={isSelectedVariantApproved}
        busy={pendingActions.has(selectedSolution.variant.candidate_id || selectedSolution.variant.id || selectedSolution.variant.question_id)}
        canRegenerate={selectedSolution.variant.result_kind !== 'ORIGINAL_CLONE'}
        rejectBusy={activeRecovery || [...pendingActions.values()].includes('reject')}
        canRevert={Boolean(session?.confirmation_id && session?.job_snapshot_id && (selectedSolution.variant.candidate_id || selectedSolution.variant.id || selectedSolution.variant.question_id))}
        onClose={() => setInspection(null)} onApprove={() => mutate('accept', selectedSolution)}
        onUnapprove={() => mutate('unapprove', selectedSolution)}
        onRegenerate={reasons => mutate('reject', selectedSolution, reasons)} onRevert={() => mutate('revert', selectedSolution)} onNext={goToNextUnreviewed}
      />}

      {/* Thanh trạng thái dưới cùng: Tiến độ duyệt & Nút Xem trước bộ đề (PREVIEW.html layout) */}
      <footer className="stage3-footer" data-review-chrome="bottom">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="stage3-review-progress">
              <span aria-hidden="true"
                className={`flex h-2.5 w-2.5 rounded-full ${
                  approvedCount === totalExpectedSlots && totalExpectedSlots > 0 && pendingActions.size === 0 && !reviewSyncRequired && !persistenceError
                    ? 'bg-[var(--atelier-success)]'
                    : 'bg-[var(--atelier-selection-accent)]'
                }`}
              />
              <span className="text-sm font-medium text-[var(--atelier-ink)]">
                Đã duyệt{' '}
                <strong className="font-bold text-[var(--atelier-ink-strong)]">
                  {approvedCount}/{totalExpectedSlots}
                </strong>{' '}
                câu
              </span>
            </span>
            {generationFocus && (
              <span className="text-sm font-medium text-[var(--atelier-ink)]">
                Đã sinh <strong>{session.progress?.current_slots ?? totalLoadedVariants}/{totalExpectedSlots}</strong> biến thể
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {canRetryPartial && (
              <button
                type="button"
                disabled={isRetryingAll}
                onClick={handleRetryAllMissing}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--atelier-ochre)] transition-all hover:bg-[var(--atelier-selection-soft)] disabled:opacity-50"
              >
                {isRetryingAll ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang gửi yêu cầu sinh bổ sung…
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Sinh bổ sung các câu còn thiếu</span>
                    <span className="sr-only"> (Sinh bù tất cả câu thiếu)</span>
                  </>
                )}
              </button>
            )}
            {isFinalizeDisabled && (
              <p className="text-xs text-[var(--atelier-ink-secondary)] sm:text-sm" role="status">
                {reviewSyncRequired ? 'Cần đọc lại trạng thái review.' : pendingActions.size > 0 ? `Đang lưu ${pendingActions.size} thao tác kiểm duyệt.` : isReviewReadOnly ? 'Phiên đang chỉ xem hoặc đã khóa.' : totalExpectedSlots === 0 ? 'Chưa có đủ dữ liệu câu hỏi.' : isPartial ? 'Cần sinh đủ câu và duyệt tất cả câu hỏi.' : approvedCount === totalExpectedSlots ? 'Đang chờ phiên sẵn sàng xem trước.' : `Còn ${Math.max(0, totalExpectedSlots - approvedCount)} câu chưa duyệt.`}
              </p>
            )}
            <button
              type="button"
              data-review-finalize={true}
              disabled={isFinalizeDisabled}
              onClick={() => navigate(stage3PreviewPath(sessionId))}
              className="atelier-btn atelier-btn--primary"
            >
              Rà bộ đề
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </footer>

    </main>
  </div>
);
}
