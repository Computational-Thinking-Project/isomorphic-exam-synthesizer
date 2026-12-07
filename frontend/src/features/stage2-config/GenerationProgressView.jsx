import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { entryAssets } from '../entry/entryAssets.js';
import S05ArtworkLoop from './S05ArtworkLoop.jsx';
import S05ProgressDetails from './S05ProgressDetails.jsx';
import { useS05Presentation } from './useS05Presentation.js';
import { canLeaveS05, summarizeS05, S05_TIMING } from './s05Presentation.js';
import './s05.css';
import { REVIEW_MEDIA } from '../stage3-review/arrival/reviewArrivalAssets.js';
import { selectReviewVariant } from '../stage3-review/arrival/reviewArrivalLayout.js';
import { prepareReviewArrivalMedia } from '../stage3-review/arrival/reviewArrivalMedia.js';

export default function GenerationProgressView({
  sessionId, sessionTitle = '', numVersions = null, totalSourceQuestions = null,
  progress = null, questionStatuses = {}, connectionState = 'connected',
  error = null, reconnectCount = 0, onReconnect, isReadingStatus = false,
  onRetryGeneration, isRetrying = false, onComplete, onBackToDashboard,
  serverStatus, generationMode = 'ai_generation', config = null,
  automatic = false, runKey = sessionId, earlyReviewReady = null,
}) {
  const status = serverStatus || progress?.session_status || progress?.status || (progress?.is_partial ? 'partial_generated' : 'generating');
  // A retry can retain the previous snapshot's partial flag until the next event.
  const partial = status === 'partial_generated';
  const failed = status === 'failed';
  const complete = status === 'generated' && !partial;
  const offline = ['disconnected', 'offline'].includes(connectionState);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const headingRef = useRef(null);
  const handedOff = useRef(false);
  const arrivalMedia = useRef(null);
  const { rows, dots, holdDone, visible, reduced } = useS05Presentation({
    runKey, mode: generationMode, paused: partial || failed, staticComplete: complete && !automatic,
  });
  const summary = summarizeS05({ progress, questionStatuses, numVersions, totalSourceQuestions, status });
  useEffect(() => {
    if (!automatic || reduced || partial || failed) return undefined;
    const selected = selectReviewVariant(window.innerWidth, window.innerHeight, window.visualViewport?.scale ?? 1);
    const lease = prepareReviewArrivalMedia({ owner: runKey, variant: REVIEW_MEDIA[selected?.id] });
    arrivalMedia.current = lease;
    return () => { lease?.releaseOwner(); if (arrivalMedia.current === lease) arrivalMedia.current = null; };
  }, [runKey, automatic, reduced, partial, failed]);
  useEffect(() => { headingRef.current?.focus?.({ preventScroll: true }); }, []);
  useEffect(() => { handedOff.current = false; setLeaving(false); setDetailsOpen(false); }, [runKey]);
  useEffect(() => {
    if (handedOff.current || !canLeaveS05({ status: partial ? 'partial_generated' : status, holdDone, visible, detailsOpen, automatic })) {
      setLeaving(false); return undefined;
    }
    setLeaving(true);
    const timer = setTimeout(() => {
      if (document.hidden || handedOff.current) return;
      handedOff.current = true;
      onComplete?.({ automatic: true, reduced, runKey, lease: arrivalMedia.current });
    }, reduced ? 0 : S05_TIMING.exit);
    return () => clearTimeout(timer);
  }, [status, partial, holdDone, visible, detailsOpen, automatic, reduced, onComplete, runKey]);
  const recovering = failed || partial;
  return <section className="s05-screen" data-s05-screen="glass-mirroring" data-s05-leaving={leaving ? 'true' : 'false'}
    data-s05-ready={complete ? 'true' : 'false'} data-s05-run={runKey} aria-labelledby="s05-heading">
    <div className="s05-brand"><img src={entryAssets.logo} alt="Exam Mirror" draggable="false" /></div>
    <div className="s05-center" inert={leaving ? '' : undefined}>
      <S05ArtworkLoop
        reduced={reduced}
        paused={recovering}
        numVersions={numVersions}
        generationMode={generationMode}
        complete={complete}
      />
      <h1 id="s05-heading" ref={headingRef} tabIndex={-1} className="s05-heading">
        <span>{complete && !automatic ? 'Đã tạo đủ mã đề' : 'Mirroring'}</span>
        {!(complete && !automatic) && <span className="s05-heading-dots" aria-hidden="true">{recovering ? '...' : dots}</span>}
      </h1>
      <p className="sr-only">{sessionTitle || sessionId}</p>
      <div className="s05-status" role="status" aria-live="polite" aria-atomic="false">
        {recovering ? <p className="s05-recovery-heading">{partial ? 'Một số câu chưa tạo được' : 'Chưa thể tiếp tục tạo đề'}</p>
          : complete && !automatic ? <p>Bộ đề đã sẵn sàng để duyệt</p>
          : rows.map(row => <div className="s05-status-row" key={row.key} data-status-phase={row.settled ? 'settled' : 'running'}>
            <div className="s05-status-content"><span className="s05-status-text">{row.text}</span>
              <span className="s05-status-suffix" aria-hidden="true">{!row.settled && !row.text.endsWith('…') ? dots : ''}</span></div>
          </div>)}
      </div>
      <div className="s05-notices" tabIndex={0} aria-label="Trạng thái và phục hồi">
        {!summary.hasData && <p>Chưa có dữ liệu tiến độ. Đang đồng bộ tiến trình sinh đề từ máy chủ...</p>}
        {connectionState === 'reconnecting' && <p role="status">Đang kết nối lại ({reconnectCount})</p>}
        {error && <p role="alert">{error}</p>}
        {offline && !error && <p role="alert">Chưa cập nhật được tiến độ. Đang hiển thị lần nhận gần nhất; không kết luận job thất bại.</p>}
        {summary.failed.length > 0 && <div role="alert"><p>{summary.failed.join(', ')} chưa tạo được.</p>
          <p>Giữ {summary.completed ?? '—'} câu đã nhận. Thử lại chỉ phần lỗi; phần chờ vẫn được theo dõi riêng.</p></div>}
        {partial && <p role="alert">Đã tạo một phần bộ đề.{summary.total != null && summary.completed != null ? ' Còn thiếu ' + Math.max(0, summary.total - summary.completed) + ' câu.' : ''}</p>}
        {(error || offline || complete && automatic || connectionState === 'completed' && !complete) && onReconnect && !recovering &&
          <button type="button" disabled={isReadingStatus || leaving} onClick={onReconnect}>{isReadingStatus ? 'Đang đọc...' : 'Đọc lại trạng thái'}</button>}
        {(recovering || summary.failed.length > 0) && onRetryGeneration && <button type="button" disabled={isRetrying || offline || leaving} onClick={onRetryGeneration}>
          {isRetrying ? 'Đang kích hoạt lại…' : partial ? 'Sinh bù các câu còn thiếu' : failed ? 'Thử lại tiến trình sinh đề' : 'Thử lại phần lỗi'}</button>}
        {partial && <button type="button" onClick={() => onComplete?.()} disabled={leaving}>Xem phần đã tạo</button>}
        {((complete && !automatic) || (earlyReviewReady !== null && !recovering)) && (
          <button
            type="button"
            className="s05-review-button"
            disabled={(earlyReviewReady === false && !complete) || leaving}
            onClick={() => onComplete?.()}
          >
            Bắt đầu duyệt
          </button>
        )}
      </div>
    </div>
    <button type="button" className="s05-library-link" onClick={onBackToDashboard} disabled={leaving}>
      <ArrowLeft size={16} aria-hidden="true" /><span>Quay về Tổng quan</span></button>
    <button type="button" className="s05-details-link" onClick={() => setDetailsOpen(true)} disabled={leaving}>Chi tiết tiến độ</button>
    {detailsOpen && <S05ProgressDetails summary={summary} config={config} onClose={() => setDetailsOpen(false)} />}
  </section>;
}
