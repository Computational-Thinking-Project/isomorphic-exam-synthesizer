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
  return createPortal(
    <div className="paper-ui fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/60 p-4 backdrop-blur-sm">
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="delete-draft-title"
        aria-describedby="delete-draft-description" tabIndex={-1}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg space-y-4 overflow-y-auto break-words rounded-2xl border border-line bg-surface p-6 shadow-2xl">
        <h2 id="delete-draft-title" className="text-xl font-bold text-strong">Xóa đề nháp</h2>
        <p id="delete-draft-description">Phiên “{name}” và dữ liệu liên quan sẽ bị xóa vĩnh viễn.</p>
        {error && <p role="alert" className="text-danger">{error}</p>}
        {busy && <p role="status">Đang xử lý yêu cầu xóa…</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="library-secondary" disabled={disabled} onClick={onClose}>
            {phase === 'confirm' ? 'Hủy' : 'Đóng'}
          </button>
          {phase === 'confirm' && <button type="button" className="library-secondary text-danger"
            disabled={disabled} onClick={onConfirm}>Xóa đề nháp</button>}
          {phase === 'uncertain' && <button type="button" className="library-secondary"
            disabled={disabled} onClick={onCheck}>Kiểm tra lại</button>}
        </div>
      </div>
    </div>, document.body,
  );
}
