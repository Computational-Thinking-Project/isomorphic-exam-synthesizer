import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { bezelSettleVariants, CTA_LAYOUT_TRANSITION } from '../styles/motionTokens.js';
import S04ConfirmDialog from './S04ConfirmDialog.jsx';
import { configSummary } from './s04ConfigModel.js';
import { useStageTransition } from '../stage/StageTransitionContext.jsx';
import '../styles/s04.css';

export default function S04Config({
  numVersions = 2, fileName = 'De_on_tap_Dai_so.docx', questionCount = 5,
  initialModalOpen = false, onSelectVersions, onBackToLibrary, onStartGeneration,
}) {
  const [confirmOpen, setConfirmOpen] = useState(initialModalOpen);
  const { configArrival, instant, settleConfigMotion } = useStageTransition();
  const reveal = instant ? { enter:{opacity:1},center:{opacity:1},exit:{opacity:0} }
    : configArrival ? { enter:{opacity:0,y:8,scale:1},center:{opacity:1,y:0,scale:1,
      transition:{delay:.12,duration:.28}},exit:{opacity:0,transition:{duration:.12}} } : bezelSettleVariants;
  const headingRef = useRef(null), triggerRef = useRef(null);
  const closeConfirm = useCallback(() => setConfirmOpen(false), []);
  const summary = configSummary(numVersions, questionCount);
  useLayoutEffect(() => {
    const heading = headingRef.current;
    if (!initialModalOpen && !document.hidden && !heading?.closest('[inert]')) heading?.focus({ preventScroll: true });
  }, [initialModalOpen]);

  return <section className="s04-screen" data-config-screen>
    <div className="s04-content">
      <motion.div variants={reveal} className="s04-tray" data-max-versions={summary.n === 4}>
        <div className="s04-inner">
          <div className="s04-sheet-header">
            <div className="s04-title-row">
              <h1 ref={headingRef} tabIndex={-1}>Tạo mã đề</h1>
              <div className="s04-source-pill">
                <span className="s04-source-dot" aria-hidden="true" />
                <span className="s04-source-name" title={fileName}>{fileName}</span>
                <span className="s04-source-count">{summary.questions} câu đã xác nhận</span>
              </div>
            </div>
            <p>Chọn số lượng mã đề cần tạo từ bộ nguồn gồm {summary.questions} câu Đại số.</p>
          </div>
          <div className="s04-divider" />
          <fieldset className="s04-selector">
            <legend>Số mã đề cần tạo (1 – 4 mã)</legend>
            <div className="s04-selector-row">
              <div className="s04-number-tile" aria-live="polite" aria-atomic="true">
                <span>Đã chọn</span><strong>{String(summary.n).padStart(2, '0')}</strong><small>{summary.range}</small>
              </div>
              <div className="s04-quick-select" onKeyDown={event => {
                if (event.key !== 'Home' && event.key !== 'End') return;
                event.preventDefault();
                const n = event.key === 'Home' ? 1 : 4;
                onSelectVersions(n);
                event.currentTarget.querySelectorAll('input')[n - 1]?.focus();
              }}>
                {[1, 2, 3, 4].map(n => <label key={n} className="s04-choice">
                  <input type="radio" name="s04-versions" value={n} checked={summary.n === n}
                    aria-label={`${n} mã đề, ${configSummary(n, summary.questions).range}`}
                    onChange={() => onSelectVersions(n)} />
                  <span className="s04-choice-body">
                    <span className="s04-choice-top"><strong>{n}</strong><span className="s04-radio-mark" aria-hidden="true" /></span>
                    <span className="s04-choice-meta"><span>mã đề</span><small>{configSummary(n, summary.questions).range}</small></span>
                  </span>
                </label>)}
              </div>
            </div>
            {summary.n === 4 && <p className="s04-max-note">Đã chọn mức tối đa 4 mã đề cho một lượt tạo.</p>}
          </fieldset>
          <div className="s04-workload">
            <div className="s04-workload-label"><span>Khối lượng sinh tự động</span><small>Tổng số câu biến thể dự kiến</small></div>
            <p><span>{summary.questions} câu gốc × {summary.n} mã đề =</span><strong>{summary.total} biến thể</strong></p>
          </div>
          <div className="s04-footer">
            <button type="button" className="s04-back" onClick={onBackToLibrary}>Quay về Thư viện đề</button>
            <motion.button ref={triggerRef} type="button" className="atelier-btn-cobalt s04-primary"
              layoutId={confirmOpen || configArrival ? undefined : 'atelier-cobalt-cta'} transition={CTA_LAYOUT_TRANSITION}
              onClick={() => { settleConfigMotion?.(); setConfirmOpen(true); }}>
              <span>Tạo {summary.n} mã đề</span><span className="s04-arrow"><ArrowRight size={16} strokeWidth={2} /></span>
            </motion.button>
          </div>
        </div>
      </motion.div>
    </div>
    <AnimatePresence>
      {confirmOpen && <S04ConfirmDialog summary={summary} fileName={fileName}
        restoreTarget={triggerRef.current ? triggerRef : headingRef} onCancel={closeConfirm}
        onConfirm={n => { setConfirmOpen(false); onStartGeneration(n); }} />}
    </AnimatePresence>
  </section>;
}
