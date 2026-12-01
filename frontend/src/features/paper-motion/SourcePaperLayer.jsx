import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  createSourcePaperFramePack,
  sourcePaperEnd,
  sourcePaperStart,
} from './sourcePaperAssets.js';
import { mountSourcePaperPlacement } from './sourcePaperLayout.js';
import { SOURCE_PAPER_DURATION_MS, SOURCE_PAPER_SEQUENCE, SOURCE_PAPER_SIZE } from './sourcePaperTiming.js';
import { createPaperPlayback, paintPaperFrame } from './paperPlayback.js';
import { sourceCanvasVisible, sourcePaperPresentation } from './sourcePaperState.js';

export default function SourcePaperLayer({ hostRef, transition, framesRef, onComplete, onRect }) {
  const imageRef = useRef(null);
  const motionRef = useRef(null);
  const canvasRef = useRef(null);
  const paintedKey = useRef(null);
  const [imageHidden, setImageHidden] = useState(false);
  const [loadedPoster, setLoadedPoster] = useState(null);
  const [playback, setPlayback] = useState({ key: null, phase: 'still' });
  const [expired, setExpired] = useState(false);

  const transitionKey = transition?.key ?? null;
  const requested = Boolean(transition && !transition.instant && transitionKey);
  const presentation = sourcePaperPresentation({ requested, transitionKey, playback });
  const posterReady = loadedPoster?.key === transitionKey && loadedPoster?.poster === sourcePaperEnd;
  const holdCanvas = presentation.requested && !expired && (!presentation.complete || !posterReady);
  const showCanvas = sourceCanvasVisible({
    playing: presentation.playing,
    transitionKey,
    paintedKey: paintedKey.current,
    posterReady,
  });

  useLayoutEffect(() => {
    const image = imageRef.current;
    const host = hostRef.current || image?.parentElement;
    if (!image || !host || imageHidden) return;
    return mountSourcePaperPlacement({ host, element: image, requested: false, onRect });
  }, [hostRef, imageHidden, onRect]);

  useLayoutEffect(() => {
    const element = motionRef.current;
    const host = hostRef.current || element?.parentElement;
    if (!element || !host || !presentation.requested || !holdCanvas) return;
    return mountSourcePaperPlacement({
      host,
      element,
      requested: true,
      previousRect: transition.paper,
      startedAt: transition.startedAt,
    });
  }, [hostRef, presentation.requested, holdCanvas, transition]);

  useEffect(() => {
    if (!presentation.requested) return;
    let disposed = false;
    let ownedPack;
    const ready = Promise.resolve().then(() => {
      if (disposed) return null;
      const pack = framesRef?.current || (ownedPack = createSourcePaperFramePack());
      return pack.ready;
    });
    const controller = createPaperPlayback({
      framesReady: ready,
      startedAt: transition.startedAt,
      sequence: SOURCE_PAPER_SEQUENCE,
      drawFrame: (frame) => {
        paintPaperFrame(canvasRef.current, frame);
        paintedKey.current = transitionKey;
      },
      onState: (next) => {
        setPlayback({ key: transitionKey, phase: next });
        if (next === 'ended' || next === 'fallback') {
          ownedPack?.dispose();
          framesRef?.current?.dispose();
          controller.dispose();
          onComplete?.();
        }
      },
    });
    controller.start();
    const deadline = setTimeout(
      () => setExpired(true),
      Math.max(0, transition.startedAt + SOURCE_PAPER_DURATION_MS + 3000 - performance.now()),
    );
    return () => {
      disposed = true;
      clearTimeout(deadline);
      controller.dispose();
      ownedPack?.dispose();
    };
  }, [presentation.requested, transition, transitionKey, framesRef, onComplete]);

  return (
    <>
      {!imageHidden && (
        <img
          ref={imageRef}
          className="source-paper-layer"
          data-source-paper-still
          alt=""
          aria-hidden="true"
          src={sourcePaperEnd}
          decoding="async"
          draggable="false"
          style={{ visibility: 'hidden', opacity: presentation.complete ? 1 : 0 }}
          onLoad={() => setLoadedPoster({ key: transitionKey, poster: sourcePaperEnd })}
          onError={() => setImageHidden(true)}
        />
      )}
      {holdCanvas && (
        <div
          ref={motionRef}
          className="source-paper-layer"
          data-source-paper
          data-source-paper-phase={presentation.phase}
          aria-hidden="true"
          style={{ visibility: 'hidden' }}
        >
          <img
            src={sourcePaperStart}
            alt=""
            draggable="false"
            className="source-paper-still"
            style={{ opacity: showCanvas ? 0 : 1 }}
          />
          <canvas
            ref={canvasRef}
            width={SOURCE_PAPER_SIZE[0]}
            height={SOURCE_PAPER_SIZE[1]}
            className="source-paper-canvas"
            style={{ opacity: showCanvas ? 1 : 0 }}
          />
        </div>
      )}
    </>
  );
}
