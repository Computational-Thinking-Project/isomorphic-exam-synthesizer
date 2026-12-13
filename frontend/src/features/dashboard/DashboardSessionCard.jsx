import useDisclosure from './useDisclosure.js';
import { ArrowRight, CheckCircle2, Copy, Ellipsis, Loader2, Pencil, Trash2 } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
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

export default function DashboardSessionCard({
  session,
  onOpen,
  onClone,
  onDelete,
  deleting,
  openingSessionId = null,
  onRefresh,
  renameController,
  blueprintProgress = null,
}) {
  const menu = useDisclosure();
  const [editing, setEditing] = useState(false);
  const name = session.display_name ?? session.title;
  const isCompleted = Boolean(session.isCompleted) || ['approved', 'exported'].includes(session.status);
  const isOpening = openingSessionId === session.id;
  const rename = useSyncExternalStore(renameController?.subscribe ?? noopSubscribe, renameController?.getSnapshot ?? getIdleRename);
  const isBlueprinted = session.status === 'blueprinted';
  const prepReady = isBlueprinted && Boolean(session.source_ready || blueprintProgress?.ready);
  const isPreparing = isBlueprinted && !prepReady;
  const prepStatus = blueprintProgress?.canonical_status ?? null;
  const totalQuestions = Number.isInteger(blueprintProgress?.total_questions)
    ? blueprintProgress.total_questions
    : (Number.isInteger(session.question_count) ? session.question_count : session.blueprint_summary?.total_questions ?? null);
  const completedQuestions = Number.isInteger(blueprintProgress?.completed_count)
    ? Math.min(blueprintProgress.completed_count, totalQuestions || blueprintProgress.completed_count)
    : null;
  const hasMeasuredPrep = isPreparing && Number.isInteger(completedQuestions) && Number.isInteger(totalQuestions) && totalQuestions > 0;
  const prepRatio = hasMeasuredPrep ? Math.min(0.96, completedQuestions / totalQuestions) : 0;

  const stage = isBlueprinted ? (prepReady ? 'configured' : 'draft') : session.status;
  const [step, defaultLabel] = Object.hasOwn(stages, stage) ? stages[stage] : [0, 'Chưa xác định'];
  const label = prepReady
    ? (totalQuestions > 0 ? `Đã phân tích ${totalQuestions} câu` : 'Đã phân tích đề')
    : isPreparing
      ? (prepStatus === 'failed' ? 'Chưa phân tích được đề' : 'Đang phân tích đề')
      : defaultLabel;
  const actionLabel = isPreparing ? 'Xem tiến độ' : prepReady ? 'Tiếp tục cấu hình' : (isCompleted ? 'Xem bộ đề' : 'Tiếp tục');
  const date = session.updated_at;
  const titleButton = <h2><button type="button" className="library-title" title={name || 'Đề chưa đặt tên'}
    disabled={!onOpen || deleting || openingSessionId !== null} onClick={(event) => onOpen(session, event)}>{name || 'Đề chưa đặt tên'}</button></h2>;
  return <article className="library-folio" data-status={session.status} data-prep-ready={prepReady ? 'true' : undefined}>
    <div className="library-folio-copy">
      {renameController && !isCompleted ? (
        <fieldset disabled={deleting} className="library-rename-slot">
          <DraftNameEditor key={String(editing)} editing={editing} onEditingChange={setEditing} session={session} onRefresh={onRefresh} controller={renameController}>
            {titleButton}
          </DraftNameEditor>
        </fieldset>
      ) : titleButton}
      <div className="library-metadata">
        <span className={`library-status${prepReady ? ' is-prep-ready' : ''}`}>{prepReady ? (
          <CheckCircle2 size={14} className="library-prep-check" aria-hidden="true" />
        ) : step > 0 && (
          <span className="library-steps" role="img" aria-label={`Bước ${step}/4`}>
            {[1, 2, 3, 4].map((n) => <i key={n} data-filled={n <= step} />)}
          </span>
        )}{label}</span>
        <time dateTime={date} title="Cập nhật lần cuối">{formatUpdatedAt(date)}</time>
      </div>
      {isPreparing && (
        <div className="library-prep-meter" data-prep-state={prepStatus === 'failed' ? 'failed' : 'preparing'}>
          <div
            className={`library-prep-track${!hasMeasuredPrep && prepStatus !== 'failed' ? ' is-indeterminate' : ''}`}
            aria-hidden="true"
          >
            <span
              className={`library-prep-fill${prepStatus === 'failed' ? ' is-failed' : ''}`}
              style={{ transform: `scaleX(${prepRatio})` }}
            />
          </div>
          {hasMeasuredPrep && (
            <span className="library-prep-count">{`${completedQuestions}/${totalQuestions} câu`}</span>
          )}
        </div>
      )}
    </div>
    <div className="library-row-actions">
      <button type="button" className="library-open" disabled={!onOpen || deleting || openingSessionId !== null} onClick={(event) => onOpen(session, event)}>
        {isOpening ? <><Loader2 size={15} aria-hidden="true" /><span>Đang mở…</span></> : <><span>{actionLabel}</span><ArrowRight size={15} aria-hidden="true" /></>}
      </button>
      {!isCompleted && !editing && rename.phase === 'idle' && (onClone || onDelete || renameController) && (
        <div className="library-options">
          <button ref={menu.trigger} type="button" className="library-copy" aria-label={`Thao tác với ${name}`}
            aria-expanded={menu.open} disabled={deleting} onClick={menu.toggle}>
            <Ellipsis size={20} aria-hidden="true" />
          </button>
          <div ref={menu.panel} className="library-options-panel" aria-hidden={!menu.open} inert={menu.open ? undefined : ''}>
            {renameController && <button type="button" aria-label={`Đổi tên quản lý ${name}`}
              onClick={() => { menu.close(); setEditing(true); }}><Pencil size={16} />Đổi tên</button>}
            {onClone && <button type="button" aria-label={`Nhân bản ${name}`}
              onClick={() => { menu.close(); onClone(session); }}><Copy size={16} />Nhân bản</button>}
            {onDelete && canDeleteSession(session) && <button type="button" className="library-delete"
              aria-label={`Xóa ${name || 'đề chưa đặt tên'}`} disabled={session.status === 'generating'}
              onClick={() => { menu.close(); onDelete(session); }}><Trash2 size={16} />Xóa bộ đề</button>}
          </div>
        </div>
      )}
    </div>
  </article>;
}
