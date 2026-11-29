import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { paperStart as startPoster, paperEnd as endPoster, paperFrames } from './paperAssets.js';
import fallbackStart from '../../assets/s00-s02/s00-paper-spiral.png';
import fallbackEnd from '../../assets/s00-s02/s02-pleated-accordion-fan.png';
import { createPaperPlayback, loadPaperFrames, paintPaperFrame, mountPaperPlacement, paperPresentation } from './paperPlayback.js';

export default function FlowPaperLayer({ stageRef, screen, screenKey, from, instant }) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const framePack = useRef(null);
  const lastRect = useRef(null);
  const fallbackFor = useRef(null);
  const [playback, setPlayback] = useState({ key: null, phase: 'still' });
  const { visible, requested, phase, start, showMotion } = paperPresentation({ screen, screenKey, from, instant, playback });
  const poster = start ? startPoster : endPoster;
  const wantsFrames = visible && !instant && (screen === 'S01' || requested);

  useLayoutEffect(() => {
    if (!visible) { lastRect.current = null; return; }
    const element = wrapperRef.current;
    // Parent host refs may attach after a child's first layout effect.
    const stage = stageRef.current || element?.parentElement;
    const selector = screen === 'S01' ? '[data-login-paper-anchor]' : '[data-library-paper-anchor]';
    const anchor = stage?.querySelector(`[data-stage-present="true"] ${selector}`);
    if (!stage || !element || !anchor) return;
    return mountPaperPlacement({ stage, element, anchor, requested, previousRect: lastRect.current,
      onRect: rect => { lastRect.current = rect; } });
  }, [visible, screen, screenKey, requested, stageRef]);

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
      drawFrame: frame => paintPaperFrame(canvas, frame),
      onState: value => setPlayback({ key: screenKey, phase: value }) });
    controller.start();
    return () => controller.dispose();
  }, [visible, requested, screenKey]);

  if (!visible) return null;
  return <div ref={wrapperRef} data-flow-paper data-flow-phase={phase}
    data-login-paper={screen === 'S01' ? '' : undefined} aria-hidden="true"
    className="flow-paper-layer" style={{ visibility: 'hidden' }}>
    <img src={poster} alt="" draggable="false" onError={event => {
      if (fallbackFor.current === poster) return;
      fallbackFor.current = poster;
      const fallback = screen === 'S01' ? fallbackStart : fallbackEnd;
      event.currentTarget.src = fallback;
    }} className="flow-paper-still" style={{ opacity: showMotion ? 0 : 1 }} />
    <canvas ref={canvasRef} width={960} height={540} className="flow-paper-canvas"
      style={{ opacity: showMotion ? 1 : 0 }} />
  </div>;
}
