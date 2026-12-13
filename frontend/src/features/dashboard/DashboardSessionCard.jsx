import { ArrowRight, Copy, Loader2, Trash2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import DraftNameEditor from './DraftNameEditor.jsx';

const stages = {
  draft: [1, 'Nhập đề gốc'],
  configured: [2, 'Cấu hình đề'],
  generating: [2, 'Đang sinh đề'],
  failed: [2, 'Sinh đề thất bại'],
  partial_generated: [3, 'Cần bổ sung câu hỏi'],
  generated: [3, 'Kiểm duyệt'],
  reviewed: [4, 'Chờ phê duyệt'],
  approved: [4, 'Đã hoàn thành'],
  exported: [4, 'Đã xuất bản'],
};

function formatUpdatedAt(value) {
  if (!value) return 'Chưa có thời gian cập nhật';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa có thời gian cập nhật' : date.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

const idleRename = { phase: 'idle' };
const getIdleRename = () => idleRename;
const noopSubscribe = () => () => {};

export function canDeleteSession(session) {
  return !['approved', 'exported'].includes(session.status) && !session.approved_at;
}

export default function DashboardSessionCard({ session, onOpen, onClone, onDelete, deleting, openingSessionId = null, onRefresh, renameController }) {
  const name = session.display_name ?? session.title;
  const isCompleted = Boolean(session.isCompleted) || ['approved', 'exported'].includes(session.status);
  const isOpening = openingSessionId === session.id;
  const rename = useSyncExternalStore(renameController?.subscribe ?? noopSubscribe, renameController?.getSnapshot ?? getIdleRename);
  const stage = session.status === 'blueprinted' ? (session.source_ready ? 'configured' : 'draft') : session.status;
  const [step, label] = Object.hasOwn(stages, stage) ? stages[stage] : [0, 'Chưa xác định'];
  const date = session.updated_at;
  const titleButton = <h2><button type="button" className="library-title" title={name || 'Đề chưa đặt tên'}
    disabled={!onOpen || deleting || openingSessionId !== null} onClick={(event) => onOpen(session, event)}>{name || 'Đề chưa đặt tên'}</button></h2>;
  return <article className="library-folio" data-status={session.status}>
    <div className="library-folio-copy">
      {renameController && !isCompleted ? (
        <fieldset disabled={deleting} className="library-rename-slot">
          <DraftNameEditor session={session} onRefresh={onRefresh} controller={renameController}>
            {titleButton}
          </DraftNameEditor>
        </fieldset>
      ) : titleButton}
      <div className="library-metadata">
        <span className="library-status">{step > 0 && (
          <span className="library-steps" role="img" aria-label={`Bước ${step}/4`}>
            {[1, 2, 3, 4].map((n) => <i key={n} data-filled={n <= step} />)}
          </span>
        )}{label}</span>
        <time dateTime={date} title="Cập nhật lần cuối">{formatUpdatedAt(date)}</time>
      </div>
    </div>
    <div className="library-row-actions">
      <button type="button" className="library-open" disabled={!onOpen || deleting || openingSessionId !== null} onClick={(event) => onOpen(session, event)}>
        {isOpening ? <><Loader2 size={15} aria-hidden="true" /><span>Đang mở…</span></> : <><span>{isCompleted ? 'Xem bộ đề' : 'Tiếp tục'}</span><ArrowRight size={15} aria-hidden="true" /></>}
      </button>
      {onClone && !isCompleted && <button type="button" className="library-copy" aria-label={`Nhân bản ${session.title || 'đề chưa đặt tên'}`} title="Nhân bản phiên này"
        disabled={deleting} onClick={() => onClone(session)}><Copy size={16} aria-hidden="true" /></button>}
      {onDelete && !isCompleted && canDeleteSession(session) && <button type="button" className="library-copy library-delete"
        aria-label={`Xóa ${session.display_name || session.title || 'đề chưa đặt tên'}`} title="Xóa đề nháp"
        disabled={deleting || session.status === 'generating' || rename.phase !== 'idle'}
        onClick={() => onDelete(session)}><Trash2 size={16} aria-hidden="true" /></button>}
    </div>
  </article>;
}
