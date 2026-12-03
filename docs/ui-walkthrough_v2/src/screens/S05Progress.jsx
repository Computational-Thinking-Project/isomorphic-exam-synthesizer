import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Check } from 'lucide-react';
import logoImg from '../../assets/brand/logo-exam-mirror.png';
import loopVideo from '../../assets/motion/s05-s06/ui-video-v001/motion.mp4?url';
import loopStart from '../../assets/motion/s05-s06/ui-video-v001/poster-start.webp?url';
import loopStill from '../../assets/motion/s05-s06/ui-video-v001/poster-still.webp?url';
import { PAPER_EASE } from '../styles/motionTokens.js';
import '../styles/s05.css';
import {
  advanceS05Script,
  canAutoTransitionToS06,
  formatRunningDots,
  getInitialS05Presentation,
  getS05StatusRows,
  isS05ReadinessSatisfied,
  nextDotCount,
  normalizeS05Scenario,
  S05_COPY,
  S05_TIMING,
} from './s05MirroringModel.js';

function S05ArtworkLoop({ reducedMotion, paused }) {
  const videoRef = useRef(null);
  const lastTime = useRef(0);
  const completedLoops = useRef(0);
  const [unavailable, setUnavailable] = useState(false);
  const still = reducedMotion || paused || unavailable;

  useEffect(() => {
    if (still) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;
    let disposed = false;
    lastTime.current = 0;
    if (!video.getAttribute('src')) video.src = loopVideo;
    const resume = () => {
      if (disposed) return;
      if (document.hidden) video.pause();
      else Promise.resolve(video.play()).catch(() => {
        if (!disposed) setUnavailable(true);
      });
    };
    document.addEventListener('visibilitychange', resume);
    resume();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', resume);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [still]);

  return <div className="s05-artwork" data-artwork-kind={still ? 'static-poster' : 'native-video-loop'}
    data-s05-loop-count="0" aria-hidden="true">
    {still ? <img src={loopStill} alt="" className="s05-media" draggable="false" />
      : <video ref={videoRef} src={loopVideo} poster={loopStart} width={1280} height={720}
        className="s05-media" autoPlay muted loop playsInline preload="auto"
        onError={() => setUnavailable(true)}
        onTimeUpdate={event => {
          const time = event.currentTarget.currentTime;
          if (time + 0.5 < lastTime.current) completedLoops.current += 1;
          lastTime.current = time;
          event.currentTarget.parentElement.dataset.s05LoopCount = String(completedLoops.current);
        }} />}
  </div>;
}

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
  const [headingDotCount, setHeadingDotCount] = useState(() =>
    reducedMotion || normalizedScenario === 'error' ? 3 : 1,
  );
  const [waitingLongHoldDone, setWaitingLongHoldDone] = useState(false);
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
    setHeadingDotCount(reducedMotion || normalizedScenario === 'error' ? 3 : 1);
    setWaitingLongHoldDone(false);
  }, [normalizedScenario, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || presentation.phase === 'error') return undefined;

    const headingTimer = window.setInterval(() => {
      setHeadingDotCount((prev) => nextDotCount(prev));
    }, S05_TIMING.dotIntervalMs);

    return () => window.clearInterval(headingTimer);
  }, [presentation.phase, reducedMotion]);

  useEffect(() => {
    const canCycleDots =
      !reducedMotion &&
      (presentation.phase === 'running' || presentation.phase === 'waiting-long') &&
      (normalizedScenario === 'script' ||
        normalizedScenario === 'running' ||
        normalizedScenario === 'waiting-long');
    if (!canCycleDots) return undefined;

    const dotTimer = window.setInterval(() => {
      setPresentation((prev) => {
        if (prev.phase !== 'running' && prev.phase !== 'waiting-long') return prev;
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
    if (normalizedScenario !== 'script' || presentation.phase !== 'waiting-long') {
      setWaitingLongHoldDone(false);
      return undefined;
    }
    if (reducedMotion) {
      setWaitingLongHoldDone(true);
      return undefined;
    }

    const holdTimer = window.setTimeout(() => {
      setWaitingLongHoldDone(true);
    }, S05_TIMING.waitingLongMinHoldMs);

    return () => window.clearTimeout(holdTimer);
  }, [normalizedScenario, presentation.phase, reducedMotion]);

  useEffect(() => {
    if (handedOffRef.current) return;
    if (
      !canAutoTransitionToS06({
        phase: presentation.phase,
        waitingLongHoldDone,
        readiness,
        scenario: normalizedScenario,
        reducedMotion,
      })
    ) {
      return;
    }
    handedOffRef.current = true;
    onReadyForReview?.({
      readyPerVersion: readiness.readyPerVersion,
      doneCount: readiness.readyCount,
      totalCount: readiness.totalCount,
    });
  }, [
    readiness,
    normalizedScenario,
    presentation.phase,
    waitingLongHoldDone,
    reducedMotion,
    onReadyForReview,
  ]);

  const fadeSeconds = reducedMotion ? 0 : S05_TIMING.stepFadeMs / 1000;
  const statusRows = getS05StatusRows(presentation);
  const readySatisfied = isS05ReadinessSatisfied(readiness, normalizedScenario);

  return (
    <section
      className="s05-screen"
      data-s05-screen="glass-mirroring"
      data-s05-scenario={normalizedScenario}
      data-s05-phase={presentation.phase}
      data-s05-waiting-hold-done={waitingLongHoldDone ? 'true' : 'false'}
      data-s05-ready={readySatisfied ? 'true' : 'false'}
    >
      <div className="s05-brand">
        <img src={logoImg} alt="Exam Mirror" draggable="false" />
      </div>

      <main className="s05-center">
        <S05ArtworkLoop reducedMotion={reducedMotion} paused={presentation.phase === 'error'} />

        <h1 ref={headingRef} tabIndex={-1} className="s05-heading">
          <span>{S05_COPY.headingBase}</span>
          <span className="s05-heading-dots" aria-hidden="true">
            {formatRunningDots(headingDotCount)}
          </span>
        </h1>

        <div
          className="s05-status"
          role={presentation.phase === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          data-status-phase={presentation.phase}
        >
          {statusRows.map((row) => (
            <motion.div
              key={row.key}
              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: fadeSeconds, ease: PAPER_EASE }}
              className="s05-status-row"
              data-status-phase={row.phase}
            >
              <div className="s05-status-content">
                <span className="s05-status-text">{row.message}</span>
                <span className="s05-status-suffix" aria-hidden="true">
                  {(row.phase === 'running' || row.phase === 'waiting-long') && (
                    <span className="s05-dots">{formatRunningDots(row.dotCount)}</span>
                  )}
                  {row.phase === 'step-complete' && (
                    <Check className="s05-tick" size={16} strokeWidth={2} />
                  )}
                </span>
              </div>
            </motion.div>
          ))}
        </div>
      </main>

      <button type="button" className="s05-library-link" onClick={onBackToLibrary}>
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>{S05_COPY.backLink}</span>
      </button>
    </section>
  );
}
