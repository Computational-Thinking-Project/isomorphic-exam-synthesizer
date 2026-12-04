import { ArrowRight, Copy, Loader2, Trash2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import DraftNameEditor from './DraftNameEditor.jsx';

const labels = {
  draft: 'Đang chuẩn bị', blueprinted: 'Đã xác nhận đề gốc', configured: 'Đã cấu hình sinh đề',
  generating: 'Đang sinh đề', partial_generated: 'Đã sinh một phần', generated: 'Đã sinh đề',
  reviewed: 'Đã duyệt các câu', approved: 'Đã chốt', exported: 'Đã xuất', failed: 'Sinh đề gặp lỗi',
};

function formatCreatedAt(value) {
  if (!value) return 'Chưa có ngày tạo';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa có ngày tạo' : date.toLocaleDateString('vi-VN');
}

const idleRename = { phase: 'idle' };
const getIdleRename = () => idleRename;
const noopSubscribe = () => () => {};

export function canDeleteSession(session) {
  return !['approved', 'exported'].includes(session.status) && !session.approved_at;
}

export default function DashboardSessionCard({ session, onOpen, onClone, onDelete, deleting, openingSessionId = null, draftsOnly = false, onRefresh, renameController }) {
  const name = draftsOnly ? session.display_name : session.title;
  const isReadOnly = ['approved', 'exported'].includes(session.status);
  const isOpening = openingSessionId === session.id;
  const rename = useSyncExternalStore(renameController?.subscribe ?? noopSubscribe, renameController?.getSnapshot ?? getIdleRename);
  const label = Object.hasOwn(labels, session.status) ? labels[session.status] : 'Chưa xác định';
  const action = isReadOnly ? 'Mở bộ đề' : ['partial_generated', 'generated'].includes(session.status) ? 'Tiếp tục duyệt' : 'Tiếp tục';
  return <article className="library-folio" data-status={session.status}>
    <div className="library-folio-copy">
      <h2><button type="button" className="library-title" title={name || 'Đề chưa đặt tên'}
        disabled={!onOpen || deleting || openingSessionId !== null} onClick={(event) => onOpen(session, event)}>{name || 'Đề chưa đặt tên'}</button></h2>
      {draftsOnly && <fieldset disabled={deleting}><DraftNameEditor session={session} onRefresh={onRefresh} controller={renameController} /></fieldset>}
      <div className="library-metadata">
        <span className="library-status"><span aria-hidden="true" />{label}</span>
        <time dateTime={session.created_at}>{formatCreatedAt(session.created_at)}</time>
        {isReadOnly && <span>Chỉ xem</span>}
      </div>
    </div>
    <div className="library-row-actions">
      <button type="button" className="library-open" disabled={!onOpen || deleting || openingSessionId !== null} onClick={(event) => onOpen(session, event)}>
        {isOpening ? <><Loader2 size={15} aria-hidden="true" /><span>Đang mở…</span></> : <><span>{action}</span><ArrowRight size={15} aria-hidden="true" /></>}
      </button>
      <button type="button" className="library-copy" aria-label={`Nhân bản ${session.title || 'đề chưa đặt tên'}`} title="Nhân bản phiên này"
        disabled={!onClone || deleting} onClick={() => onClone(session)}><Copy size={16} aria-hidden="true" /></button>
      {onDelete && canDeleteSession(session) && <button type="button" className="library-copy library-delete"
        aria-label={`Xóa ${session.display_name || session.title || 'đề chưa đặt tên'}`} title="Xóa đề nháp"
        disabled={deleting || session.status === 'generating' || rename.phase !== 'idle'}
        onClick={() => onDelete(session)}><Trash2 size={16} aria-hidden="true" /></button>}
    </div>
  </article>;
}
