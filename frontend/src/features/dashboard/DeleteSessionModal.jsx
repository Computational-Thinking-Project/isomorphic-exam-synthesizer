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
    <div className="paper-ui fixed inset-0 z-[100] flex items-center justify-center bg-[#1d1813]/42 p-4 backdrop-blur-[3px]">
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-lg rounded-[24px] border border-[#1d1813]/12 bg-[#efe8d9] p-1.5 shadow-[0_28px_68px_rgba(29,24,19,0.24)]">
        <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="delete-draft-title"
          aria-describedby="delete-draft-description" tabIndex={-1}
          className="max-h-[calc(100dvh-2.75rem)] w-full space-y-4 overflow-y-auto break-words rounded-[18px] border border-[#3d291a]/10 bg-[#fbf7ee] p-6 text-[#1d1813]">
          <h2 id="delete-draft-title" className="text-xl font-bold text-[#1d1813]">Xóa đề nháp</h2>
          <p id="delete-draft-description" className="text-sm text-[#5b5145]">Phiên “{name}” và dữ liệu liên quan sẽ bị xóa vĩnh viễn.</p>
          {error && <p role="alert" className="rounded-xl border border-[#a32b32]/25 bg-[#fff1f2] p-3 text-sm text-[#a32b32]">{error}</p>}
          {busy && <p role="status" className="text-sm text-[#5b5145]">Đang xử lý yêu cầu xóa…</p>}
          <div className="flex flex-wrap justify-end gap-3 border-t border-[rgba(140,88,40,0.22)] pt-4">
            <button type="button" className="library-secondary" disabled={disabled} onClick={onClose}>
              {phase === 'confirm' ? 'Hủy' : 'Đóng'}
            </button>
            {phase === 'confirm' && <button type="button" className="rounded-full border border-[#a32b32]/30 bg-[#a32b32] px-4 py-2 text-sm font-semibold text-[#fbf7ee] hover:bg-[#872228] disabled:opacity-50 transition-colors"
              disabled={disabled} onClick={onConfirm}>Xóa đề nháp</button>}
            {phase === 'uncertain' && <button type="button" className="library-secondary"
              disabled={disabled} onClick={onCheck}>Kiểm tra lại</button>}
          </div>
        </div>
      </div>
    </div>
  );
  return portalTarget ? createPortal(modalNode, portalTarget) : modalNode;
}
