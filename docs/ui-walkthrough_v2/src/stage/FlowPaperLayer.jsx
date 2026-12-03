import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { paperStart as startPoster, paperEnd as endPoster, paperFrames } from './paperAssets.js';
import fallbackStart from '../../assets/s00-s02/s00-paper-spiral.png';
import fallbackEnd from '../../assets/s00-s02/s02-pleated-accordion-fan.png';
import { createPaperPlayback, loadPaperFrames, paintPaperFrame, mountPaperPlacement, paperPresentation } from './paperPlayback.js';
import { PAPER_HERO_MOVE_MS, PAPER_TRANSITION_MS } from './paperTiming.js';

export default function FlowPaperLayer({ stageRef, screen, screenKey, from, instant, onLibraryState, landingReady = true }) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const framePack = useRef(null);
  const lastRect = useRef(null);
  const fallbackFor = useRef(null);
  const timelineRef = useRef(null);
  const paintedKey = useRef(null);
  const [playback, setPlayback] = useState({ key: null, phase: 'still' });
  const entry = paperPresentation({ screen, screenKey, from, instant, playback, landingReady });
  const { phase, start, showMotion } = entry;
  const complete = ['ended', 'fallback'].includes(phase);
  const visible = entry.visible && (screen !== 'S02' || entry.requested && (!complete || entry.holdLanding));
  const requested = entry.requested && visible;
  const poster = start ? startPoster : endPoster;
  // The drawn canvas can bridge a late poster without retaining the33-image pack.
  const wantsFrames = visible && !instant && (screen === 'S01' || requested && !complete);
  const showCanvas = showMotion || entry.holdLanding && paintedKey.current === screenKey;
  const heroMove = screen === 'S01' && from === 'S00' || screen === 'S00' && from === 'S01';
  const moveRequested = !instant && (heroMove || requested);
  const moveDuration = heroMove ? PAPER_HERO_MOVE_MS : PAPER_TRANSITION_MS;

  useLayoutEffect(() => {
    if (!visible) { lastRect.current = null; timelineRef.current = null; return; }
    if (timelineRef.current?.key !== screenKey) {
      timelineRef.current = { key: screenKey, startedAt: performance.now() };
    }
    const element = wrapperRef.current;
    // Parent host refs may attach after a child's first layout effect.
    const stage = stageRef.current || element?.parentElement;
    const selector = screen === 'S00' ? '[data-hero-paper-anchor]' : screen === 'S01' ? '[data-login-paper-anchor]' : '[data-library-paper-anchor]';
    const anchor = stage?.querySelector(screen === 'S00' ? selector : `[data-stage-present="true"] ${selector}`);
    if (!stage || !element || !anchor) return;
    return mountPaperPlacement({ stage, element, anchor, requested: moveRequested, previousRect: lastRect.current,
      kind: screen === 'S00' ? 'hero' : screen === 'S01' ? 'login' : 'landing', duration: moveDuration,
      startedAt: timelineRef.current.startedAt,
      onRect: rect => { lastRect.current = rect; } });
  }, [visible, screen, screenKey, moveRequested, moveDuration, stageRef]);

  useEffect(() => {
    if (!wantsFrames) return;
    const pack = loadPaperFrames(paperFrames);
    framePack.current = pack;
    return () => { pack.dispose(); if (framePack.current === pack) framePack.current = null; };
  }, [wantsFrames]);

  useEffect(() => {
    if (!requested || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const controller = createPaperPlayback({ framesReady: framePack.current?.ready,
      startedAt: timelineRef.current?.startedAt,
      drawFrame: frame => { paintPaperFrame(canvas, frame); paintedKey.current = screenKey; },
      onState: value => {
        setPlayback({ key: screenKey, phase: value }); onLibraryState?.(screenKey, value);
      } });
    controller.start();
    return () => controller.dispose();
  }, [visible, requested, screenKey, onLibraryState]);

  if (!visible) return null;
  return <div ref={wrapperRef} data-flow-paper data-flow-phase={phase}
    data-login-paper={screen === 'S01' ? '' : undefined} aria-hidden="true"
    className="flow-paper-layer" style={{ visibility: 'hidden' }}>
    <img src={poster} alt="" draggable="false" onError={event => {
      if (fallbackFor.current === poster) return;
      fallbackFor.current = poster;
      const fallback = start ? fallbackStart : fallbackEnd;
      event.currentTarget.src = fallback;
    }} className="flow-paper-still" style={{ opacity: showCanvas ? 0 : 1 }} />
    <canvas ref={canvasRef} width={960} height={540} className="flow-paper-canvas"
      style={{ opacity: showCanvas ? 1 : 0 }} />
  </div>;
}
