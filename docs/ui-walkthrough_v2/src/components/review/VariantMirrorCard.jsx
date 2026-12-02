import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import { PAPER_EASE } from '../../styles/motionTokens.js';
import QuestionContent from './QuestionContent.jsx';

const STATUS_BADGE_MAP = {
  pending: { label: 'Chưa duyệt', cls: 'is-pending' },
  approved: { label: 'Đã duyệt', cls: 'is-approved' },
  regenerating: { label: 'Đang tạo lại', cls: 'is-regenerating' },
  error: { label: 'Lỗi tạo lại', cls: 'is-error' },
};

export default function VariantMirrorCard({
  numVersions,
  activeQNo,
  activeVersionIndex,
  entries,
  currentEntry,
  onSelectVersion,
  onApprove,
  onRegenerate,
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const status = currentEntry?.status || 'pending';
  const badge = STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.pending;

  const isPending = status === 'pending';
  const isApproved = status === 'approved';
  const isRegenerating = status === 'regenerating';
  const isError = status === 'error';

  function handleTabKeyDown(event, vIdx) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextVersion = ((vIdx - 1 + delta + numVersions) % numVersions) + 1;
    onSelectVersion(nextVersion);
  }

  return (
    <div className="s06-mirror-pose">
      <section
        className="s06-mirror-shell"
        aria-label="Biến thể trên mặt gương"
        data-s06-panel="variant-mirror"
        data-variant-state={status}
      >
        <div className="s06-mirror-clip">
          <div className="s06-mirror-specular" aria-hidden="true" />
          <div className="s06-reading-veil" aria-hidden="true" />
          <div className="s06-glint-h" aria-hidden="true" />
          <div className="s06-glint-v" aria-hidden="true" />

          <div className="s06-mirror-content">
            <div role="tablist" aria-label="Chọn mã đề đối chiếu" className="s06-variant-tabs">
              {Array.from({ length: numVersions }, (_, i) => i + 1).map((vIdx) => {
                const pair = entries[`${activeQNo}:${vIdx}`];
                const selected = activeVersionIndex === vIdx;
                return (
                  <button
                    key={vIdx}
                    type="button"
                    role="tab"
                    id={`s06-version-tab-${vIdx}`}
                    aria-selected={selected}
                    aria-controls="s06-mirror-tabpanel"
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onSelectVersion(vIdx)}
                    onKeyDown={(e) => handleTabKeyDown(e, vIdx)}
                    className="s06-variant-tab"
                  >
                    <span>Mã {100 + vIdx}</span>
                    {pair?.status === 'approved' && (
                      <span className="s06-tab-dot is-approved" aria-label="Đã duyệt" />
                    )}
                    {pair?.status === 'error' && (
                      <span className="s06-tab-dot is-error" aria-label="Có lỗi" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="s06-rule" />

            <div
              id="s06-mirror-tabpanel"
              role="tabpanel"
              aria-labelledby={`s06-version-tab-${activeVersionIndex}`}
              tabIndex={0}
              className="s06-reader-viewport s06-mirror-viewport atelier-scrollbar"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${activeQNo}-${activeVersionIndex}-${currentEntry?.revision || 1}-${status}`}
                  initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: reducedMotion ? 0 : 0.14, ease: PAPER_EASE }}
                  className="s06-question-block"
                >
                  <div className="s06-pair-meta">
                    <div className="s06-pair-label is-mirror">
                      <span>Câu {activeQNo}</span>
                      <span className="s06-meta-sep" aria-hidden="true" />
                      <span>Mã {100 + activeVersionIndex}</span>
                    </div>

                    <span className={`s06-status-badge ${badge.cls}`}>
                      {isApproved && <Check size={13} strokeWidth={2.4} aria-hidden="true" />}
                      {isRegenerating && (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      )}
                      <span>{badge.label}</span>
                    </span>
                  </div>

                  {(isPending || isApproved) && (
                    <QuestionContent question={currentEntry?.variant} showSolution />
                  )}

                  {isRegenerating && (
                    <>
                      <p className="s06-state-heading">Đang tạo lại biến thể…</p>
                      <p className="s06-state-copy">
                        Bạn có thể xem các câu hoặc mã đề khác trong lúc chờ.
                      </p>
                      <div className="s06-skeleton-stack" aria-hidden="true">
                        <div className="s06-skeleton-bar w-full" />
                        <div className="s06-skeleton-bar w-[85%]" />
                        <div className="s06-skeleton-bar w-[94%]" />
                        <div className="s06-skeleton-bar w-[70%]" />
                      </div>
                    </>
                  )}

                  {isError && (
                    <div role="alert" className="s06-question-block">
                      <p className="s06-state-heading is-error">Chưa tạo lại được câu này</p>
                      <p className="s06-state-copy">
                        Hãy thử lại để nhận một biến thể mới. Bạn vẫn có thể xem các câu và mã đề khác.
                      </p>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="s06-rule" />

            <footer className="s06-actions-footer">
              {!isRegenerating && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="s06-btn-secondary"
                >
                  {isError ? 'Thử lại' : 'Tạo lại'}
                </button>
              )}

              {isRegenerating && (
                <button type="button" disabled className="s06-btn-secondary">
                  Tạo lại
                </button>
              )}

              <button
                type="button"
                disabled={!isPending}
                onClick={onApprove}
                className="s06-btn-primary"
              >
                {isApproved ? 'Đã duyệt' : isRegenerating ? 'Đang tạo…' : 'Duyệt'}
              </button>
            </footer>
          </div>
        </div>
      </section>
    </div>
  );
}
