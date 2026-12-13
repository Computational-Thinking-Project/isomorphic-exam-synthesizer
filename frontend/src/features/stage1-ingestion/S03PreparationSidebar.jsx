import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import S03BlueprintCanvas from './S03BlueprintCanvas.jsx';
import { configSummary, normalizeVersions } from '../stage2-config/s04ConfigModel.js';
import { readPreliminaryVersions, writePreliminaryVersions } from './preliminaryConfigStore.js';

const LONG_WAIT_THRESHOLD_MS = 30_000;
const VERSION_CHOICES = [1, 2, 3, 4];

function padTwo(value) {
  return String(Math.max(0, Number(value) || 0)).padStart(2, '0');
}

function StatusGlyph({ status }) {
  if (status === 'ready') return <CheckCircle2 className="h-[18px] w-[18px] text-[#32654f]" aria-hidden="true" />;
  if (status === 'failed') return <AlertTriangle className="h-[18px] w-[18px] text-[#af493a]" aria-hidden="true" />;
  if (status === 'pending') return <Clock className="h-[18px] w-[18px] text-[#a66b32]" aria-hidden="true" />;
  return <Loader2 className="h-[18px] w-[18px] text-[#304c9d] animate-spin" aria-hidden="true" />;
}

/**
 * Left sidebar for S03C — Preparation Desk (28–32% desktop column).
 * Displays real backend Blueprint analysis progress (no fake percentages or timers),
 * visual progress bar, compact 3D canvas, and navigation back to Dashboard.
 */
export default function S03PreparationSidebar({
  headerSlot = null,
  state,
  userId = null,
  sourceRevision = null,
  questionCount = 0,
  busy = false,
  shouldShowReload = false,
  viewSourceOnly = false,
  controller,
}) {
  const sessionId = state.detail?.id ?? null;
  const savedVersions = state.detail?.config?.n_versions ?? state.detail?.config?.num_versions ?? null;
  const resolvedDefaultVersions = readPreliminaryVersions(userId, sessionId, sourceRevision)
    ?? (savedVersions != null ? normalizeVersions(savedVersions) : 2);
  const [selectedVersions, setSelectedVersions] = useState(resolvedDefaultVersions);

  useEffect(() => {
    const next = readPreliminaryVersions(userId, sessionId, sourceRevision)
      ?? (savedVersions != null ? normalizeVersions(savedVersions) : 2);
    setSelectedVersions(next);
  }, [userId, sessionId, sourceRevision, savedVersions]);

  const handleSelectVersions = (count) => {
    const normalized = writePreliminaryVersions(userId, sessionId, count, sourceRevision);
    setSelectedVersions(normalized);
  };
  const retryInProgress = Boolean(state.retryAccepted || state.retryOutcomeUnknown || state.phase === 'retrying_canonical');
  const retryUnresolved = Boolean(state.retryUnresolved);
  const displayStatus = retryInProgress || retryUnresolved ? 'pending' : state.canonicalStatus;
  const ready = Boolean(state.canonicalReady && !retryInProgress && !retryUnresolved);

  const isWaiting = !ready && !state.unavailable && (displayStatus === 'pending' || displayStatus === 'running' || !displayStatus);
  const [longWait, setLongWait] = useState(false);

  useEffect(() => {
    setLongWait(false);
    if (!isWaiting) return undefined;
    const timer = setTimeout(() => setLongWait(true), LONG_WAIT_THRESHOLD_MS);
    return () => clearTimeout(timer);
  }, [isWaiting, state.detail?.id]);

  const progress = state.canonicalProgress;
  const measuredProgress = Boolean(
    Number.isInteger(progress?.completed)
    && Number.isInteger(progress?.total)
    && progress.total > 0
    && progress.completed >= 0,
  );
  const totalCount = measuredProgress ? progress.total : (questionCount || 0);
  const completedCount = ready
    ? totalCount
    : measuredProgress
      ? Math.min(progress.completed, progress.total)
      : null;

  // Never report 100% until backend confirms ready === true
  const progressPercent = ready
    ? 100
    : measuredProgress
      ? Math.min(99, Math.round((progress.completed / progress.total) * 100))
      : undefined;
  const scaleRatio = ready
    ? 1
    : measuredProgress
      ? Math.min(0.96, progress.completed / progress.total)
      : 0;

  let heading = 'Đang kiểm tra tiến độ phân tích';
  if (ready) {
    heading = `Đã phân tích ${totalCount} câu`;
  } else if (retryInProgress || retryUnresolved) {
    heading = 'Đang chờ phân tích đề';
  } else if (displayStatus === 'pending') {
    heading = 'Đang chờ phân tích đề';
  } else if (displayStatus === 'running') {
    heading = 'Đang phân tích đề';
  } else if (displayStatus === 'failed') {
    heading = 'Chưa phân tích được đề';
  }

  let guidanceText = 'Bạn có thể chuẩn bị mã đề trong lúc chờ.';
  if (ready) {
    guidanceText = 'Dữ liệu phân tích đã sẵn sàng để cấu hình và sinh đề.';
  } else if (retryUnresolved) {
    guidanceText = 'Chưa xác định được kết quả tạo lại. Bạn có thể thử lại; tiến độ vẫn tự cập nhật.';
  } else if (state.phase === 'retrying_canonical') {
    guidanceText = 'Đang gửi yêu cầu tạo lại cấu trúc đề.';
  } else if (state.retryOutcomeUnknown) {
    guidanceText = 'Đang kiểm tra kết quả yêu cầu tạo lại. Tiến độ sẽ tự cập nhật.';
  } else if (state.retryAccepted) {
    guidanceText = 'Đã tiếp nhận yêu cầu tạo lại. Hệ thống đang chờ tiến trình mới khởi chạy.';
  } else if (displayStatus === 'failed') {
    guidanceText = state.canonicalFailureCode === 'API_SERVICE_UNAVAILABLE'
      ? 'Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau'
      : 'Quá trình phân tích bị gián đoạn. Hãy bấm Thử lại để xử lý lại; chưa thể sang Bước 2.';
  } else if (longWait) {
    guidanceText = 'Hệ thống vẫn đang phân tích đề. Bạn có thể bấm Làm việc khác để quay về Tổng quan; tiến trình vẫn tiếp tục ở nền.';
  }

  const canRetryBlueprint = (retryUnresolved || state.canonicalStatus === 'failed' || (state.canonicalStatus === 'pending' && !ready))
    && !retryInProgress;
  const canShowContinue = viewSourceOnly && ready && !retryInProgress && !retryUnresolved && !state.unavailable;
  const summary = configSummary(selectedVersions, totalCount);
  const versionSummaryText = totalCount > 0
    ? `${summary.n} mã đề, mỗi mã ${summary.questions} câu`
    : `${summary.n} mã đề`;

  return (
    <div data-source-controls className="s03-preparation-sidebar flex flex-col gap-3.5 min-h-0">
      {headerSlot}

      <div data-s03-paper-swap="" className="flex flex-col gap-3.5 min-h-0">
        <section
          aria-label="Trạng thái chuẩn bị cấu trúc đề"
          className={`s03-sidebar-card flex flex-col gap-3.5 p-4 transition-colors ${
            ready
              ? 'border-[#32654f]/25 bg-[#eef5f0]'
              : displayStatus === 'failed'
                ? 'border-[#af493a]/25 bg-[#f9ebe8]'
                : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="mt-0.5 shrink-0">
                <StatusGlyph status={ready ? 'ready' : displayStatus} />
              </span>
              <div className="min-w-0">
                <p
                  className="m-0 text-[15.5px] font-bold leading-[1.3] text-[#251d16]"
                  data-testid="canonical-status-text"
                >
                  {heading}
                </p>
              </div>
            </div>
            {measuredProgress && !ready && (
              <span className="s03-tabular shrink-0 text-[13.5px] font-bold text-[#251d16]">
                {`${padTwo(completedCount)} / ${padTwo(totalCount)} câu`}
              </span>
            )}
          </div>

          <progress
            aria-label="Tiến độ chuẩn bị cấu trúc đề"
            max="100"
            value={displayStatus === 'failed' ? (progressPercent ?? 0) : progressPercent}
            className="sr-only"
          />

          <div className="s03-progress-wrap space-y-2">
            <div
              className={`s03-progress-track${!measuredProgress && isWaiting ? ' is-indeterminate' : ''}`}
              aria-hidden="true"
            >
              <span
                className={`s03-progress-fill${
                  ready ? ' is-ready' : displayStatus === 'failed' ? ' is-failed' : ''
                }`}
                style={{ transform: `scaleX(${scaleRatio})` }}
              />
            </div>

            {ready ? (
              <p role="status" className="sr-only">
                Chuẩn bị cấu trúc đề hoàn tất.
              </p>
            ) : (
              <p role="status" className="m-0 text-xs leading-relaxed text-[#74695c]">
                {guidanceText}
              </p>
            )}
          </div>

          <S03BlueprintCanvas
            compact
            status={displayStatus}
            ready={ready}
            retryInProgress={retryInProgress}
            progress={progress}
            questionCount={questionCount}
            progressPercent={progressPercent}
          />

          <div className="s03-prep-config-block border-t border-[#251d16]/[0.08] pt-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold text-[#251d16]">
                Số mã đề cần tạo
              </span>
              <span className="s03-tabular text-[11.5px] font-medium text-[#74695c]" data-testid="prelim-summary">
                {versionSummaryText}
              </span>
            </div>
            <div
              role="group"
              aria-label="Số mã đề cần tạo"
              className="s03-version-grid"
            >
              {VERSION_CHOICES.map((count) => {
                const active = selectedVersions === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={active}
                    disabled={state.unavailable}
                    onClick={() => handleSelectVersions(count)}
                    className={`s03-version-btn s03-btn-tactile s03-tabular${active ? ' is-active' : ''}`}
                  >
                    {count}
                  </button>
                );
              })}
            </div>
          </div>

          {state.canonicalError && !state.unavailable && (
            <p
              role="status"
              className="m-0 rounded-lg border border-[#a66b32]/30 bg-[#fbf3e4] px-3 py-2 text-xs font-medium text-[#7c4d1e]"
            >
              {state.canonicalError}
            </p>
          )}

          {(canRetryBlueprint || canShowContinue) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {canShowContinue && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={(event) => controller.proceedToStage2(event)}
                  className="source-cta-cobalt s03-btn-tactile inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full bg-highlight px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <span>Tiếp tục cấu hình</span>
                  <ArrowRight className="source-cta-arrow h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {canRetryBlueprint && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void controller.retryCanonical()}
                  className={`s03-btn-tactile inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                    displayStatus === 'failed'
                      ? 'border-[#af493a]/35 bg-[#fffcf5] text-[#af493a] hover:bg-[#faeae7]'
                      : 'border-[#251d16]/15 bg-[#fffcf5] text-[#48443b] hover:bg-[#efe8d9] hover:text-[#251d16]'
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              )}
            </div>
          )}
        </section>

        {shouldShowReload && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void controller.reload()}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-[#b43c2e]/35 bg-[#b43c2e] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#993024] disabled:opacity-50 transition-colors"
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

        <div className="flex items-center pt-1">
          <Link to="/dashboard" className="s03-back-link">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Làm việc khác</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
