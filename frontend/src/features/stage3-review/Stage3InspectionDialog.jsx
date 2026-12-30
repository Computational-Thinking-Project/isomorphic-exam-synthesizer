import { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, Loader2, RefreshCw, RotateCcw, X } from 'lucide-react';
import { displayKey } from '../../services/questionTypes.js';
import { ReviewQuestionContent, ReviewSolution } from './Stage3Comparison.jsx';
import { getVariantWarningFlags, optionReviewWarning } from './stage3ReviewPresentation.js';
const reasons = {
  INCORRECT_ANSWER: 'Đáp án sai / không có đáp án đúng',
  MULTIPLE_CORRECT_ANSWERS: 'Nhiều đáp án đúng / phương án trùng',
  INVALID_QUESTION: 'Nội dung đề bài sai',
  INCORRECT_SOLUTION: 'Lời giải không chính xác',
  ISOMORPHISM_MISMATCH: 'Không đúng dạng toán gốc (lệch đẳng cấu)',
  DIFFICULTY_MISMATCH: 'Mức độ khó không tương đương',
};

export default function Stage3InspectionDialog({ selection, questionName, boundReasons, versionLabel, message, readOnly, approved, onUnapprove, initialConfirmation = null,
  busy, rejectBusy, canRevert, canRegenerate, onClose, onApprove, onRegenerate, onRevert, onNext }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const mounted = useRef(false);
  const confirmingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(initialConfirmation);
  const [selectedReasons, setSelectedReasons] = useState([]);
  const { variant, qNo } = selection;
  const candidateId = variant.candidate_id || variant.id || variant.question_id;
  const { hasWarning } = getVariantWarningFlags(variant);
  const warning = hasWarning
    ? ([optionReviewWarning(variant), variant.warning_message, variant.validation_report?.warning, variant.validation_report?.message]
        .find(value => typeof value === 'string' && value.trim())
        || 'Có cảnh báo kiểm định; vui lòng kiểm tra đáp án và lời giải.')
    : null;
  useEffect(() => {
    mounted.current = true;
    const node = dialog.current;
    const opener = document.activeElement;
    if (node.showModal) node.showModal();
    else node.setAttribute('open', ''); // DOM test harness; browsers use the native top layer.
    heading.current?.focus();
    return () => {
      mounted.current = false;
      if (node.close) node.close();
      opener?.focus?.();
    };
  }, []);
  useEffect(() => { heading.current?.focus(); }, [confirmation, candidateId]);
  const isBusy = Boolean(busy) || submitting;
  const close = () => { if (!isBusy) onClose(); };
  const confirm = async () => {
    if (isBusy || confirmingRef.current) return;
    confirmingRef.current = true;
    setSubmitting(true);
    try {
      await (confirmation === 'revert' ? onRevert() : onRegenerate(selectedReasons));
      if (mounted.current) setConfirmation(null);
    } finally {
      confirmingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };
  const keyDown = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key !== 'Tab') return;
    // Markdown solutions can contain links, including in a read-only dialog with no footer actions.
    const focusable = Array.from(dialog.current.querySelectorAll('button, input, a[href], [tabindex]'))
      .filter(element => !element.disabled && Number(element.getAttribute('tabindex') ?? 0) >= 0);
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (!first) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  const activeReasons = boundReasons || selectedReasons;
  const name = questionName ?? `Câu ${qNo}`;
  const dialogMode = confirmation ? 'confirm' : 'inspect';
  return (
    <dialog ref={dialog} role="dialog" aria-modal="true" aria-labelledby="stage3-inspection-title"
      id={`solution-${selection.versionIndex}-${qNo}`} className="stage3-inspection"
      data-dialog-mode={dialogMode} aria-busy={isBusy}
      onKeyDown={keyDown} onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <header className="stage3-inspection-header">
        <div className="stage3-inspection-heading">
          <div className="stage3-inspection-meta">
            <span className="stage3-inspection-pill">{name}</span>
            <span className="stage3-inspection-pill stage3-inspection-pill-code">{versionLabel}</span>
          </div>
          <h2 id="stage3-inspection-title" ref={heading} tabIndex={-1}>
            {confirmation ? (confirmation === 'revert' ? 'Xác nhận khôi phục đề gốc' : 'Xác nhận tạo lại') : 'Kiểm tra đáp án'}
          </h2>
        </div>
        <button type="button" className="stage3-inspection-close" aria-label="Đóng kiểm tra đáp án" disabled={isBusy} onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="stage3-inspection-body">
        {message && (
          <p role={message.type === 'error' ? 'alert' : 'status'}
            className={`stage3-dialog-callout ${message.type === 'error' ? 'stage3-dialog-callout-error' : 'stage3-dialog-callout-info'}`}>
            {message.type === 'error' ? <AlertCircle size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
            <span>{message.text}</span>
          </p>
        )}
        {warning && (
          <p role="status" className="stage3-dialog-callout stage3-dialog-callout-warn">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{warning}</span>
          </p>
        )}
        {confirmation ? (
          <div className="stage3-confirm-scope">
            <span className="stage3-confirm-scope-icon" aria-hidden="true">
              {confirmation === 'revert' ? <RotateCcw size={18} /> : <RefreshCw size={18} />}
            </span>
            <p>Thao tác chỉ áp dụng {name} / {versionLabel}. Kết quả mới phải được kiểm tra và duyệt lại; các cặp khác được giữ nguyên.</p>
          </div>
        ) : (
          <div className="stage3-inspection-columns">
            <section className="stage3-inspection-card" aria-label="Biến thể đang xem">
              <h3>Biến thể / {name}</h3>
              <ReviewQuestionContent question={variant} />
            </section>
            <section className="stage3-inspection-card" aria-label="Đáp án và lời giải">
              <h3>Đáp án và lời giải</h3>
              <p className="stage3-answer-pill">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Đáp án đúng: {displayKey(variant.correct_key) || variant.answer || 'Chưa có đáp án'}</span>
              </p>
              <ReviewSolution question={variant} />
            </section>
          </div>
        )}
        {confirmation === 'regenerate' && (
          <fieldset className="stage3-reason-fieldset" disabled={isBusy || Boolean(boundReasons)}>
            <legend className="stage3-reason-legend">
              Lý do tạo lại{' '}
              <span className="stage3-reason-hint">
                (tùy chọn{activeReasons.length > 0 ? ` — đã chọn ${activeReasons.length}` : ''})
              </span>
            </legend>
            <div className="stage3-reason-grid">
              {Object.entries(reasons).map(([code, label]) => {
                const isChecked = activeReasons.includes(code);
                return (
                  <label key={code} className="stage3-reason-option" data-checked={isChecked ? 'true' : 'false'}>
                    <input type="checkbox" checked={isChecked}
                      onChange={event => setSelectedReasons(event.target.checked
                        ? [...selectedReasons, code].sort() : selectedReasons.filter(value => value !== code))} />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {readOnly && <p className="stage3-dialog-callout stage3-dialog-callout-info">Chỉ xem: phiên hiện không cho phép thay đổi nội dung hoặc duyệt câu.</p>}
      </div>
      <footer className="stage3-inspection-actions">
        {!readOnly && (confirmation ? <div className="stage3-primary-actions">
          <button type="button" className="stage3-dialog-secondary" disabled={isBusy} onClick={() => setConfirmation(null)}>
            Hủy {confirmation === 'revert' ? 'khôi phục' : 'tạo lại'}
          </button>
          <button type="button" className="stage3-dialog-primary" data-review-confirm
            disabled={isBusy || (confirmation === 'regenerate' && !canRegenerate)} onClick={() => void confirm()}>
            {isBusy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              : confirmation === 'revert' ? <RotateCcw size={15} aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
            <span>{isBusy ? 'Đang xử lý…' : confirmation === 'revert' ? 'Khôi phục đúng cặp' : 'Tạo lại đúng cặp'}</span>
          </button>
        </div> : <>
          {canRevert && (
            <button type="button" className="stage3-revert" data-review-revert disabled={isBusy} onClick={() => setConfirmation('revert')}>
              <RotateCcw size={14} aria-hidden="true" />
              <span>Khôi phục đề gốc</span>
            </button>
          )}
          <div className="stage3-primary-actions">
            {canRegenerate && (
              <button type="button" className="stage3-dialog-secondary" data-review-regenerate disabled={isBusy || rejectBusy || !candidateId} onClick={() => setConfirmation('regenerate')}>
                <RefreshCw size={14} aria-hidden="true" />
                <span>Tạo lại</span>
              </button>
            )}
            <button type="button" className={`stage3-dialog-primary${approved ? ' is-approved' : ''}`} data-review-approve aria-pressed={approved}
              title={approved && onUnapprove ? 'Bấm lần nữa để bỏ duyệt' : undefined}
              disabled={isBusy || !candidateId || (approved && !onUnapprove)}
              onClick={() => void (approved ? onUnapprove() : onApprove())}>
              {approved ? <CheckCircle2 size={15} aria-hidden="true" /> : isBusy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={15} aria-hidden="true" />}
              <span>{approved ? 'Đã duyệt' : isBusy ? 'Đang xử lý…' : 'Duyệt biến thể'}</span>
            </button>
            {approved && (
              <button type="button" className="stage3-dialog-secondary" onClick={onNext} disabled={isBusy}>
                <span>Đến câu chưa duyệt tiếp theo</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </>)}
      </footer>
    </dialog>
  );
}
