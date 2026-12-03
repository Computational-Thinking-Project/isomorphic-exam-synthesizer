import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { PAPER_EASE } from '../styles/motionTokens.js';
import { containS04Dialog } from './s04ModalFocus.js';

export default function S04ConfirmDialog({ summary, fileName, restoreTarget, onCancel, onConfirm }) {
  const dialogRef = useRef(null), cancelRef = useRef(null), submitted = useRef(false);
  const [pending, setPending] = useState(false);
  const reduced = useReducedMotion();
  useLayoutEffect(() => containS04Dialog(dialogRef.current, cancelRef.current, restoreTarget, onCancel),
    [restoreTarget, onCancel]);
  if (typeof document === 'undefined') return null;
  return createPortal(<motion.div className="s04-modal-backdrop"
    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
    transition={{ duration: reduced ? 0 : .2 }}
    onClick={event => { if (event.target === event.currentTarget && !submitted.current) onCancel(); }}>
    <motion.div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="s04-confirm-title"
      aria-describedby="s04-confirm-summary" tabIndex={-1} className="s04-modal-outer"
      initial={{ opacity: 0, y: reduced ? 0 : 12 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .24, ease: PAPER_EASE }}>
      <div className="s04-modal-inner">
        <span className="s04-confirm-label">Xác nhận trước khi sinh đề</span>
        <h2 id="s04-confirm-title">Bắt đầu tạo {summary.n} mã đề Đại số?</h2>
        <ul id="s04-confirm-summary" className="s04-confirm-summary">
          <li>Tài liệu nguồn: <strong>{fileName}</strong> ({summary.questions} câu)</li>
          <li>Mã sinh mới: {summary.codes.map(code => `Mã đề ${code}`).join(', ')} (tổng {summary.total} câu biến thể)</li>
          <li>Tiếp theo, theo dõi tiến trình và duyệt các câu biến thể.</li>
        </ul>
        <div className="s04-modal-actions">
          <button ref={cancelRef} type="button" className="s04-cancel" disabled={pending} onClick={onCancel}>Điều chỉnh lại</button>
          <button type="button" className="atelier-btn-cobalt s04-primary" disabled={pending} onClick={() => {
            if (submitted.current) return;
            submitted.current = true;
            setPending(true);
            onConfirm(summary.n);
          }}>
            <span>Bắt đầu sinh đề</span><span className="s04-arrow"><ArrowRight size={16} strokeWidth={2} /></span>
          </button>
        </div>
      </div>
    </motion.div>
  </motion.div>, document.body);
}
