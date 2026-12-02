import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import QuestionIndexBar from '../components/review/QuestionIndexBar.jsx';
import PaperCard from '../components/review/PaperCard.jsx';
import VariantMirrorCard from '../components/review/VariantMirrorCard.jsx';
import '../styles/s06.css';
import {
  approveReviewPair,
  completeRegeneratePair,
  computeReviewProgress,
  createInitialReviewState,
  normalizeS06Scenario,
  pairKey,
  startRegeneratePair,
} from './s06ReviewModel.js';

export default function S06Review({
  numVersions = 2,
  scenario = 'default',
  onBackToLibrary,
  onProceedToPreview,
}) {
  const normalizedScenario = normalizeS06Scenario(scenario);
  const [reviewState, setReviewState] = useState(() =>
    createInitialReviewState({ numVersions, scenario: normalizedScenario }),
  );
  const [activeQNo, setActiveQNo] = useState(1);
  const [activeVersionIndex, setActiveVersionIndex] = useState(1);

  const headingRef = useRef(null);
  const regenTimersRef = useRef(new Map());

  useLayoutEffect(() => {
    const heading = headingRef.current;
    if (!document.hidden && heading && !heading.closest('[inert]')) {
      heading.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    for (const timer of regenTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    regenTimersRef.current.clear();

    setReviewState(createInitialReviewState({ numVersions, scenario: normalizedScenario }));
    setActiveQNo(1);
    setActiveVersionIndex(1);
  }, [numVersions, normalizedScenario]);

  useEffect(() => () => {
    for (const timer of regenTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    regenTimersRef.current.clear();
  }, []);

  const currentSource =
    reviewState.sources.find((q) => q.number === activeQNo) || reviewState.sources[0];
  const currentEntry = reviewState.entries[pairKey(activeQNo, activeVersionIndex)];
  const progress = computeReviewProgress(reviewState);

  function handleApprove() {
    if (!currentEntry || currentEntry.status !== 'pending') return;
    const { nextState, nextSelection } = approveReviewPair(
      reviewState,
      activeQNo,
      activeVersionIndex,
    );
    setReviewState(nextState);
    if (nextSelection) {
      setActiveQNo(nextSelection.qNo);
      setActiveVersionIndex(nextSelection.versionIndex);
    }
  }

  function handleRegenerate() {
    const targetQNo = activeQNo;
    const targetVersionIndex = activeVersionIndex;
    const key = pairKey(targetQNo, targetVersionIndex);

    const existingTimer = regenTimersRef.current.get(key);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }

    setReviewState((prev) => startRegeneratePair(prev, targetQNo, targetVersionIndex));

    const timer = window.setTimeout(() => {
      regenTimersRef.current.delete(key);
      setReviewState((prev) => completeRegeneratePair(prev, targetQNo, targetVersionIndex));
    }, 900);

    regenTimersRef.current.set(key, timer);
  }

  return (
    <section
      className="s06-screen"
      data-s06-screen="paper-mirror"
      data-s06-pose="inward-depth"
      data-s06-scenario={normalizedScenario}
    >
      <main className="s06-workspace">
        <QuestionIndexBar
          sources={reviewState.sources}
          activeQNo={activeQNo}
          reviewState={reviewState}
          onSelectQuestion={(qNo) => setActiveQNo(qNo)}
        />

        <div className="s06-comparison-scene">
          <PaperCard source={currentSource} headingRef={headingRef} />

          <VariantMirrorCard
            numVersions={reviewState.numVersions}
            activeQNo={activeQNo}
            activeVersionIndex={activeVersionIndex}
            entries={reviewState.entries}
            currentEntry={currentEntry}
            onSelectVersion={(vIdx) => setActiveVersionIndex(vIdx)}
            onApprove={handleApprove}
            onRegenerate={handleRegenerate}
          />
        </div>

        <div className="s06-bottom-bar">
          <button type="button" onClick={onBackToLibrary} className="s06-back-link">
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Quay về Thư viện đề</span>
          </button>

          <div className="s06-bottom-status">
            <span className="s06-progress-readout">
              <span
                className={`s06-progress-dot${progress.canProceedToPreview ? ' is-complete' : ''}`}
                aria-hidden="true"
              />
              <span>
                Đã duyệt <strong>{progress.approvedCount}/{progress.totalSlots}</strong> câu
              </span>
            </span>

            <button
              type="button"
              disabled={!progress.canProceedToPreview}
              onClick={() => onProceedToPreview?.(progress)}
              className="s06-proceed-btn"
            >
              <span>Rà bộ đề</span>
              <ArrowRight size={15} strokeWidth={2.1} aria-hidden="true" />
            </button>
          </div>
        </div>
      </main>
    </section>
  );
}
