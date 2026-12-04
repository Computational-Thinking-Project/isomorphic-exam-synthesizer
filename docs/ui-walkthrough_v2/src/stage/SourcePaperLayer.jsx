import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sourcePaperStart, sourcePaperEnd, sourcePaperFrames } from './sourcePaperAssets.js';
import { SOURCE_PAPER_SEQUENCE, SOURCE_PAPER_SIZE } from './sourcePaperTiming.js';
import { loadPaperFrames, createPaperPlayback, paintPaperFrame } from './paperPlayback.js';
import { mountSourcePaperPlacement } from './sourcePaperLayout.js';
import { sourcePaperPresentation, sourceCanvasVisible } from './sourcePaperState.js';

export default function SourcePaperLayer({ stageRef, screen, screenKey, enabled, requested, instant, onState, onStartReady }) {
  const elementRef = useRef(null), canvasRef = useRef(null), packRef = useRef(null), epochRef = useRef(null);
  const paintedKey = useRef(null);
  const lastRect = useRef(null);
  const [state, setState] = useState({ key: null, phase: 'still' });
  const [loadedPoster, setLoadedPoster] = useState(null);
  const presentation = sourcePaperPresentation({ screen, screenKey, enabled, requested, instant, playback: state });
  const { visible, phase, playing, wantsFrames } = presentation;
  const poster = presentation.start ? sourcePaperStart : sourcePaperEnd;
  const posterReady = loadedPoster?.key === screenKey && loadedPoster?.poster === poster;
  const showCanvas = sourceCanvasVisible({ playing, screenKey, paintedKey: paintedKey.current, posterReady });
  const wantsStartPoster = screen === 'S01' || screen === 'S02';

  useLayoutEffect(() => {
    if (visible && screen === 'S02' && posterReady) onStartReady?.(screenKey);
  }, [visible, screen, screenKey, posterReady, onStartReady]);

  useEffect(() => {
    if (!wantsStartPoster) return;
    // Only one landing poster overlaps the entry pack; the source pack waits
    // until the33-frame entry pack has been released.
    const image = new Image(); image.decoding = 'async'; image.src = sourcePaperStart;
    image.decode?.().catch(() => {});
    return () => { image.src = ''; };
  }, [wantsStartPoster]);

  useLayoutEffect(() => {
    if (!visible) { epochRef.current = null; lastRect.current = null; return; }
    if (epochRef.current?.key !== screenKey) epochRef.current = { key: screenKey, startedAt: performance.now() };
    const element = elementRef.current, stage = stageRef.current || element?.parentElement;
    if (element && stage) return mountSourcePaperPlacement({ stage, element, screen,
      requested: presentation.requested, previousRect: lastRect.current,
      startedAt: epochRef.current.startedAt, onRect: rect => { lastRect.current = rect; } });
  }, [visible, screen, screenKey, stageRef, presentation.requested]);

  useEffect(() => {
    if (!wantsFrames) return;
    const pack = loadPaperFrames(sourcePaperFrames); packRef.current = pack;
    return () => { pack.dispose(); if (packRef.current === pack) packRef.current = null; };
  }, [wantsFrames]);

  useEffect(() => {
    if (!presentation.requested || !canvasRef.current) return;
    const controller = createPaperPlayback({ framesReady: packRef.current?.ready,
      startedAt: epochRef.current?.startedAt, sequence: SOURCE_PAPER_SEQUENCE,
      drawFrame: frame => { paintPaperFrame(canvasRef.current, frame); paintedKey.current = screenKey; },
      onState: next => { setState({ key: screenKey, phase: next }); onState?.(screenKey, next); } });
    controller.start(); return () => controller.dispose();
  }, [presentation.requested, screenKey, onState]);

  if (!visible) return null;
  return <div ref={elementRef} data-source-paper data-source-paper-phase={phase} aria-hidden="true"
    className="source-paper-layer" style={{ visibility: 'hidden' }}>
    <img key={`${screenKey}:${poster}`} src={poster} alt="" draggable="false"
      onLoad={() => setLoadedPoster({ key: screenKey, poster })}
      onError={event => { event.currentTarget.style.visibility = 'hidden'; }}
      className="source-paper-still" style={{ opacity: showCanvas ? 0 : 1 }} />
    <canvas ref={canvasRef} width={SOURCE_PAPER_SIZE[0]} height={SOURCE_PAPER_SIZE[1]}
      className="source-paper-canvas" style={{ opacity: showCanvas ? 1 : 0 }} />
  </div>;
}
