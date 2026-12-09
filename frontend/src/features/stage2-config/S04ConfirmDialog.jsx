import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import { containS04Dialog } from './s04ModalFocus.js';

export default function S04ConfirmDialog({
  summary,
  fileName,
  isShuffleOnly = false,
  shuffleQuestions = false,
  restoreTarget,
  isSubmitting = false,
  onCancel,
  onConfirm,
}) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const submittedRef = useRef(false);
  const [pending, setPending] = useState(false);

  const isBusy = pending || isSubmitting;

  useLayoutEffect(
    () =>
      containS04Dialog(dialogRef.current, cancelRef.current, restoreTarget, () => {
        if (!submittedRef.current && !isBusy) {
          onCancel?.();
        }
      }),
    [restoreTarget, onCancel, isBusy]
  );

  const handleCancel = () => {
    if (submittedRef.current || isBusy) return;
    onCancel?.();
  };

  const handleConfirm = () => {
    if (submittedRef.current || isBusy) return;
    submittedRef.current = true;
    setPending(true);
    onConfirm?.(summary.n);
  };

  const portalTarget = typeof document === 'undefined' ? null : document.body;
  return portalTarget ? createPortal(
    <div
      className="s04-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="s04-confirm-title"
        aria-describedby="s04-confirm-summary"
        tabIndex={-1}
        className="s04-modal-outer flow-modal"
      >
        <div className="s04-modal-inner">
          <span className="s04-confirm-label">Xác nhận trước khi tạo mã đề</span>
          <h2 id="s04-confirm-title">Bắt đầu tạo {summary.n} mã đề Đại số?</h2>
          <ul id="s04-confirm-summary" className="s04-confirm-summary">
            <li>
              Tài liệu nguồn: <strong>{fileName}</strong> ({summary.questions} câu)
            </li>
            <li>
              Mã đề sẽ tạo: {summary.codes.map((code) => `Mã đề ${code}`).join(', ')}{' '}
              {isShuffleOnly
                ? '(chỉ xáo trộn, không dùng AI)'
                : `(tổng ${summary.total} câu biến thể)`}
            </li>
            <li>
              {isShuffleOnly
                ? 'Tiếp theo, hệ thống tạo bản sao theo số mã đã chọn để kiểm tra trước khi xuất.'
                : 'Tiếp theo, theo dõi tiến trình và duyệt các câu biến thể.'}
            </li>
            <li>
              Thứ tự câu hỏi: {shuffleQuestions ? 'Xáo trộn giữa các mã đề' : 'Giữ nguyên thứ tự đề gốc'}.
            </li>
            <li>Tạo lượt mới sẽ thay bản nháp và các dấu duyệt, dấu rà hiện tại.</li>
          </ul>
          <div className="s04-modal-actions">
            <button
              ref={cancelRef}
              type="button"
              className="s04-cancel"
              disabled={isBusy}
              onClick={handleCancel}
            >
              Điều chỉnh lại
            </button>
            <button
              type="button"
              className="atelier-btn-cobalt s04-primary button-primary"
              disabled={isBusy}
              onClick={handleConfirm}
            >
              <span>{isBusy ? 'Đang khởi tạo...' : isShuffleOnly ? 'Tạo bản sao' : 'Bắt đầu sinh đề'}</span>
              <span className="s04-arrow">
                <ArrowRight size={16} strokeWidth={2} />
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    portalTarget
  ) : null;
}
