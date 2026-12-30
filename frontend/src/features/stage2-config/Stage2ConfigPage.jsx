import { blueprintReady, matchesSession, usePreparation } from './usePreparation.js';
import { takeSessionHandoff } from '../../services/sessionHandoff.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { exportPath, stage1Path, stage3Path, stage3PreviewPath } from '../../sessionPaths.js';
import { useAuthStore } from '../auth/authStore.js';
import { readDefaultNumVersions, SYSTEM_DEFAULT_NUM_VERSIONS } from '../settings/defaultVersionsPreference.js';
import { clearPreliminaryVersions, readConfigDraft, writeConfigDraft } from '../stage1-ingestion/preliminaryConfigStore.js';
import { reuseModeIntent } from '../bank/reuseModeIntent.js';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  FileQuestion,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { SkeletonBlock, SkeletonRegion, SkeletonText } from '../../components/AtelierSkeleton.jsx';
import Stage2ConfigCard from './Stage2ConfigCard.jsx';
import GenerationProgressView from './GenerationProgressView.jsx';
import { prepareS05ReviewArrival } from './s05ReviewArrival.js';
import { useSSE } from '../../hooks/useSSE.js';
import {
  fetchGenerationSnapshot,
  fetchSessionDetail,
  normalizeSessionDetail,
  retryGeneration,
  saveSessionConfig,
  startGeneration,
  updateGenerationFocus,
} from '../../services/stage2Service.js';

/**
 * Stage2ConfigPage: Trang container chính cho Giai đoạn 2 (/session/:id/stage2)
 *
 * Điều phối:
 * 1. Tải thông tin phiên và trạng thái Blueprint từ API
 * 2. Hiển thị form cấu hình (Stage2ConfigCard)
 * 3. Kích hoạt sinh đề và hiển thị tiến trình SSE thời gian thực (GenerationProgressView)
 * 4. Người dùng chủ động chuyển sang Stage 3 khi hoàn tất
 */
/**
 * Trích xuất chuỗi thông báo lỗi an toàn từ response HTTP (tránh lỗi React child khi response trả về object)
 */
function extractErrorString(err, fallback = 'Không thể thực hiện thao tác.') {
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

function canAnimateS04Handoff() {
  return Boolean(
    typeof window !== 'undefined'
      && typeof window.HTMLElement === 'function'
      && typeof window.getComputedStyle === 'function'
      && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
  );
}

export default function Stage2ConfigPage({
  loadSession = fetchSessionDetail,
  fetchGenSnapshot = fetchGenerationSnapshot,
  saveConfig = saveSessionConfig,
  startGen = startGeneration,
  retryGen = retryGeneration,
  useSSEHook = useSSE,
  intentStorage,
  bankEnabled = import.meta.env?.VITE_EXT04_BANK_ENABLED === 'true',
}) {
  const params = useParams();
  const sessionId = params.sessionId || params.id;
  const navigate = useNavigate();
  const location = useLocation();
  const accountKey = useAuthStore(state => `${state.user?.id ?? ''}:${state.sessionVersion}`);
  const currentAccountRef = useRef(accountKey);
  currentAccountRef.current = accountKey;
  const [automaticReview, setAutomaticReview] = useState(false);
  const [runNonce, setRunNonce] = useState(0);
  const reviewNavigationRef = useRef(null);
  const [completionError, setCompletionError] = useState(null);
  const doneChecked = useRef(false);
  const {
    configArrival = false,
    settleConfigMotion = null,
    setConfigSurfaceActive = null,
  } = useOutletContext() || {};
  const userId = useAuthStore((state) => state.user?.id);

  const [session, setSession] = useState(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [sessionError, setSessionError] = useState(null);

  const [isSubmittingConfig, setIsSubmittingConfig] = useState(false);
  const [configError, setConfigError] = useState(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const preparation = usePreparation(session, sessionId, accountKey, setSession, !isLoadingSession && !isGenerating);
  const [handoffPhase, setHandoffPhase] = useState('idle');
  const [activeConfig, setActiveConfig] = useState(null);
  const [reuseMode, setReuseMode] = useState(null);
  const [reuseModeError, setReuseModeError] = useState(false);
  const [isRetryingGeneration, setIsRetryingGeneration] = useState(false);
  const [retryError, setRetryError] = useState(null);
  const [isNewRunActive, setIsNewRunActive] = useState(false);
  const [isReadingStatus, setIsReadingStatus] = useState(false);
  const readStatusOperationRef = useRef(null);
  const pendingStartRef = useRef(null);
  const handoffTimerRef = useRef(0);

  const submitOperationRef = useRef(0);
  const retryOperationRef = useRef(0);
  const sessionOpRef = useRef(0);
  const resyncOpRef = useRef(0);
  const sseErrorOpRef = useRef(0);
  const isMountedRef = useRef(true);
  const activeSessionIdRef = useRef(sessionId);

  // Tải dữ liệu phiên làm việc với khả năng cô lập tuyệt đối theo sessionId và số lượt tải (sessionOpRef)
  useEffect(() => {
    isMountedRef.current = true;
    activeSessionIdRef.current = sessionId;
    const thisOp = ++sessionOpRef.current;
    resyncOpRef.current += 1;
    sseErrorOpRef.current += 1;
    let active = true;
    const sameAccount = () => {
      const auth = useAuthStore.getState();
      return `${auth.user?.id ?? ''}:${auth.sessionVersion}` === accountKey;
    };

    // Vô hiệu hóa mọi lượt submit và retry đang chờ của phiên trước
    submitOperationRef.current += 1;
    retryOperationRef.current += 1;
    setIsSubmittingConfig(false);
    setIsRetryingGeneration(false);
    setRetryError(null);
    readStatusOperationRef.current = null;
    setIsReadingStatus(false);

    // Reset sạch sẽ trạng thái của container theo sessionId hiện tại
    if (handoffTimerRef.current) {
      window.clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = 0;
    }
    pendingStartRef.current = null;
    setHandoffPhase('idle');
    setSession(null);
    setAutomaticReview(false);
    setCompletionError(null);
    doneChecked.current = false;
    setIsGenerating(false);
    setIsNewRunActive(false);
    setActiveConfig(null);
    setReuseMode(null);
    setReuseModeError(false);
    setConfigError(null);
    setSessionError(null);

    async function load() {
      if (!sessionId) {
        setIsLoadingSession(false);
        setSessionError('Không có mã lượt tạo đề hợp lệ.');
        return;
      }

      setIsLoadingSession(true);
      setSessionError(null);

      try {
        const handed = takeSessionHandoff(location, sessionId);
        const data = handed ? await normalizeSessionDetail(handed, sessionId) : await loadSession(sessionId);
        if (!sameAccount() || !active || !isMountedRef.current || sessionOpRef.current !== thisOp || activeSessionIdRef.current !== sessionId) {
          return;
        }

        // F02 / F08 / C8: Khi mở lại phiên partial_generated, generating hoặc generated mà chưa có snapshot progress, nạp snapshot
        if (
          data &&
          (data.status === 'generating' || data.status === 'partial_generated' || data.status === 'generated') &&
          !data.progress
        ) {
          try {
            const snap = await fetchGenSnapshot(sessionId);
            if (
              sameAccount() && active &&
              isMountedRef.current &&
              sessionOpRef.current === thisOp &&
              activeSessionIdRef.current === sessionId &&
              snap
            ) {
              if (snap.progress) {
                data.progress = snap.progress;
              }
              if (snap.generation_focus) {
                data.generation_focus = snap.generation_focus;
                data.source_question_numbers = snap.source_question_numbers;
              }
              if (snap.question_statuses && Object.keys(snap.question_statuses).length > 0) {
                data.question_statuses = {
                  ...(data.question_statuses || {}),
                  ...snap.question_statuses,
                };
              }
              const snapStatus =
                snap.status ||
                snap.session_status ||
                snap.progress?.session_status ||
                snap.progress?.status;
              if (snapStatus) {
                data.status = snapStatus;
              }
              if (snap.generation_error_code) {
                data.generation_error_code = snap.generation_error_code;
              }
              if (snap.stream_epoch) {
                data.stream_epoch = snap.stream_epoch;
              }
              if (snap.resume_after_event_id !== undefined && snap.resume_after_event_id !== null) {
                data.resume_after_event_id = snap.resume_after_event_id;
              }
            }
          } catch {
            // Không có generation-snapshot hoặc chưa triển khai -> giữ nguyên data
          }
        }

        if (!sameAccount() || !active || !isMountedRef.current || sessionOpRef.current !== thisOp || activeSessionIdRef.current !== sessionId) {
          return;
        }

        // Read only after session readiness/config comes from the server. Never
        // auto-save a mode or replace a saved config with this local default.
        if (bankEnabled && !data.config) {
          try { setReuseMode(reuseModeIntent(userId, sessionId, intentStorage).read()); }
          catch { setReuseModeError(true); }
        }
        setSession(data);
        setAutomaticReview(data.status === 'generating');

        // F07: Nếu session đã ở trạng thái generating, generated hoặc hoàn thành một phần (partial_generated)
        if (
          data.status === 'generating' ||
          data.status === 'partial_generated' ||
          data.status === 'generated'
        ) {
          setIsGenerating(true);
        }
        if (data.config) {
          setActiveConfig(data.config);
        }
      } catch (err) {
        if (!sameAccount() || !active || !isMountedRef.current || sessionOpRef.current !== thisOp || activeSessionIdRef.current !== sessionId) {
          return;
        }
        setSessionError(err?.message || 'Không thể tải thông tin lượt tạo đề.');
      } finally {
        if (sameAccount() && active && isMountedRef.current && sessionOpRef.current === thisOp && activeSessionIdRef.current === sessionId) {
          setIsLoadingSession(false);
        }
      }
    }

    load();

    return () => {
      active = false;
      isMountedRef.current = false;
      submitOperationRef.current += 1;
      retryOperationRef.current += 1;
      sseErrorOpRef.current += 1;
      readStatusOperationRef.current = null;
      if (handoffTimerRef.current) {
        window.clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = 0;
      }
      pendingStartRef.current = null;
      setHandoffPhase('idle');
      setIsSubmittingConfig(false);
      setIsRetryingGeneration(false);
    };
  }, [sessionId, accountKey, userId, intentStorage, bankEnabled, loadSession, fetchGenSnapshot, location]);

  // F04 / F06 / P2: Callback tải lại snapshot phiên khi mất lịch sử SSE / nhận tín hiệu resync
  const handleResyncSnapshot = useCallback(
    async (sid) => {
      const thisSessionOp = sessionOpRef.current;
      const thisResyncOp = ++resyncOpRef.current;
      let data;
      try {
        data = await fetchGenSnapshot(sid);
      } catch {
        data = await loadSession(sid);
      }

      // F06: Kiểm tra lượt nạp phiên (sessionOpRef) và lượt resync (resyncOpRef) cùng sessionId
      if (
        isMountedRef.current &&
        sessionOpRef.current === thisSessionOp &&
        resyncOpRef.current === thisResyncOp &&
        activeSessionIdRef.current === sid
      ) {
        const snapStatus =
          data?.status ||
          data?.session_status ||
          data?.progress?.session_status ||
          data?.progress?.status;

        const errCode =
          data?.generation_error_code ||
          data?.error_code ||
          data?.progress?.generation_error_code ||
          data?.progress?.error_code ||
          null;

        const isFailed = String(snapStatus || '').trim().toLowerCase() === 'failed';
        const isGenerated = String(snapStatus || '').trim().toLowerCase() === 'generated';
        const isPartial = String(snapStatus || '').trim().toLowerCase() === 'partial_generated';
        const isPostReview = ['reviewed', 'approved', 'exported'].includes(String(snapStatus || '').trim().toLowerCase());

        if (data?.progress) {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: snapStatus || prev.status,
                  generation_error_code: (isGenerated || isPostReview) ? null : (errCode ?? prev.generation_error_code ?? null),
                  progress: data.progress,
                  generation_focus: data.generation_focus ?? prev.generation_focus,
                  source_question_numbers: data.source_question_numbers ?? prev.source_question_numbers,
                  question_statuses: data.generation_focus ? data.question_statuses : {
                    ...(prev.question_statuses || {}),
                    ...(data.question_statuses || {}),
                  },
                  stream_epoch: data.stream_epoch ?? prev.stream_epoch,
                  resume_after_event_id:
                    data.resume_after_event_id !== undefined
                      ? data.resume_after_event_id
                      : prev.resume_after_event_id,
                }
              : prev,
          );
        } else if (data) {
          setSession((prev) => ({
            ...(prev || {}),
            ...data,
            status: snapStatus || data.status || prev?.status,
            generation_error_code: (isGenerated || isPostReview)
              ? null
              : (errCode ?? data.generation_error_code ?? prev?.generation_error_code ?? null),
          }));
        }

        // P2 & C7: Giải phóng các cờ đang chạy khi snapshot xác nhận trạng thái terminal
        if (isFailed || isPostReview) {
          setIsGenerating(false);
          setIsNewRunActive(false);
        } else if (isGenerated || isPartial) {
          setIsNewRunActive(false);
          setIsGenerating(true);
        }

        return data;
      }
      return null;
    },
    [fetchGenSnapshot, loadSession],
  );

  const isLazyGeneration = Boolean(session?.lazy || session?.generation_focus);
  useEffect(() => {
    if (!isLazyGeneration || session?.status !== 'generating') return;
    let active = true;
    let timer;
    let wakeAfter = 0;
    async function refresh() {
      try {
        const data = await handleResyncSnapshot(sessionId);
        const focus = data?.generation_focus;
        if (active && data?.session_status === 'generating' && focus && !focus.lease_active) {
          const inWindow = data.source_question_numbers?.slice(focus.source_position - 1, focus.window_end) ?? [];
          const versions = data.progress?.totalCount / data.source_question_numbers?.length;
          const hasWaiting = inWindow.some(number => Array.from({ length: versions }, (_, i) => i + 1)
            .some(version => !data.question_statuses?.[`${version}-${number}`]));
          const needsFinish = data.progress?.totalCount > 0 &&
            data.progress.completedCount === data.progress.totalCount;
          if ((hasWaiting || needsFinish) && Date.now() >= wakeAfter) {
            wakeAfter = Date.now() + 6000;
            await updateGenerationFocus(sessionId, focus, focus.source_position);
          }
        }
      } catch {
        // The next read reconciles lease expiry and a lost wake response.
      }
      if (active) timer = setTimeout(refresh, 2000);
    }
    timer = setTimeout(refresh, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [handleResyncSnapshot, isLazyGeneration, session?.status, sessionId]);

  // P1 & P2 (Duy): Đối soát trạng thái chính thống khi kết nối SSE nhận lỗi
  const handleSSEError = useCallback(
    async (err) => {
      const targetSessionId = sessionId;
      const thisSessionOp = sessionOpRef.current;
      const thisErrorOp = ++sseErrorOpRef.current;

      const isCurrent = () =>
        Boolean(
          isMountedRef.current &&
          activeSessionIdRef.current === targetSessionId &&
          sessionOpRef.current === thisSessionOp &&
          sseErrorOpRef.current === thisErrorOp,
        );

      if (!isCurrent()) return;

      const errCode =
        err?.generation_error_code ||
        err?.error_code ||
        err?.code ||
        null;

      // 1. Thử đối soát với snapshot chính thống từ backend
      let authoritativeFailed = false;
      let confirmedErrorCode = errCode;
      let confirmedProgress = null;

      try {
        const snap = await fetchGenSnapshot(targetSessionId);
        if (!isCurrent()) return;

        const snapStatus = String(
          snap?.status ||
          snap?.session_status ||
          snap?.progress?.session_status ||
          snap?.progress?.status ||
          '',
        ).trim().toLowerCase();

        if (snapStatus === 'failed') {
          authoritativeFailed = true;
          confirmedErrorCode = snap?.generation_error_code || errCode;
          confirmedProgress = snap?.progress;
        } else if (['generated', 'reviewed', 'approved', 'exported'].includes(snapStatus)) {
          // Backend có thể đã tự duyệt clone shuffle-only hoặc tiến xa hơn ở tab khác.
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: snapStatus,
                  generation_error_code: null,
                  ...(snap?.progress ? { progress: snap.progress } : {}),
                  question_statuses: {
                    ...(prev.question_statuses || {}),
                    ...(snap?.question_statuses || {}),
                  },
                  stream_epoch: snap?.stream_epoch ?? prev.stream_epoch,
                  resume_after_event_id:
                    snap?.resume_after_event_id !== undefined
                      ? snap.resume_after_event_id
                      : prev.resume_after_event_id,
                }
              : prev,
          );
          setIsNewRunActive(false);
          setIsGenerating(snapStatus === 'generated');
          return;
        } else if (snapStatus === 'partial_generated') {
          // C1: Backend đã hoàn thành một phần (partial_generated) -> Áp dụng terminal snapshot, giữ câu thiếu và khả năng retry
          const errCodeFromSnap =
            snap?.generation_error_code ||
            snap?.error_code ||
            snap?.progress?.generation_error_code ||
            snap?.progress?.error_code ||
            errCode ||
            null;
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'partial_generated',
                  generation_error_code: errCodeFromSnap ?? prev.generation_error_code ?? null,
                  ...(snap?.progress ? { progress: snap.progress } : {}),
                  question_statuses: {
                    ...(prev.question_statuses || {}),
                    ...(snap?.question_statuses || {}),
                  },
                  stream_epoch: snap?.stream_epoch ?? prev.stream_epoch,
                  resume_after_event_id:
                    snap?.resume_after_event_id !== undefined
                      ? snap.resume_after_event_id
                      : prev.resume_after_event_id,
                }
              : prev,
          );
          setIsNewRunActive(false);
          setIsGenerating(true);
          return;
        } else if (snapStatus === 'generating') {
          // Backend vẫn đang chạy -> lỗi SSE chỉ là transport mạng tạm thời.
          // Giữ nguyên giao diện để người dùng tiếp tục theo dõi và có thể kết nối lại; KHÔNG ép sang failed!
          return;
        }
      } catch {
        if (!isCurrent()) return;

        // Fallback kiểm tra qua loadSession nếu fetchGenSnapshot không khả dụng
        try {
          const latest = await loadSession(targetSessionId);
          if (!isCurrent()) return;

          const latestStatus = String(latest?.status || '').trim().toLowerCase();
          if (latestStatus === 'failed') {
            authoritativeFailed = true;
            confirmedErrorCode = latest?.generation_error_code || errCode;
          } else if (['generated', 'reviewed', 'approved', 'exported'].includes(latestStatus)) {
            setSession((prev) =>
              prev
                ? {
                    ...prev,
                    status: latestStatus,
                    generation_error_code: null,
                    ...(latest?.progress ? { progress: latest.progress } : {}),
                    question_statuses: {
                      ...(prev.question_statuses || {}),
                      ...(latest?.question_statuses || {}),
                    },
                    stream_epoch: latest?.stream_epoch ?? prev.stream_epoch,
                    resume_after_event_id:
                      latest?.resume_after_event_id !== undefined
                        ? latest.resume_after_event_id
                        : prev.resume_after_event_id,
                  }
                : prev,
            );
            setIsNewRunActive(false);
            setIsGenerating(latestStatus === 'generated');
            return;
          } else if (latestStatus === 'partial_generated') {
            const errCodeFromLatest =
              latest?.generation_error_code || latest?.error_code || errCode || null;
            setSession((prev) =>
              prev
                ? {
                    ...prev,
                    status: 'partial_generated',
                    generation_error_code: errCodeFromLatest ?? prev.generation_error_code ?? null,
                    ...(latest?.progress ? { progress: latest.progress } : {}),
                    question_statuses: {
                      ...(prev.question_statuses || {}),
                      ...(latest?.question_statuses || {}),
                    },
                    stream_epoch: latest?.stream_epoch ?? prev.stream_epoch,
                    resume_after_event_id:
                      latest?.resume_after_event_id !== undefined
                        ? latest.resume_after_event_id
                        : prev.resume_after_event_id,
                  }
                : prev,
            );
            setIsNewRunActive(false);
            setIsGenerating(true);
            return;
          } else if (latestStatus === 'generating') {
            return;
          }
        } catch {
          // Bỏ qua lỗi mạng trong fallback
        }
      }

      // Kiểm tra lại trước nhánh cập nhật cuối
      if (!isCurrent()) return;

      // 2. Chỉ chuyển session sang failed khi backend xác nhận authoritative failed,
      // HOẶC khi payload từ server là explicit terminal job error (không phải network/transport error)
      const isExplicitJobError = Boolean(
        err?.is_job_error === true ||
        err?.event === 'job_error' ||
        err?.event === 'failed' ||
        (errCode && [
          'ERR_MODEL_TIMEOUT',
          'ERR_GENERATION_FAILED',
          'ERR_GENERATION_INTERRUPTED',
          'ERR_WORKER_CRASHED',
          'ERR_CONFIG_INVALID',
        ].includes(errCode)),
      );

      if (authoritativeFailed || isExplicitJobError) {
        setSession((prev) =>
          prev
            ? {
                ...prev,
                status: 'failed',
                generation_error_code: confirmedErrorCode || prev.generation_error_code || null,
                ...(confirmedProgress ? { progress: confirmedProgress } : {}),
              }
            : prev,
        );
        setIsGenerating(false);
        setIsNewRunActive(false);
      }
    },
    [fetchGenSnapshot, loadSession, sessionId],
  );

  // P2: Đồng bộ dọn dẹp cờ tiến trình sinh khi session chuyển sang failed từ bất kỳ nguồn dữ liệu nào
  useEffect(() => {
    if (session?.status === 'failed' && (isGenerating || isNewRunActive)) {
      setIsGenerating(false);
      setIsNewRunActive(false);
    }
  }, [session?.status, isGenerating, isNewRunActive]);

  const isTerminalSession = Boolean(
    session?.status &&
      ['generated', 'partial_generated', 'failed', 'reviewed', 'approved', 'exported'].includes(
        session.status,
      ),
  );
  const shouldConnectSSE = Boolean(
    isGenerating && (isNewRunActive || !isTerminalSession),
  );

  // Hook SSE kết nối khi cần theo dõi tiến trình thực tế (C4)
  const sseState = useSSEHook(sessionId, {
    enabled: shouldConnectSSE,
    initialProgress: session?.progress,
    initialQuestionStatuses: session?.question_statuses,
    initialResumeAfterEventId:
      session?.resume_after_event_id ?? session?.progress?.resume_after_event_id ?? null,
    initialStreamEpoch:
      session?.stream_epoch ?? session?.progress?.stream_epoch ?? null,
    onResync: handleResyncSnapshot,
    onError: handleSSEError,
  });

  // F108-08: "Đọc lại trạng thái" tải snapshot có thẩm quyền từ backend và kết nối lại SSE
  const handleReadStatus = useCallback(async () => {
    if (readStatusOperationRef.current || !isMountedRef.current ||
      activeSessionIdRef.current !== sessionId || currentAccountRef.current !== accountKey) return;
    const operation = { visit: sessionOpRef.current };
    readStatusOperationRef.current = operation;
    const isCurrent = () => isMountedRef.current && sessionOpRef.current === operation.visit &&
      activeSessionIdRef.current === sessionId && currentAccountRef.current === accountKey &&
      readStatusOperationRef.current === operation;
    setIsReadingStatus(true);
    try {
      await handleResyncSnapshot(sessionId);
      if (!isCurrent()) return;
      setCompletionError(null);
      if (sseState.reconnect) {
        sseState.reconnect();
      }
    } catch {
      if (isCurrent()) setCompletionError('Chưa đọc được trạng thái hoàn tất. Vui lòng đọc lại trạng thái.');
    } finally {
      if (isCurrent()) {
        readStatusOperationRef.current = null;
        setIsReadingStatus(false);
      }
    }
  }, [handleResyncSnapshot, sessionId, sseState, accountKey]);

  useEffect(() => {
    if (!sseState.isDone) { doneChecked.current = false; return; }
    if (session?.status !== 'generating' || doneChecked.current) return;
    doneChecked.current = true;
    let active = true;
    void handleResyncSnapshot(sessionId).then(() => {
      if (active) setCompletionError(null);
    }).catch(() => {
      if (active) setCompletionError('Chưa xác nhận được bộ đề đã hoàn tất. Vui lòng đọc lại trạng thái.');
    });
    return () => { active = false; };
  }, [sseState.isDone, session?.status, sessionId, handleResyncSnapshot]);

  const isPostStage2Locked = ['reviewed', 'approved', 'exported'].includes(session?.status);
  const isFinalExportLocked = ['approved', 'exported'].includes(session?.status);
  const isShuffleOnlyMode =
    (activeConfig?.generation_mode || session?.config?.generation_mode) === 'shuffle_only';
  const shouldAutoRedirectShuffleOnly = Boolean(
    isShuffleOnlyMode &&
      automaticReview &&
      session?.status === 'reviewed' &&
      !isGenerating &&
      !isNewRunActive,
  );

  useEffect(() => {
    if (!shouldAutoRedirectShuffleOnly) return;
    if (
      !isMountedRef.current ||
      activeSessionIdRef.current !== sessionId ||
      currentAccountRef.current !== accountKey
    ) {
      return;
    }
    navigate(stage3PreviewPath(sessionId), { replace: true });
  }, [shouldAutoRedirectShuffleOnly, navigate, sessionId, accountKey]);

  const isS04Surface = Boolean(
    !isGenerating &&
      !sessionError &&
      session?.status !== 'draft' &&
      !(session?.status === 'failed' && !isGenerating && !isNewRunActive) &&
      !isPostStage2Locked &&
      !(['generated', 'partial_generated'].includes(session?.status) && !isNewRunActive)
  );

  useEffect(() => {
    setConfigSurfaceActive?.(isS04Surface);
    return () => setConfigSurfaceActive?.(true);
  }, [setConfigSurfaceActive, isS04Surface]);

  const commitGenerationTransition = useCallback((accepted) => {
    setSession((prev) => (prev ? {
      ...prev,
      status: 'generating',
      lazy: accepted?.lazy === true,
      ...(accepted?.lazy === true ? { question_statuses: {} } : {}),
    } : prev));
    setIsNewRunActive(true);
    setAutomaticReview(true);
    setRunNonce(value => value + 1);
    setCompletionError(null);
    setIsGenerating(true);
  }, []);

  const handleStampComplete = useCallback(() => {
    const pending = pendingStartRef.current;
    if (
      !pending
      || !isMountedRef.current
      || submitOperationRef.current !== pending.opId
      || activeSessionIdRef.current !== pending.sessionId
    ) {
      pendingStartRef.current = null;
      setHandoffPhase('idle');
      return;
    }

    setHandoffPhase('fadeout');
    if (handoffTimerRef.current) window.clearTimeout(handoffTimerRef.current);
    handoffTimerRef.current = window.setTimeout(() => {
      const latest = pendingStartRef.current;
      pendingStartRef.current = null;
      handoffTimerRef.current = 0;
      if (
        !latest
        || !isMountedRef.current
        || submitOperationRef.current !== latest.opId
        || activeSessionIdRef.current !== latest.sessionId
      ) {
        setHandoffPhase('idle');
        return;
      }

      commitGenerationTransition(latest.accepted);
      setHandoffPhase('fadein');
      handoffTimerRef.current = window.setTimeout(() => {
        handoffTimerRef.current = 0;
        if (isMountedRef.current) setHandoffPhase('idle');
      }, 420);
    }, 500);
  }, [commitGenerationTransition]);

  // Xử lý nộp form cấu hình
  async function handleConfigSubmit(payload) {
    if (isSubmittingConfig || handoffPhase !== 'idle' || isPostStage2Locked) return;

    if (!blueprintReady(session)) {
      setConfigError('Vui lòng đợi phân tích đề hoàn tất trước khi tạo mã đề.');
      return;
    }

    const thisOpId = ++submitOperationRef.current;
    const targetSessionId = sessionId;

    setIsSubmittingConfig(true);
    setConfigError(null);

    let configSaved = false;
    try {
      await saveConfig(targetSessionId, payload);
      configSaved = true;
      if (
        !isMountedRef.current ||
        submitOperationRef.current !== thisOpId ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }
      setActiveConfig(payload);
      try {
        reuseModeIntent(userId, targetSessionId, intentStorage).clear();
        clearPreliminaryVersions(userId, session?.id ?? targetSessionId);
      }
      catch { /* A confirmed server config takes precedence even if local cleanup fails. */ }
      setSession((prev) => prev ? { ...prev, savedNumVersions: payload.n_versions } : prev);

      // Kích hoạt background generation
      const accepted = await startGen(targetSessionId);
      if (
        !isMountedRef.current ||
        submitOperationRef.current !== thisOpId ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }
      if (canAnimateS04Handoff()) {
        pendingStartRef.current = { accepted, opId: thisOpId, sessionId: targetSessionId };
        setHandoffPhase('stamping');
      } else {
        commitGenerationTransition(accepted);
      }
    } catch (err) {
      if (
        !isMountedRef.current ||
        submitOperationRef.current !== thisOpId ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }
      // A lost start response can hide an accepted job. Read before allowing another submit.
      if (configSaved && (!err?.response || err.response.status >= 500)) {
        const latest = await Promise.resolve().then(() => loadSession(targetSessionId)).catch(() => null);
        if (!isMountedRef.current || submitOperationRef.current !== thisOpId
          || activeSessionIdRef.current !== targetSessionId) return;
        if (!matchesSession(latest, targetSessionId)) {
          setSessionError('Đã lưu cấu hình nhưng chưa xác định được trạng thái tạo đề. Hãy tải lại để kiểm tra.');
          return;
        }
        if (latest.status === 'generating') {
          setSession(latest);
          commitGenerationTransition(latest);
          return;
        }
        if (!['blueprinted', 'configured', 'analyzed'].includes(latest.status)) {
          navigate(location.pathname, { replace: true });
          return;
        }
      }
      const resData = err?.response?.data;
      const errorCode = resData?.code || resData?.detail?.code || err?.code;
      const errorDetail =
        resData?.detail?.message ||
        resData?.error_message ||
        resData?.detail ||
        resData?.message ||
        err?.message;

      if (!configSaved && errorCode === 'ERR_CONFIG_CONFLICT') {
        setConfigError(
          `Cấu hình xung đột với ma trận đề bài: ${
            typeof errorDetail === 'string'
              ? errorDetail
              : 'Vui lòng bỏ chọn các chế độ không tương thích.'
          }`,
        );
      } else {
        const message = typeof errorDetail === 'string' ? errorDetail : 'Đã xảy ra lỗi. Vui lòng thử lại.';
        const numbers = resData?.detail?.question_numbers;
        const affected = Array.isArray(numbers) ? ` Câu: ${numbers.join(', ')}.` : '';
        setConfigError(
          `${configSaved ? 'Đã lưu cấu hình. Không thể bắt đầu sinh đề: ' : 'Không thể lưu cấu hình: '}${message}${errorCode ? ` (${errorCode})` : ''}${affected}`,
        );
      }
    } finally {
      if (isMountedRef.current && submitOperationRef.current === thisOpId) {
        setIsSubmittingConfig(false);
      }
    }
  }

  const sessionVisit = sessionOpRef.current;
  const currentRunKey = accountKey + ':' + sessionId + ':' + sessionVisit + ':' + runNonce;
  const restoredStatuses = session?.question_statuses || {};
  // Snapshot rows represent persisted variants. SSE state is also used for display and can outlive a run.
  const firstSourceNumber = session?.source_question_numbers?.[0]
    ?? session?.source_questions?.[0]?.question_no ?? session?.source_questions?.[0]?.number;
  const hasPersistedVariant = firstSourceNumber != null && Object.entries(restoredStatuses).some(
    ([key, value]) => Number(key.split('-')[1]) === firstSourceNumber && value?.status === 'done',
  );
  const earlyReviewReady = Boolean(
    ['generating', 'generated'].includes(session?.status) && isLazyGeneration && hasPersistedVariant,
  );
  reviewNavigationRef.current = { runKey: currentRunKey, status: session?.status, earlyReviewReady };

  const handleCompleteRedirect = useCallback((options) => {
    const { runKey, status, earlyReviewReady } = reviewNavigationRef.current;
    if (!isMountedRef.current || activeSessionIdRef.current !== sessionId
      || currentAccountRef.current !== accountKey || sessionOpRef.current !== sessionVisit
      || runKey !== currentRunKey) return;
    if (options?.automatic) {
      if ((!earlyReviewReady && status !== 'generated') || options.runKey !== runKey) return;
    } else if (!earlyReviewReady && !['generated', 'partial_generated'].includes(status)) return;
    // Reduced motion skips CSS animation but still transfers focus through the intent.
    const state = options?.automatic
      ? prepareS05ReviewArrival(sessionId, accountKey, location.key, { runKey: options.runKey }) : null;
    navigate(stage3Path(sessionId), { replace: Boolean(options?.automatic), state });
  }, [navigate, sessionId, accountKey, location.key, sessionVisit, currentRunKey]);

  const handleRetryGeneration = useCallback(async () => {
    if (isRetryingGeneration || isPostStage2Locked) return;

    const thisRetryOp = ++retryOperationRef.current;
    const targetSessionId = sessionId;

    setIsRetryingGeneration(true);
    setRetryError(null);

    try {
      if (session?.generation_focus) {
        const focus = session.generation_focus;
        await updateGenerationFocus(targetSessionId, focus, focus.source_position, true);
        if (isMountedRef.current && activeSessionIdRef.current === targetSessionId) {
          await handleResyncSnapshot(targetSessionId);
        }
        return;
      }
      await retryGen(targetSessionId);
      if (
        !isMountedRef.current ||
        retryOperationRef.current !== thisRetryOp ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }
      setSession((prev) =>
        prev
          ? {
              ...prev,
              status: 'generating',
              generation_error_code: null,
            }
          : prev,
      );
      setIsNewRunActive(true);
      setAutomaticReview(true);
      setRunNonce(value => value + 1);
      setCompletionError(null);
      setIsGenerating(true);
      sseState.reconnect();
    } catch (err) {
      if (
        !isMountedRef.current ||
        retryOperationRef.current !== thisRetryOp ||
        activeSessionIdRef.current !== targetSessionId
      ) {
        return;
      }
      const msg = extractErrorString(
        err,
        'Không thể kích hoạt tiến trình sinh bù từ máy chủ.',
      );
      setRetryError(msg);
    } finally {
      if (isMountedRef.current && retryOperationRef.current === thisRetryOp) {
        setIsRetryingGeneration(false);
      }
    }
  }, [handleResyncSnapshot, isPostStage2Locked, isRetryingGeneration, retryGen, session?.generation_focus, sessionId, sseState]);


  // Trích xuất số lượng mã đề thật, không võ đoán mặc định 2 khi F5/reload
  const focusedSourceNumber = session?.source_question_numbers?.[session?.generation_focus?.source_position - 1];
  const focusedSourceFailed = Object.entries(restoredStatuses).some(([key, value]) =>
    Number(key.split('-')[1]) === focusedSourceNumber && value.status === 'failed'
  );
  const isConfirmedTerminalRun = Boolean(
    session?.status &&
      ['generated', 'partial_generated', 'reviewed', 'approved', 'exported'].includes(session.status) &&
      !isNewRunActive,
  );

  const mergedStatuses =
    isConfirmedTerminalRun && Object.keys(restoredStatuses).length > 0
      ? {
          ...(sseState.questionStatuses || {}),
          ...restoredStatuses,
        }
      : {
          ...restoredStatuses,
          ...(sseState.questionStatuses || {}),
        };

  const statusVersions = Object.keys(mergedStatuses).map((k) =>
    parseInt(k.split('-')[0], 10),
  );
  const maxVersionFromStatuses =
    statusVersions.length > 0
      ? Math.max(...statusVersions.filter((n) => !isNaN(n) && n > 0))
      : null;

  const derivedNumVersions =
    activeConfig?.n_versions ||
    activeConfig?.num_versions ||
    (session?.exam_versions?.length > 0 ? session.exam_versions.length : null) ||
    sseState.progress?.n_versions ||
    sseState.progress?.num_versions ||
    (session?.progress?.totalCount && session?.source_questions?.length
      ? Math.round(session.progress.totalCount / session.source_questions.length)
      : null) ||
    (maxVersionFromStatuses && maxVersionFromStatuses > 0 ? maxVersionFromStatuses : null);

  const mergedProgress =
    isConfirmedTerminalRun && session?.progress
      ? session.progress
      : (sseState.progress?.percent > 0 || sseState.progress?.completedCount > 0 || sseState.isDone)
        ? sseState.progress
        : session?.progress || (sseState.progress?.hasData ? sseState.progress : null);

  // Giao diện khi đang tải phiên
  if (isLoadingSession) {
    return (
      <div className="s04-screen" data-config-screen="true">
        <div className="s04-content">
          <SkeletonRegion
            label="Đang tải thông tin đề thi và cấu trúc ma trận đề…"
            className="s04-skeleton-shell"
          >
            <div className="s04-skeleton-topbar">
              <SkeletonBlock width={132} height={36} radius={999} />
              <SkeletonBlock width={260} height={28} radius={999} />
            </div>
            <div className="s04-tray">
              <div className="s04-inner">
                <div className="s04-sheet-header">
                  <div className="s04-title-row">
                    <SkeletonBlock width="52%" height={30} radius={8} />
                    <SkeletonBlock width={148} height={30} radius={999} />
                  </div>
                  <SkeletonBlock width="38%" height={18} radius={6} />
                </div>
                <div className="s04-divider" />
                <SkeletonBlock width={170} height={16} radius={6} />
                <div className="s04-skeleton-pills">
                  <SkeletonBlock width="100%" height={56} radius={12} />
                  <SkeletonBlock width="100%" height={56} radius={12} />
                  <SkeletonBlock width="100%" height={56} radius={12} />
                  <SkeletonBlock width="100%" height={56} radius={12} />
                </div>
                <SkeletonText lines={['78%', '56%']} height={14} gap={10} />
                <div className="s04-skeleton-footer">
                  <SkeletonBlock width={210} height={46} radius={999} />
                </div>
              </div>
            </div>
          </SkeletonRegion>
        </div>
      </div>
    );
  }

  // Giao diện khi tải phiên thất bại
  if (sessionError) {
    return (
      <div className="paper-ui atelier-canvas atelier-canvas--sunlit flex min-h-screen items-center justify-center p-6 text-[var(--atelier-ink-strong)]">
        <div className="mx-auto w-full max-w-xl">
          <div
            role="alert"
            className="atelier-sheet border-[var(--atelier-danger-border)] bg-[var(--atelier-danger-bg)] p-7 text-center"
          >
            <AlertCircle className="mx-auto h-10 w-10 text-[var(--atelier-danger)]" />
            <h2 className="mt-3 text-lg font-bold text-[var(--atelier-ink-strong)]">
              Không thể tải lượt tạo đề
            </h2>
            <p className="mt-1 text-sm text-[var(--atelier-danger)]">{sessionError}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 !text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Thử lại
              </button>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 !text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Về Tổng quan
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Kiểm tra trạng thái phiên: nếu chưa xong Stage 1 (draft)
  if (session?.status === 'draft') {
    return (
      <div className="paper-ui atelier-canvas atelier-canvas--sunlit flex min-h-screen items-center justify-center p-6 text-[var(--atelier-ink-strong)]">
        <div className="mx-auto w-full max-w-2xl">
          <div className="atelier-sheet border-[var(--atelier-warning-border)] bg-[var(--atelier-warning-bg)] p-8 text-center">
            <FileQuestion className="mx-auto h-12 w-12 text-[var(--atelier-ochre)]" />
            <h2 className="mt-4 text-xl font-bold text-[var(--atelier-ink-strong)]">
              Đề nguồn chưa được xác nhận (Giai đoạn 1)
            </h2>
            <p className="mt-2 text-sm text-[var(--atelier-ink-muted)]">
              Xác nhận nội dung đề nguồn và chờ phân tích cấu trúc đề trước khi tạo mã đề.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate(stage1Path(sessionId))}
                className="atelier-btn atelier-btn--primary !min-h-[38px] !px-4 !text-xs"
              >
                Đến Giai đoạn 1 (Xác nhận đề gốc)
              </button>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 !text-xs"
              >
                Về Tổng quan
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Chuyển thẳng sang Rà soát và phê duyệt khi luồng Chỉ xáo trộn vừa hoàn tất
  if (shouldAutoRedirectShuffleOnly) {
    return (
      <div className="paper-ui atelier-canvas atelier-canvas--sunlit flex min-h-screen items-center justify-center p-6">
        <div className="mx-auto w-full max-w-2xl">
          <div
            role="status"
            className="atelier-sheet p-8 text-center text-sm font-medium text-[var(--atelier-ink-muted)]"
          >
            Đang chuyển sang Rà soát và phê duyệt...
          </div>
        </div>
      </div>
    );
  }

  // Khóa deep-link Stage 2 khi phiên đã sang Rà soát cuối hoặc đã phê duyệt/xuất bản
  if (isPostStage2Locked && !isGenerating && !isNewRunActive) {
    return (
      <div className="paper-ui atelier-canvas atelier-canvas--sunlit flex min-h-screen items-center justify-center p-6">
        <div className="mx-auto w-full max-w-2xl">
          <div
            role="status"
            className="atelier-sheet border-[var(--atelier-success-border)] bg-[var(--atelier-success-bg)] p-8 text-center"
          >
            <Lock className="mx-auto h-12 w-12 text-[var(--atelier-success)]" />
            <h2 className="mt-4 text-xl font-bold text-[var(--atelier-ink-strong)]">
              {isFinalExportLocked
                ? 'Đề thi đã được phê duyệt và khóa cấu hình'
                : 'Phiên đã hoàn tất duyệt từng câu'}
            </h2>
            <p className="mt-2 text-sm text-[var(--atelier-ink-muted)]">
              {isFinalExportLocked
                ? 'Lượt tạo đề đã chốt ở bước phê duyệt cuối cùng. Không thể thay đổi cấu hình hay khởi chạy lại quá trình sinh đề.'
                : 'Toàn bộ biến thể của lượt tạo đề này đã được duyệt. Hãy chuyển sang màn hình Rà soát cuối để xáo trộn và phê duyệt đề.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                data-testid="stage2-btn-goto-locked-target"
                onClick={() => navigate(isFinalExportLocked ? exportPath(sessionId) : stage3PreviewPath(sessionId))}
                className="atelier-btn atelier-btn--primary !min-h-[40px] !px-5 !text-xs"
              >
                <span>{isFinalExportLocked ? 'Tới màn hình Xuất bản' : 'Tới màn hình Rà soát cuối'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="atelier-btn atelier-btn--secondary !min-h-[40px] !px-4 !text-xs"
              >
                Về Tổng quan
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (reuseModeError && !activeConfig && !session?.config && !isGenerating) {
    return (
      <main className="paper-ui atelier-canvas atelier-canvas--sunlit flex min-h-screen items-center justify-center p-8 text-[var(--atelier-ink-strong)]">
        <div className="atelier-sheet mx-auto max-w-xl space-y-4 p-6">
          <div role="alert" className="atelier-inset atelier-inset--warning rounded-[12px] p-4 text-sm">
            Đã tải được lượt tạo đề nhưng không đọc được chế độ tái sử dụng đề lưu trong tab này. Chọn lại chế độ để tiếp tục; chưa lưu cấu hình hoặc gọi AI.
          </div>
          <div className="flex flex-wrap gap-3">
            {[
              ['shuffle_only', 'Chỉ xáo trộn, không dùng AI'],
              ['ai_generation', 'Sinh đề tương tự bằng AI'],
            ].map(([mode, label]) => (
              <button key={mode} type="button" className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 !text-xs"
                onClick={() => { setReuseMode(mode); setReuseModeError(false); }}>{label}</button>
            ))}
          </div>
        </div>
      </main>
    );
  }
  const isCurrentSessionLoaded = matchesSession(session, sessionId);
  const savedConfig = activeConfig || session?.config;
  const draftSessionId = session?.id ?? sessionId;
  const draft = isCurrentSessionLoaded && !savedConfig
    ? readConfigDraft(userId, draftSessionId, session.source_revision)
    : null;
  const initialConfig = savedConfig || (draft?.generation_mode ? draft : null)
    || (reuseMode ? { generation_mode: reuseMode } : null);
  const savedNumVersions = session?.savedNumVersions === undefined
    ? initialConfig?.n_versions ?? initialConfig?.num_versions
    : session.savedNumVersions;
  const handoffVeil = (handoffPhase === 'fadeout' || handoffPhase === 'fadein')
    ? <div className={`s04-handoff-veil is-${handoffPhase}`} aria-hidden="true" />
    : null;

  if (isS04Surface) {
    return (
      <>
        <Stage2ConfigCard
          key={isCurrentSessionLoaded ? JSON.stringify([accountKey, sessionId, session.source_revision]) : `${sessionId}:pending`}
          session={session}
          preparation={preparation}
          initialConfig={initialConfig}
          initialNumVersions={
            savedNumVersions ?? draft?.n_versions ?? readDefaultNumVersions(userId) ?? SYSTEM_DEFAULT_NUM_VERSIONS
          }
          onDraftChange={isCurrentSessionLoaded && !savedConfig
            ? (next) => writeConfigDraft(userId, draftSessionId, next, session.source_revision)
            : undefined}
          onSubmit={handleConfigSubmit}
          isSubmitting={isSubmittingConfig}
          handoffStamping={handoffPhase !== 'idle'}
          onStampComplete={handleStampComplete}
          error={configError}
          onBack={() => navigate('/dashboard')}
          onReturnToStage1={() => navigate(stage1Path(sessionId), { state: { viewSourceOnly: true } })}
          configArrival={Boolean(configArrival)}
          onOpenConfirmModal={settleConfigMotion}
        />
        {handoffVeil}
      </>
    );
  }

  return (
    <>
      <GenerationProgressView
        key={sessionId + ':' + accountKey}
        sessionId={sessionId} sessionTitle={session?.title} numVersions={derivedNumVersions}
        totalSourceQuestions={session?.source_question_numbers?.length || session?.source_questions?.length || session?.blueprint_summary?.total_questions || null}
        progress={mergedProgress}
        questionStatuses={isLazyGeneration ? restoredStatuses : mergedStatuses}
        earlyReviewReady={isLazyGeneration ? earlyReviewReady : null}
        serverStatus={session?.status}
        generationMode={initialConfig?.generation_mode} config={initialConfig}
        automatic={automaticReview || (isLazyGeneration && session?.status === 'generated')}
        runKey={currentRunKey}
        connectionState={isConfirmedTerminalRun && session?.status === 'generated' ? 'completed' : sseState.connectionState}
        error={session?.status === 'generated' ? null : completionError || retryError || sseState.error || session?.generation_error_code || null}
        reconnectCount={sseState.reconnectCount} onReconnect={handleReadStatus} isReadingStatus={isReadingStatus}
        onRetryGeneration={!isLazyGeneration || focusedSourceFailed ? handleRetryGeneration : undefined}
        isRetrying={isRetryingGeneration}
        onComplete={handleCompleteRedirect} onBackToDashboard={() => navigate('/dashboard')}
      />
      {handoffVeil}
    </>
  );
}
