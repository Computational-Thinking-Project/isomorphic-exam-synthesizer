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
          <h2 id="s04-confirm-title">Tạo {summary.n} mã đề?</h2>
          <div id="s04-confirm-summary" className="s04-confirm-summary">
            <strong>{fileName}</strong>
            <dl>
              <div><dt>Mã đề</dt><dd>{summary.codes.join(', ')}</dd></div>
              <div><dt>Số câu mỗi mã</dt><dd>{summary.questions}</dd></div>
              <div><dt>Tổng số câu</dt><dd>{summary.total}</dd></div>
            </dl>
            <p>{isShuffleOnly ? 'Giữ nguyên nội dung đề gốc' : 'AI tạo câu hỏi tương tự'}</p>
            <p>{shuffleQuestions ? 'Xáo trộn giữa các mã đề' : 'Giữ nguyên thứ tự đề gốc'}</p>
          </div>
          <div className="s04-modal-actions">
            <button
              ref={cancelRef}
              type="button"
              className="s04-cancel"
              disabled={isBusy}
              onClick={handleCancel}
            >
              Quay lại
            </button>
            <button
              type="button"
              className="atelier-btn-cobalt s04-primary button-primary"
              disabled={isBusy}
              onClick={handleConfirm}
            >
              <span>{isBusy ? 'Đang khởi tạo...' : isShuffleOnly ? 'Tạo bản sao' : `Tạo ${summary.n} mã đề`}</span>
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
