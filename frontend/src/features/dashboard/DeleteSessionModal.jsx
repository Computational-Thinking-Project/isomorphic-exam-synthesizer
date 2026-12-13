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
          <h2 id="delete-draft-title" className="text-xl font-bold text-[#1d1813]">{phase === 'confirm' ? 'Xóa bộ đề nháp?' : 'Kết quả xóa bộ đề'}</h2>
          <p id="delete-draft-description" className="text-sm text-[#5b5145]">
            <strong className="block mb-2 text-[#33271d]">{name}</strong>
            {phase === 'confirm' && 'Bộ đề và dữ liệu liên quan sẽ bị xóa vĩnh viễn. Bạn không thể hoàn tác.'}
          </p>
          {error && <p role="alert" className="rounded-xl border border-[#a32b32]/25 bg-[#fff1f2] p-3 text-sm text-[#a32b32]">{error}</p>}
          {busy && <p role="status" className="text-sm text-[#5b5145]">Đang xử lý yêu cầu xóa…</p>}
          <div className="flex flex-wrap justify-end gap-3 border-t border-[rgba(140,88,40,0.22)] pt-4">
            <button type="button" className="create-modal-cancel" disabled={disabled} onClick={onClose}>
              {phase === 'confirm' ? 'Hủy' : 'Đóng'}
            </button>
            {phase === 'confirm' && <button type="button" className="rounded-full border border-[#a32b32]/30 bg-[#a32b32] px-4 py-2 text-sm font-semibold text-[#fbf7ee] hover:bg-[#872228] disabled:opacity-50 transition-colors"
              disabled={disabled} onClick={onConfirm}>Xóa bộ đề</button>}
            {phase === 'uncertain' && <button type="button" className="library-secondary"
              disabled={disabled} onClick={onCheck}>Kiểm tra lại</button>}
          </div>
        </div>
      </div>
    </div>
  );
  return portalTarget ? createPortal(modalNode, portalTarget) : modalNode;
}
