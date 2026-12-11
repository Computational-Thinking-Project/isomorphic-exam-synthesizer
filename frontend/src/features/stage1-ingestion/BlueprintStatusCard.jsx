import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';
import S03BlueprintCanvas from './S03BlueprintCanvas.jsx';

const STATUS_META = {
  pending: {
    badge: 'Chờ xử lý',
    heading: 'Đang chờ chuẩn bị cấu trúc đề',
    guidance:
      'Yêu cầu phân tích cấu trúc đề đang ở hàng đợi. Tiến trình sẽ tự cập nhật; nếu chờ quá lâu, bạn có thể bấm Thử lại.',
    cardClass: 'border-[#aa6627]/25 bg-[#efe8d9]/75',
    iconBoxClass: 'bg-[#fbf7ee] border border-[#aa6627]/25 text-[#8c5828]',
    badgeClass: 'border-[#aa6627]/25 bg-[#fbf7ee] text-[#8c5828]',
  },
  running: {
    badge: 'Đang xử lý',
    heading: 'Đang chuẩn bị cấu trúc đề',
    guidance: null,
    cardClass: 'border-[#304c9d]/20 bg-[#f7f3e8]',
    iconBoxClass: 'bg-[#fbf7ee] border border-[#304c9d]/20 text-[#304c9d]',
    badgeClass: 'border-[#304c9d]/20 bg-[#fbf7ee] text-[#304c9d]',
  },
  ready: {
    badge: 'Sẵn sàng',
    heading: 'Cấu trúc đề đã sẵn sàng',
    guidance: null,
    cardClass: 'border-[#2a5e4b]/25 bg-[#ebf3ee]/85',
    iconBoxClass: 'bg-[#fbf7ee] border border-[#2a5e4b]/25 text-[#2a5e4b]',
    badgeClass: 'border-[#2a5e4b]/25 bg-[#fbf7ee] text-[#2a5e4b]',
  },
  failed: {
    badge: 'Cần thử lại',
    heading: 'Chưa chuẩn bị được cấu trúc đề',
    guidance: 'Quá trình chuẩn bị bị gián đoạn. Hãy bấm Thử lại để yêu cầu xử lý lại; chưa thể sang Bước 2.',
    cardClass: 'border-[#b43c2e]/25 bg-[#f8e5e0]/80',
    iconBoxClass: 'bg-[#fbf7ee] border border-[#b43c2e]/25 text-[#b43c2e]',
    badgeClass: 'border-[#b43c2e]/25 bg-[#fbf7ee] text-[#b43c2e]',
  },
};

const UNKNOWN_META = {
  badge: 'Đang kiểm tra',
  heading: 'Đang kiểm tra trạng thái chuẩn bị cấu trúc đề',
  guidance: 'Hệ thống đang đồng bộ trạng thái ma trận đề từ máy chủ.',
  cardClass: 'border-[#1d1813]/10 bg-[#f7f3e8]',
  iconBoxClass: 'bg-[#efe8d9] border border-[#1d1813]/10 text-[#8c5828]',
  badgeClass: 'border-[#1d1813]/10 bg-[#fbf7ee] text-[#6f685b]',
};

function StatusIcon({ status }) {
  if (status === 'pending') return <Clock className="h-5 w-5" aria-hidden="true" />;
  if (status === 'running') return <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />;
  if (status === 'ready') return <CheckCircle2 className="h-5 w-5" aria-hidden="true" />;
  if (status === 'failed') return <AlertTriangle className="h-5 w-5" aria-hidden="true" />;
  return <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />;
}

/**
 * Displays the current backend Blueprint preparation status (pending/running/failed/ready)
 * without exposing internal canonical structures or variation dimensions.
 */
export default function BlueprintStatusCard({
  status,
  failureCode,
  ready,
  retryAccepted,
  retryOutcomeUnresolved,
  retrySending,
  retryOutcomeUnknown,
  progress,
  questionCount,
  busy,
  onRetry,
  showContinue = false,
  onProceed,
}) {
  const retryInProgress = Boolean(retryAccepted || retryOutcomeUnknown || retrySending);
  const displayStatus = retryInProgress || retryOutcomeUnresolved ? 'pending' : status;
  const meta = retryOutcomeUnresolved ? UNKNOWN_META : STATUS_META[displayStatus] ?? UNKNOWN_META;
  const guidanceText =
    retryOutcomeUnresolved
      ? 'Chưa xác định được kết quả tạo lại. Bạn có thể thử lại; tiến độ vẫn tự cập nhật.'
      : retrySending
        ? 'Đang gửi yêu cầu tạo lại cấu trúc đề.'
        : retryInProgress
      ? 'Đã gửi yêu cầu tạo lại. Hệ thống đang chờ tiến trình mới khởi chạy.'
      : status === 'failed' && failureCode === 'API_SERVICE_UNAVAILABLE'
        ? 'Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau'
        : meta.guidance;
  const measuredProgress =
    Number.isInteger(progress?.completed) &&
    Number.isInteger(progress?.total) &&
    progress.total > 0 &&
    progress.completed >= 0;
  const progressPercent = ready
    ? 100
    : measuredProgress
      ? Math.min(99, Math.round((progress.completed / progress.total) * 100))
      : undefined;

  return (
    <section
      aria-label="Trạng thái chuẩn bị cấu trúc đề"
      className={`shrink-0 rounded-2xl border p-4 sm:p-5 transition-colors ${meta.cardClass}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBoxClass}`}>
            <StatusIcon status={displayStatus} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {displayStatus === 'failed' && <p className="text-xs font-medium text-[#6f685b]">Chuẩn bị cấu trúc đề</p>}
              <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                {meta.badge}
              </span>
            </div>
            <p className="mt-0.5 text-base font-bold text-[#1d1813]" data-testid="canonical-status-text">
              {displayStatus ? meta.heading : ''}
            </p>
            {guidanceText && (
              <p className="mt-1 text-xs leading-relaxed text-[#48443b]">
                {guidanceText}
              </p>
            )}
            {retryInProgress && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#304c9d]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>
                  {retrySending
                    ? 'Đang gửi yêu cầu tạo lại…'
                    : retryOutcomeUnknown
                    ? 'Đang kiểm tra kết quả yêu cầu tạo lại. Tiến độ sẽ tự cập nhật.'
                    : 'Đã tiếp nhận yêu cầu tạo lại. Tiến độ sẽ tự cập nhật.'}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {showContinue && ready && !retryInProgress && !retryOutcomeUnresolved && (
            <button
              type="button"
              className="source-cta-cobalt inline-flex items-center justify-center gap-1.5 rounded-full bg-highlight px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              disabled={busy || !onProceed}
              onClick={onProceed}
            >
              <span>Tiếp tục cấu hình</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {(retryOutcomeUnresolved || status === 'failed' || (status === 'pending' && !ready)) && !retryInProgress && (
            <button
              type="button"
              className={
                status === 'failed'
                  ? 'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#b43c2e]/30 bg-[#fbf7ee] px-4 py-2 text-sm font-semibold text-[#b43c2e] hover:bg-[#f8e5e0] disabled:opacity-50 transition-colors'
                  : 'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#1d1813]/15 bg-[#fbf7ee] px-4 py-2 text-sm font-semibold text-[#48443b] hover:bg-[#efe8d9] hover:text-[#1d1813] disabled:opacity-50 transition-colors'
              }
              disabled={busy}
              onClick={onRetry}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          )}

        </div>
      </div>

      <div className="mt-4 space-y-2">
        <progress
          aria-label="Tiến độ chuẩn bị cấu trúc đề"
          max="100"
          value={status === 'failed' && !retryInProgress && !retryOutcomeUnresolved ? (progressPercent ?? 0) : progressPercent}
          className="sr-only"
        />
        <S03BlueprintCanvas
          status={displayStatus}
          ready={ready}
          retryInProgress={retryInProgress}
          progress={progress}
          questionCount={questionCount}
          progressPercent={progressPercent}
        />
        {ready ? (
          <p role="status" className="sr-only">Chuẩn bị cấu trúc đề hoàn tất.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6f685b]">
            <p role="status">
              {status === 'failed' && !retryInProgress && !retryOutcomeUnresolved
                ? 'Chuẩn bị chưa thành công. Hãy thử lại.'
                : measuredProgress
                  ? `${Math.min(progress.completed, progress.total)}/${progress.total} câu đã chuẩn bị`
                  : 'Đang chuẩn bị cấu trúc đề. Tiến độ sẽ tự cập nhật.'}
            </p>
            {Number.isInteger(progressPercent) && (
              <span className="font-semibold text-[#1d1813]">{progressPercent}%</span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
