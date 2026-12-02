import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { PAPER_EASE } from '../../styles/motionTokens.js';
import QuestionContent from './QuestionContent.jsx';

export default function PaperCard({ source, headingRef }) {
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div className="s06-paper-pose">
      <section className="s06-paper-card" aria-label="Đề gốc chỉ đọc" data-s06-panel="source-paper">
        <header className="s06-paper-header">
          <h2 ref={headingRef} tabIndex={-1} className="s06-paper-title">
            <span>Đề gốc</span>
            <span className="s06-meta-sep" aria-hidden="true" />
            <span>Câu {source.number}</span>
          </h2>
          <span className="s06-paper-readonly">Chỉ đọc</span>
        </header>

        <div className="s06-rule" />

        <div className="s06-reader-viewport atelier-scrollbar" tabIndex={0}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={source.id}
              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.14, ease: PAPER_EASE }}
              className="s06-question-block"
            >
              <div className="s06-pair-meta">
                <div className="s06-pair-label is-paper">
                  <span>Câu {source.number}</span>
                  <span className="s06-meta-sep" aria-hidden="true" />
                  <span>Đề gốc</span>
                </div>
              </div>

              <QuestionContent question={source} showSolution={false} />
            </motion.div>
          </AnimatePresence>
        </div>
      </section>
    </div>
  );
}
