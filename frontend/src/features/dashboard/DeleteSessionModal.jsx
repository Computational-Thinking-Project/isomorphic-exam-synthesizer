import './dashboardDialog.css';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import useDialogFocus from '../../hooks/useDialogFocus.js';

export default function DeleteSessionModal({ session, phase, error, isSigningOut, onClose, onConfirm, onCheck }) {
  const busy = phase === 'submitting';
  const disabled = busy || isSigningOut;
  const dialogRef = useDialogFocus(Boolean(session), disabled, onClose);
  useEffect(() => {
    if (busy) dialogRef.current?.focus();
  }, [busy, dialogRef]);
  if (!session) return null;

  const name = session.display_name?.trim() || session.title?.trim() || 'Đề chưa đặt tên';
  const portalTarget = typeof document !== 'undefined' && document.body ? document.body : null;
  const modalNode = (
    <div className="paper-ui dashboard-dialog">
      <div className="dashboard-panel">
        <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="delete-draft-title"
          aria-describedby="delete-draft-description" tabIndex={-1}
          className="dashboard-content space-y-4">
          <h2 id="delete-draft-title" className="text-xl font-bold text-[var(--atelier-ink-strong)]">{phase === 'confirm' ? 'Xóa bộ đề nháp?' : 'Kết quả xóa bộ đề'}</h2>
          <p id="delete-draft-description" className="text-sm text-[var(--atelier-ink-muted)]">
            <strong className="mb-2 block text-[var(--atelier-ink)]">{name}</strong>
            {phase === 'confirm' && 'Bộ đề và dữ liệu liên quan sẽ bị xóa vĩnh viễn. Bạn không thể hoàn tác.'}
          </p>
          {error && <p role="alert" className="atelier-inset atelier-inset--danger rounded-[12px] p-3 text-sm">{error}</p>}
          {busy && <p role="status" className="text-sm text-[var(--atelier-ink-muted)]">Đang xử lý yêu cầu xóa…</p>}
          <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--atelier-seam)] pt-4">
            <button type="button" className="atelier-btn atelier-btn--ghost" disabled={disabled} onClick={onClose}>
              {phase === 'confirm' ? 'Hủy' : 'Đóng'}
            </button>
            {phase === 'confirm' && <button type="button" className="atelier-btn atelier-btn--danger"
              disabled={disabled} onClick={onConfirm}>Xóa bộ đề</button>}
            {phase === 'uncertain' && <button type="button" className="atelier-btn atelier-btn--secondary"
              disabled={disabled} onClick={onCheck}>Kiểm tra lại</button>}
          </div>
        </div>
      </div>
    </div>
  );
  return portalTarget ? createPortal(modalNode, portalTarget) : modalNode;
}
