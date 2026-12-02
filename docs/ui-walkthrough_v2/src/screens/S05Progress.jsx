import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Check } from 'lucide-react';
import logoImg from '../../assets/brand/logo-exam-mirror.png';
import paperThroughGlassImg from '../../assets/s05/s05-paper-through-glass.png';
import { PAPER_EASE } from '../styles/motionTokens.js';
import '../styles/s05.css';
import {
  advanceS05Script,
  formatRunningDots,
  getInitialS05Presentation,
  isS05ReadinessSatisfied,
  nextDotCount,
  normalizeS05Scenario,
  S05_COPY,
  S05_TIMING,
} from './s05MirroringModel.js';

export default function S05Progress({
  scenario = 'script',
  readiness = null,
  onBackToLibrary,
  onReadyForReview,
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const normalizedScenario = normalizeS05Scenario(scenario);
  const [presentation, setPresentation] = useState(() =>
    getInitialS05Presentation(normalizedScenario, reducedMotion),
  );
  const headingRef = useRef(null);
  const handedOffRef = useRef(false);

  useLayoutEffect(() => {
    const heading = headingRef.current;
    if (!document.hidden && heading && !heading.closest('[inert]')) {
      heading.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    handedOffRef.current = false;
    setPresentation(getInitialS05Presentation(normalizedScenario, reducedMotion));
  }, [normalizedScenario, reducedMotion]);

  useEffect(() => {
    const canCycleDots =
      !reducedMotion &&
      presentation.phase === 'running' &&
      (normalizedScenario === 'script' || normalizedScenario === 'running');
    if (!canCycleDots) return undefined;

    const dotTimer = window.setInterval(() => {
      setPresentation((prev) => {
        if (prev.phase !== 'running') return prev;
        return { ...prev, dotCount: nextDotCount(prev.dotCount) };
      });
    }, S05_TIMING.dotIntervalMs);

    return () => window.clearInterval(dotTimer);
  }, [normalizedScenario, presentation.phase, presentation.stepIndex, reducedMotion]);

  useEffect(() => {
    if (normalizedScenario !== 'script') return undefined;
    if (presentation.phase !== 'running' && presentation.phase !== 'step-complete') {
      return undefined;
    }

    const delay =
      presentation.phase === 'running'
        ? S05_TIMING.stepRunningMs
        : S05_TIMING.stepCompleteHoldMs;

    const stepTimer = window.setTimeout(() => {
      setPresentation((prev) => advanceS05Script(prev, reducedMotion));
    }, delay);

    return () => window.clearTimeout(stepTimer);
  }, [normalizedScenario, presentation.phase, presentation.stepIndex, reducedMotion]);

  useEffect(() => {
    if (handedOffRef.current) return;
    if (!isS05ReadinessSatisfied(readiness, normalizedScenario)) return;
    handedOffRef.current = true;
    onReadyForReview?.({
      readyPerVersion: readiness.readyPerVersion,
      doneCount: readiness.readyCount,
      totalCount: readiness.totalCount,
    });
  }, [readiness, normalizedScenario, onReadyForReview]);

  const fadeSeconds = reducedMotion ? 0 : S05_TIMING.stepFadeMs / 1000;

  return (
    <section
      className="s05-screen"
      data-s05-screen="glass-mirroring"
      data-s05-scenario={normalizedScenario}
      data-s05-phase={presentation.phase}
    >
      <div className="s05-brand">
        <img src={logoImg} alt="Exam Mirror" draggable="false" />
      </div>

      <main className="s05-center">
        <div className="s05-artwork" data-artwork-kind="static-poster">
          <img
            src={paperThroughGlassImg}
            alt="Minh họa một tờ giấy đi qua gương bạc ấm và tách thành nhiều bản sao mang công thức"
            className="s05-poster-img"
            draggable="false"
          />
        </div>

        <h1 ref={headingRef} tabIndex={-1} className="s05-heading">
          {S05_COPY.heading}
        </h1>

        <div
          className="s05-status"
          role={presentation.phase === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          data-status-phase={presentation.phase}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${presentation.stepIndex}-${presentation.phase}`}
              initial={{ opacity: reducedMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: reducedMotion ? 1 : 0 }}
              transition={{ duration: fadeSeconds, ease: PAPER_EASE }}
              className="s05-status-content"
            >
              <span className="s05-status-text">{presentation.message}</span>
              <span className="s05-status-suffix" aria-hidden="true">
                {presentation.phase === 'running' && (
                  <span className="s05-dots">{formatRunningDots(presentation.dotCount)}</span>
                )}
                {presentation.phase === 'waiting-long' && <span className="s05-dots">...</span>}
                {presentation.phase === 'step-complete' && (
                  <Check className="s05-tick" size={16} strokeWidth={2} />
                )}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      <button type="button" className="s05-library-link" onClick={onBackToLibrary}>
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>{S05_COPY.backLink}</span>
      </button>
    </section>
  );
}
