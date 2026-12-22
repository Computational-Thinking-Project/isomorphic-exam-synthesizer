import { sessionDataRevision } from '../../services/sessionHandoff.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import ExamFlowStepper from '../../components/ExamFlowStepper.jsx';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Shuffle,
  X,
} from 'lucide-react';
import { SkeletonBlock, SkeletonRegion, SkeletonText } from '../../components/AtelierSkeleton.jsx';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import './stage3Preview.css';
import {
  fetchFinalizePreview,
  fetchOrderingPreferences,
  extractReliableOrderingPreferences,
  hasReliableOrderingPreferences,
  triggerFinalizeShuffle,
  triggerFinalizeApprove,
  reopenReview,
} from '../../services/stage3PreviewService.js';
import { exportPath, stage3Path } from '../../sessionPaths.js';
import { questionNames } from '../../services/questionTypes.js';
import { patchSessionMetadata } from '../../services/sessions.js';
import Stage3PreviewMetadataCard from './Stage3PreviewMetadataCard.jsx';
import Stage3PreviewSheet from './Stage3PreviewSheet.jsx';
import S07ApprovalSeal from './S07ApprovalSeal.jsx';

export default function Stage3PreviewPage({
  initialSession,
  loadPreview = fetchFinalizePreview,
  loadPreferences = fetchOrderingPreferences,
  finalizeShuffle = triggerFinalizeShuffle,
  approveSession = triggerFinalizeApprove,
  saveMetadata = patchSessionMetadata,
  afterApprove,
  exportEnabled = true,
} = {}) {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const initialSessionRef = useRef(initialSession);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [needsShuffle, setNeedsShuffle] = useState(false);
  const [shuffling, setShuffling] = useState(false);
  const [approving, setApproving] = useState(false);
  const [selectedTab, setSelectedTab] = useState('');
  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [reopenError, setReopenError] = useState(null);
  const [approveError, setApproveError] = useState(null);
  const [toast, setToast] = useState(null);
  const [shuffleRecovery, setShuffleRecovery] = useState(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [sessionStatus, setSessionStatus] = useState('reviewed');
  // The preview always shows the teacher view (answers and answer matrix).
  const isTeacherMode = true;
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [activeQuestionNo, setActiveQuestionNo] = useState(null);
  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const activeSessionIdRef = useRef(sessionId);
  const shellRef = useRef(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // F05, R1 & F02: Reset trạng thái, đóng modal và hủy cờ khi sessionId thay đổi để tránh stale data và approve/shuffle nhầm phiên
  useEffect(() => {
    activeSessionIdRef.current = sessionId;
    requestIdRef.current += 1;
    setPreviewData(null);
    setSelectedTab('');
    setError(null);
    setShuffleRecovery(null);
    setNeedsShuffle(false);
    setIsApproveModalOpen(false);
    setApproveError(null);
    setShuffling(false);
    setApproving(false);
    setShuffleQuestions(false);
    setShuffleOptions(false);
    setSessionStatus('reviewed');
    setSavingMetadata(false);
    setActiveQuestionNo(null);
  }, [sessionId]);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      if (isMountedRef.current) {
        setToast(null);
      }
    }, 4000);
  }, []);

  // requestIdRef loại bỏ phản hồi cũ khi đổi phiên hoặc bắt đầu lượt đọc mới.
  const loadData = useCallback(async (recovery = null) => {
    if (!sessionId) return null;
    const targetSessionId = sessionId;
    const initial = initialSessionRef.current;
    initialSessionRef.current = null;
    const dataRevision = sessionDataRevision();
    const currentRequestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    const isStale = () =>
      !isMountedRef.current ||
      currentRequestId !== requestIdRef.current ||
      activeSessionIdRef.current !== targetSessionId;

    const runAutoFinalizeShuffle = async () => {
      setShuffling(true);
      setNeedsShuffle(false);
      try {
        await finalizeShuffle(targetSessionId);
      } catch (shuffleErr) {
        if (isStale()) return null;
        setShuffling(false);
        setShuffleRecovery('unknown');
        const reconciled = await loadData('unknown');
        if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return null;
        if (reconciled?.is_finalized) {
          showToast('Đã hoàn tất sắp xếp đề thi (đã xác thực trạng thái từ máy chủ).', 'success');
        } else if (reconciled?.is_finalized === false) {
          const msg = shuffleErr.message || 'Không thể thực hiện hoàn tất sắp xếp đề thi.';
          setError(msg);
          showToast(msg, 'error');
        }
        return null;
      }

      if (isStale()) return null;
      setShuffling(false);
      setShuffleRecovery('confirmed');
      setNeedsShuffle(false);
      return await loadData('confirmed');
    };

    try {
      const data = await loadPreview(targetSessionId);
      if (isStale()) return null;
      if (recovery && (
        data?.session_id !== targetSessionId ||
        (data.is_finalized !== true && recovery === 'confirmed')
      )) {
        setError('Chưa thể tải bản xem trước nhất quán với trạng thái chốt thứ tự.');
        return null;
      }

      if (recovery === 'unknown' && data.is_finalized !== true) {
        setShuffleRecovery(null);
        setNeedsShuffle(true);
        setError('Chưa hoàn tất sắp xếp đề thi trên máy chủ.');
        return { is_finalized: false };
      }

      const nextStatus = data.status || 'reviewed';
      const isReviewedSession = nextStatus === 'reviewed';
      if (!recovery && data.is_finalized !== true && isReviewedSession) {
        return await runAutoFinalizeShuffle();
      }

      setShuffleRecovery(null);
      setPreviewData(data);
      setNeedsShuffle(false);
      if (data.status) {
        setSessionStatus(data.status);
      }
      // A complete session response also establishes absence of saved preferences;
      // use the existing false/false fallback without rereading that same response.
      const handedPrefs = !recovery && initial?.id === targetSessionId && dataRevision === sessionDataRevision()
        ? extractReliableOrderingPreferences(initial.generation_config?.ordering_preferences ?? initial.ordering_preferences)
          ?? { shuffle_questions: false, shuffle_options: false } : null;
      const previewPrefs = extractReliableOrderingPreferences(data.ordering_preferences)
        ?? extractReliableOrderingPreferences(handedPrefs);
      if (previewPrefs) {
        setShuffleQuestions(previewPrefs.shuffle_questions);
        setShuffleOptions(previewPrefs.shuffle_options);
      } else if (typeof loadPreferences === 'function') {
        try {
          const prefs = await loadPreferences(targetSessionId);
          if (isStale()) return null;
          if (hasReliableOrderingPreferences(prefs)) {
            setShuffleQuestions(Boolean(prefs.shuffle_questions ?? false));
            setShuffleOptions(Boolean(prefs.shuffle_options));
          } else {
            setShuffleQuestions(false);
            setShuffleOptions(false);
          }
          if (!data.status && prefs?.status) {
            setSessionStatus(prefs.status);
          }
        } catch {
          if (isStale()) return null;
          setShuffleQuestions(false);
          setShuffleOptions(false);
        }
      } else {
        setShuffleQuestions(false);
        setShuffleOptions(false);
      }
      if (data.versions?.length > 0) {
        setSelectedTab((prev) => prev || data.versions[0].version_code);
      }
      return data;
    } catch (err) {
      if (isStale()) return null;
      // F03: Chỉ kích hoạt luồng chốt thứ tự khi mã lỗi là ERR_SHUFFLE_REQUIRED
      if (err.errorCode === 'ERR_SHUFFLE_REQUIRED' || err.data?.error_code === 'ERR_SHUFFLE_REQUIRED') {
        if (recovery === 'confirmed') {
          setError('Chưa thể tải bản xem trước nhất quán với trạng thái chốt thứ tự.');
          return null;
        }
        if (recovery === 'unknown') {
          setShuffleRecovery(null);
          setNeedsShuffle(true);
          setError(err.message || 'Không thể hoàn tất sắp xếp đề thi.');
          return { is_finalized: false };
        }
        return await runAutoFinalizeShuffle();
      } else if (err.status === 423 && err.errorCode === 'ERR_SESSION_LOCKED') {
        setShuffleRecovery(null);
        setNeedsShuffle(false);
        setSessionStatus('approved');
        setError('Lượt tạo đề đã được phê duyệt và khóa nội dung.');
        return { is_finalized: true, locked: true };
      } else {
        setError(err.message || 'Không thể tải bản xem trước đề thi.');
        return null;
      }
    } finally {
      if (isMountedRef.current && currentRequestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [sessionId, loadPreview, loadPreferences, finalizeShuffle, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Thử hoàn tất chốt thứ tự lại khi lượt tự động chốt trước đó bị máy chủ từ chối (S86-C).
  const handleRetryFinalizeShuffle = async () => {
    const targetSessionId = sessionId;
    if (shuffling || shuffleRecovery || activeSessionIdRef.current !== targetSessionId) return;
    setShuffling(true);
    setError(null);
    try {
      try {
        await finalizeShuffle(targetSessionId);
      } catch (err) {
        if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;

        // Issue #86: Đối soát khi thao tác chưa nhận được xác nhận từ máy chủ.
        setShuffleRecovery('unknown');
        const reconciled = await loadData('unknown');
        if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;

        if (reconciled?.is_finalized) {
          showToast('Đã hoàn tất sắp xếp đề thi (đã xác thực trạng thái từ máy chủ).', 'success');
        } else if (reconciled?.is_finalized === false) {
          const msg = err.message || 'Không thể thực hiện hoàn tất sắp xếp đề thi.';
          setError(msg);
          showToast(msg, 'error');
        }
        return;
      }

      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      showToast('Đã hoàn tất sắp xếp đề thi.', 'success');
      setShuffleRecovery('confirmed');
      setNeedsShuffle(false);
      await loadData('confirmed');
    } finally {
      if (isMountedRef.current && activeSessionIdRef.current === targetSessionId) {
        setShuffling(false);
      }
    }
  };

  const isLocked = Boolean(
    previewData?.status === 'approved' ||
    previewData?.status === 'exported' ||
    sessionStatus === 'approved' ||
    sessionStatus === 'exported'
  );

  // Going back is offered only once this page's own shuffle has settled.
  const canReopenReview = !isLocked && !loading && !shuffling && !approving
    && previewData?.is_finalized === true;

  // F02: Chỉ cho phép phê duyệt khi previewData đã tải hoàn tất, hợp lệ và đã finalized
  const canApprove =
    !loading &&
    !error &&
    !shuffleRecovery &&
    !needsShuffle &&
    !isLocked &&
    !savingMetadata &&
    previewData?.session_id === sessionId &&
    previewData?.status === 'reviewed' &&
    previewData?.is_finalized === true;

  const handleSaveMetadata = async (metadataPatch, titlePatch) => {
    const targetSessionId = sessionId;
    if (isLocked || activeSessionIdRef.current !== targetSessionId || typeof saveMetadata !== 'function') {
      return;
    }
    setSavingMetadata(true);
    try {
      await saveMetadata(targetSessionId, { metadata: metadataPatch, ...(titlePatch !== undefined ? { title: titlePatch } : {}) });
      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      await loadData();
      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      showToast('Đã lưu thông tin đề thi và cập nhật bản xem trước.', 'success');
    } finally {
      if (isMountedRef.current && activeSessionIdRef.current === targetSessionId) {
        setSavingMetadata(false);
      }
    }
  };

  // Xử lý Phê duyệt cuối cùng & Khóa đề - F02
  const handleApprove = async () => {
    const targetSessionId = sessionId;
    if (!canApprove || activeSessionIdRef.current !== targetSessionId) {
      setApproveError('Dữ liệu xem trước chưa sẵn sàng hoặc không hợp lệ để phê duyệt.');
      return;
    }
    setApproving(true);
    setApproveError(null);
    try {
      await approveSession(targetSessionId, { previewRevision: previewData.preview_revision });
      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      setIsApproveModalOpen(false);
      showToast('Đã phê duyệt và khóa đề thi thành công!', 'success');
      if (afterApprove) afterApprove();
      else if (exportEnabled) navigate(exportPath(targetSessionId));
      else setSessionStatus('approved');
    } catch (err) {
      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      setApproveError(err.message || 'Có lỗi xảy ra khi phê duyệt đề thi.');
    } finally {
      if (isMountedRef.current && activeSessionIdRef.current === targetSessionId) {
        setApproving(false);
      }
    }
  };

  const approveDialogRef = useDialogFocus(isApproveModalOpen, approving, () => setIsApproveModalOpen(false));
  const reopenDialogRef = useDialogFocus(isReopenModalOpen, reopening, () => setIsReopenModalOpen(false));

  const handleReopenReview = async () => {
    const targetSessionId = sessionId;
    // A shuffle still in flight would land after the reopen and lock review again.
    if (loading || shuffling || approving) return;
    setReopening(true);
    setReopenError(null);
    try {
      await reopenReview(targetSessionId);
      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      setIsReopenModalOpen(false);
      navigate(stage3Path(targetSessionId));
    } catch (err) {
      if (!isMountedRef.current || activeSessionIdRef.current !== targetSessionId) return;
      const status = err?.response?.status ?? err?.status;
      setReopenError(status === 423
        ? 'Đề đã được phê duyệt nên không thể quay lại kiểm duyệt.'
        : 'Chưa quay lại được bước kiểm duyệt. Vui lòng thử lại.');
    } finally {
      if (isMountedRef.current) setReopening(false);
    }
  };

  const handleTabKeyDown = (e) => {
    const tabs = [
      ...(previewData?.versions?.map((v) => v.version_code) || []),
      ...(isTeacherMode ? ['matrix'] : []),
    ];
    const currentIndex = tabs.indexOf(selectedTab);
    if (currentIndex === -1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextIndex = (currentIndex + 1) % tabs.length;
      setSelectedTab(tabs[nextIndex]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevIndex = (currentIndex - 1 + tabs.length) % tabs.length;
      setSelectedTab(tabs[prevIndex]);
    }
  };

  const currentVersion = previewData?.versions?.find((v) => v.version_code === selectedTab);
  const names = questionNames(currentVersion?.questions);

  useEffect(() => {
    setActiveQuestionNo(null);
  }, [selectedTab]);

  const handleJumpToQuestion = (qNo) => {
    setActiveQuestionNo(qNo);
    const root = shellRef.current || (typeof document?.querySelector === 'function' ? document : null);
    const target = root?.querySelector?.(`[data-testid="question-card-${qNo}"]`);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div ref={shellRef} className="paper-ui stage3-preview-workspace">
      {toast && (
        <AtelierToastStack>
          <AtelierToast
            tone={toast.type === 'error' ? 'error' : 'success'}
            onDismiss={() => setToast(null)}
          >
            <p>{toast.message}</p>
          </AtelierToast>
        </AtelierToastStack>
      )}

      <div className="s07-shell">
        <header className="s07-header">
          <div className="s07-header-nav">
            {isLocked && exportEnabled && (
              <button
                type="button"
                data-testid="btn-back"
                onClick={() => navigate(exportPath(sessionId))}
                className="s07-back-pill"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Đi tới Xuất tài liệu</span>
              </button>
            )}
          </div>

          <ExamFlowStepper
            currentStep={4}
            selectableSteps={canReopenReview ? [3] : []}
            onStepSelect={() => {
              setReopenError(null);
              setIsReopenModalOpen(true);
            }}
          />
          <h1 className="sr-only">Xem trước và phê duyệt</h1>
        </header>

        <main className="flex-1 min-w-0">
          {loading ? (
            <SkeletonRegion
              label={shuffling
                ? 'Đang hoàn tất thứ tự và tải bản xem trước đề thi...'
                : 'Đang tải bản chiếu xem trước đề thi...'}
              className="py-6 space-y-6"
            >
              <p className="text-sm text-muted text-center">
                {shuffling
                  ? 'Đang hoàn tất thứ tự và tải bản xem trước đề thi...'
                  : 'Đang tải bản chiếu xem trước đề thi...'}
              </p>
              <div className="s07-skeleton-grid">
                <div className="space-y-4">
                  <div className="s07-folio-card space-y-3">
                    <SkeletonBlock width="65%" height={20} />
                    <SkeletonText lines={['90%', '78%', '52%']} />
                  </div>
                  <div className="s07-gate-card space-y-3">
                    <SkeletonBlock width="55%" height={18} />
                    <SkeletonBlock width="100%" height={42} radius={999} />
                  </div>
                </div>
                <div className="s07-paper-sheet p-7 space-y-6">
                  <SkeletonBlock width="45%" height={22} />
                  <SkeletonText lines={['96%', '88%', '64%']} />
                  <SkeletonText lines={['92%', '84%', '56%']} />
                </div>
              </div>
            </SkeletonRegion>
          ) : shuffleRecovery ? (
            <div
              className="s07-state-card"
              data-testid={shuffleRecovery === 'confirmed' ? 'preview-recovery-view' : 'outcome-unknown-view'}
            >
              <AlertCircle className="w-10 h-10 text-accent-ink mx-auto mb-3" />
              <h2 className="text-lg font-semibold mb-2 text-strong">
                {shuffleRecovery === 'confirmed'
                  ? 'Đã chốt thứ tự, chưa tải được bản xem trước'
                  : 'Chưa xác định được kết quả chốt thứ tự'}
              </h2>
              <p className="text-sm text-muted mb-6">
                {shuffleRecovery === 'confirmed'
                  ? 'Kiểm tra lại trạng thái để tải bản xem trước trước khi phê duyệt.'
                  : 'Yêu cầu hoàn tất đã được gửi tới máy chủ nhưng chưa nhận được phản hồi xác nhận. Vui lòng kiểm tra lại trạng thái trước khi thực hiện lại thao tác.'}
              </p>
              <button
                type="button"
                data-testid="btn-check-status"
                onClick={() => loadData(shuffleRecovery)}
                disabled={loading}
                className="atelier-btn atelier-btn--primary px-6 py-2.5 text-sm"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Kiểm tra trạng thái</span>
              </button>
            </div>
          ) : error && !needsShuffle ? (
            <div className="s07-state-card border-danger-border bg-danger-soft text-danger">
              <AlertCircle className="w-10 h-10 text-danger mx-auto mb-3" />
              <h2 className="text-lg font-semibold mb-2">Không thể tải bản xem trước</h2>
              <p className="text-sm text-danger mb-6">{error}</p>
              <button
                type="button"
                data-testid="btn-retry"
                onClick={() => loadData()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-danger text-white text-sm font-semibold hover:opacity-90"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : needsShuffle ? (
            <div className="s07-state-card border-danger-border" data-testid="shuffle-retry-view">
              <AlertCircle className="w-10 h-10 text-danger mx-auto mb-3" />
              <h2 className="text-lg font-semibold mb-2 text-strong">
                Chưa thể hoàn tất thứ tự đề thi
              </h2>
              <p className="text-sm text-muted mb-6">
                {error || 'Không thể hoàn tất sắp xếp đề thi. Vui lòng thử lại.'}
              </p>
              <button
                type="button"
                id="btn-apply-shuffle"
                data-testid="btn-shuffle"
                onClick={handleRetryFinalizeShuffle}
                disabled={shuffling || isLocked}
                className="atelier-btn atelier-btn--primary px-6 py-2.5 text-sm"
              >
                {shuffling ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang hoàn tất...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Thử hoàn tất lại</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="s07-desk">
              <aside className="s07-folio" aria-label="Hồ sơ phê duyệt bộ đề">
                <section className="s07-folio-card space-y-3">
                  <div className="s07-summary-stats">
                    <span className="font-semibold text-strong">
                      {previewData?.n_versions || previewData?.versions?.length || 0} mã đề
                    </span>
                    <span>—</span>
                    <span>{previewData?.total_questions || previewData?.versions?.[0]?.questions?.length || 0} câu/mã</span>
                  </div>
                  {(shuffleQuestions || shuffleOptions) && (
                    <div className="flex flex-wrap gap-2">
                      {shuffleQuestions && (
                        <span className="s07-summary-chip">
                          <Shuffle className="w-3 h-3 text-highlight" aria-hidden="true" />
                          Đã xáo trộn thứ tự câu hỏi
                        </span>
                      )}
                      {shuffleOptions && (
                        <span
                          data-testid="readonly-shuffle-options-notice"
                          className="s07-summary-chip s07-summary-chip-accent"
                        >
                          Đang bật xáo trộn đáp án (chỉ đọc)
                        </span>
                      )}
                    </div>
                  )}
                </section>

                {previewData?.preview_revision && (
                  <Stage3PreviewMetadataCard
                    title={previewData.title}
                    saveAction={previewData.save_action}
                    bankDisplayName={previewData.bank_display_name}
                    metadata={previewData.metadata}
                    readOnly={isLocked}
                    disabled={shuffling || approving || savingMetadata}
                    onSave={handleSaveMetadata}
                  />
                )}

                <section className="s07-gate-card" aria-label="Quyết định phê duyệt">
                  {isLocked ? (
                    <>
                      <div className="s07-status-row">
                        <span
                          data-testid="badge-status-locked"
                          className="s07-status-pill is-locked"
                        >
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          Đã phê duyệt & Khóa đề
                        </span>
                        <span className="text-xs text-muted">Đề đã khóa</span>
                      </div>
                      <div
                        data-testid="banner-locked"
                        className="s07-locked-banner-inner p-3.5 rounded-xl bg-[var(--atelier-success-soft-bg)] border border-[var(--atelier-success-border)] text-[var(--atelier-success-soft-ink)]"
                      >
                        <S07ApprovalSeal />
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-xs font-semibold text-approved-ink">
                            Đề thi đã được phê duyệt và khóa nội dung vĩnh viễn
                          </h3>
                          <p className="text-xs text-approved-ink leading-relaxed">
                            Nội dung đề thi và ma trận đáp án không thể thay đổi. Bạn có thể xem bản in hoặc chuyển sang bước xuất bản.
                          </p>
                        </div>
                      </div>
                      {exportEnabled && (
                        <button
                          type="button"
                          data-testid="btn-goto-export"
                          onClick={() => navigate(exportPath(sessionId))}
                          className="s07-gate-primary-btn is-export"
                        >
                          <FileText className="w-4 h-4" aria-hidden="true" />
                          <span>Đi đến xuất đề</span>
                        </button>
                      )}
                    </>
                  ) : canApprove ? (
                    <>
                      <div>
                        <span
                          data-testid="badge-status-ready"
                          className="s07-status-pill is-ready"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Sẵn sàng phê duyệt
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="btn-open-approve"
                        onClick={() => setIsApproveModalOpen(true)}
                        disabled={shuffling || approving || savingMetadata}
                        className="s07-gate-primary-btn"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Phê duyệt & Khóa đề</span>
                      </button>
                    </>
                  ) : null}
                </section>

                {selectedTab !== 'matrix' && currentVersion?.questions?.length > 0 && (
                  <section
                    className="s07-folio-card"
                    data-testid="s07-mini-index"
                    aria-label="Mục lục câu hỏi"
                  >
                    <h3 className="s07-mini-heading">Mục lục câu hỏi</h3>
                    <div className="s07-mini-grid">
                      {currentVersion.questions.map((q) => {
                        const isActive = activeQuestionNo === q.question_no;
                        return (
                          <button
                            key={q.id || q.question_no}
                            type="button"
                            data-testid={`s07-jump-q-${q.question_no}`}
                            aria-current={isActive ? 'true' : undefined}
                            onClick={() => handleJumpToQuestion(q.question_no)}
                            className={`s07-mini-btn ${isActive ? 'is-active' : ''}`}
                          >
                            {names.get(q.question_no)?.short.padStart(2, '0')}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </aside>

              <Stage3PreviewSheet
                previewData={previewData}
                selectedTab={selectedTab}
                onSelectTab={setSelectedTab}
                onTabKeyDown={handleTabKeyDown}
                isTeacherMode={isTeacherMode}
                currentVersion={currentVersion}
                activeQuestionNo={activeQuestionNo}
              />
            </div>
          )}
        </main>
      </div>

      {isReopenModalOpen && (() => {
        const reopenModal = (
        <div
          ref={reopenDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="reopen-dialog-title"
          className="s07-modal-backdrop"
          data-testid="reopen-review-dialog"
        >
          <div className="s07-modal-panel">
            <div className="s07-modal-head">
              <div className="flex items-center gap-3">
                <div className="s07-modal-icon">
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="reopen-dialog-title" className="text-base font-bold text-strong">
                    Quay lại bước Kiểm duyệt?
                  </h3>
                  <p className="text-xs text-muted mt-0.5">Dùng khi cần duyệt lại hoặc sinh lại câu.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(false)}
                disabled={reopening}
                aria-label="Đóng"
                className="s07-modal-close"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="s07-modal-warn">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Thứ tự câu và phương án đã trộn của các mã đề sẽ bị huỷ. Khi quay lại bước này, đề sẽ được trộn lại theo nội dung mới nhất.
              </p>
            </div>

            {reopenError && (
              <div className="mt-4 p-3.5 rounded-xl bg-danger-soft border border-danger-border text-danger text-xs flex items-start gap-2" role="alert">
                <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" aria-hidden="true" />
                <p className="flex-1">{reopenError}</p>
              </div>
            )}

            <div className="s07-modal-actions">
              <button
                type="button"
                data-testid="btn-cancel-reopen"
                disabled={reopening}
                onClick={() => setIsReopenModalOpen(false)}
                className="s07-btn-ghost"
              >
                Ở lại
              </button>
              <button
                type="button"
                data-testid="btn-confirm-reopen"
                disabled={reopening || loading || shuffling || approving}
                onClick={handleReopenReview}
                className="s07-gate-primary-btn s07-modal-confirm"
              >
                {reopening ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Đang quay lại…</span>
                  </>
                ) : (
                  <span>Quay lại kiểm duyệt</span>
                )}
              </button>
            </div>
          </div>
        </div>
        );
        return typeof document !== 'undefined' && document.body
          ? createPortal(reopenModal, document.body)
          : reopenModal;
      })()}

      {/* Confirmation Modal for Final Approval (Paper Atelier) */}
      {isApproveModalOpen && (() => {
        const approveModal = (
        <div
          ref={approveDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-dialog-title"
          className="s07-modal-backdrop"
        >
          <div className="s07-modal-panel">
            <div className="s07-modal-head">
              <div className="flex items-center gap-3">
                <div className="s07-modal-icon">
                  <Lock className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="approve-dialog-title" className="text-base font-bold text-strong">
                    Xác nhận phê duyệt & Khóa đề thi
                  </h3>
                  <p className="text-xs text-muted mt-0.5">Kiểm tra kỹ trước khi xác nhận.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsApproveModalOpen(false)}
                disabled={approving}
                aria-label="Đóng"
                className="s07-modal-close"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="s07-modal-warn">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold mb-1">
                  Hành động này không thể hoàn tác!
                </p>
                <p>
                  Sau khi phê duyệt, toàn bộ câu hỏi, phương án xáo trộn, đáp án và lời giải của tất cả {previewData?.n_versions || 0} mã đề sẽ được khóa để xuất đề. {afterApprove
                    ? 'Kết quả lưu và mã đề chính thức sẽ được hiển thị sau khi xác nhận.'
                    : 'Bạn sẽ được chuyển sang màn hình xuất đề.'}{' '}
                  Nếu cần chỉnh sửa về sau, bạn vẫn có thể mở bộ đề trong Ngân hàng đề để tái sử dụng và tạo lượt mới.
                </p>
              </div>
            </div>

            {approveError && (
              <div className="mt-4 p-3.5 rounded-xl bg-danger-soft border border-danger-border text-danger text-xs flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" aria-hidden="true" />
                  <p className="flex-1">{approveError}</p>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    const targetSessionId = sessionId;
                    const data = await loadData();
                    if (
                      !isMountedRef.current ||
                      activeSessionIdRef.current !== targetSessionId
                    ) {
                      return;
                    }
                    if (['approved', 'exported'].includes(data?.status)) {
                      setIsApproveModalOpen(false);
                      if (exportEnabled) navigate(exportPath(targetSessionId));
                    }
                  }}
                  className="self-start rounded-full border border-[var(--atelier-danger-border)] bg-[var(--atelier-paper)] px-3 py-1 text-xs font-semibold text-[var(--atelier-danger)] hover:bg-[var(--atelier-danger-bg)] transition-colors disabled:opacity-50"
                >
                  Kiểm tra trạng thái
                </button>
              </div>
            )}

            <div className="s07-modal-actions">
              <button
                type="button"
                data-testid="btn-cancel-approve"
                disabled={approving}
                onClick={() => setIsApproveModalOpen(false)}
                className="s07-btn-ghost"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                data-testid="btn-confirm-approve"
                disabled={approving || !canApprove}
                onClick={handleApprove}
                className="s07-gate-primary-btn s07-modal-confirm"
              >
                {approving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Đang khóa đề thi...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Xác nhận & Khóa đề</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        );
        return typeof document !== 'undefined' && document.body
          ? createPortal(approveModal, document.body)
          : approveModal;
      })()}
    </div>
  );
}
