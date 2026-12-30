import { CheckCircle2, ArrowLeft, RefreshCw } from 'lucide-react';

export default function S04PreparationStatus({ ready, state, onBack, locked }) {
  const counts = state?.canonicalProgress;
  const measured = counts?.total > 0 && counts.completed >= 0;
  const ratio = ready ? 1 : measured ? Math.min(.99, counts.completed / counts.total) : null;
  const retrying = state?.retryAccepted || state?.retryOutcomeUnknown || state?.phase === 'retrying_canonical';
  const status = state?.canonicalStatus;
  const failed = !retrying && status === 'failed';
  const canRetry = !ready && !retrying && !state?.unavailable
    && (failed || state?.retryUnresolved || (status === 'pending' && !state?.canonicalError));
  let label = 'Đang phân tích đề';
  if (ready) label = 'Đề đã sẵn sàng';
  else if (state?.unavailable) label = 'Không thể truy cập đề này';
  else if (retrying) label = 'Đang kiểm tra yêu cầu thử lại';
  else if (state?.retryUnresolved) label = 'Chưa xác định được kết quả thử lại';
  else if (state?.canonicalError && !failed) label = 'Đang kết nối lại…';
  else if (failed) label = state.canonicalFailureCode === 'API_SERVICE_UNAVAILABLE'
    ? 'Dịch vụ AI tạm thời gián đoạn' : 'Chưa hoàn tất phân tích đề';
  else if (measured && counts.completed >= counts.total) label = 'Đang hoàn tất phân tích';
  else if (status === 'pending') label = 'Đang chờ phân tích đề';

  return (
    <section className="s04-preparation" data-state={ready ? 'ready' : failed ? 'failed' : 'waiting'}>
      <div className="s04-status-line" role="status" aria-atomic="true">
        {ready && <CheckCircle2 size={19} aria-hidden="true" />}
        <strong>{label}</strong>
        {!ready && measured && <span>{Math.min(counts.completed, counts.total)}/{counts.total} câu</span>}
      </div>
      <div role="progressbar" aria-label="Phân tích đề gốc"
        aria-valuenow={ratio === null ? undefined : Math.floor(ratio * 100)}
        className="s04-meter">
        <span style={{ transform: `scaleX(${ratio ?? 0})` }} />
      </div>
      <p id="s04-wait-hint">
        {ready ? 'Bạn có thể xem lại cấu hình và tạo đề.'
          : failed || state?.unavailable ? 'Cần phân tích xong đề gốc trước khi tạo mã.'
          : 'Bạn có thể chỉnh cấu hình trong lúc chờ.'}
      </p>
      <div className="s04-progress-actions">
        {onBack && <button type="button" disabled={locked} onClick={onBack} title="Về Tổng quan">
          <ArrowLeft size={16} aria-hidden="true" />{ready ? 'Tổng quan' : 'Làm việc khác'}
        </button>}
        {canRetry && <button type="button" disabled={state.phase !== 'idle'} onClick={state.retry}>
          <RefreshCw size={15} aria-hidden="true" />Thử lại
        </button>}
      </div>
    </section>
  );
}
