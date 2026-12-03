import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { entryAssets } from '../entry/entryAssets.js';
import { libraryAssets } from './libraryAssets.js';
import { mountLibraryPlacement } from './libraryPaperLayout.js';
import { createPaperFramePack, createPaperPlayback, paintPaperFrame } from './paperPlayback.js';
import { foldMoveKeyframes } from './paperTiming.js';

export default function LibraryPaperLayer({ hostRef, transition, framesRef, onComplete, onRect }) {
  const imageRef = useRef(null), motionRef = useRef(null), canvasRef = useRef(null);
  const painted = useRef(false);
  const [imageState, setImageState] = useState('primary');
  const [posterReady, setPosterReady] = useState(false);
  const [phase, setPhase] = useState('loading');
  const [expired, setExpired] = useState(false);
  const requested = Boolean(transition && !transition.instant);
  const complete = !requested || phase === 'ended' || phase === 'fallback';
  const holdCanvas = requested && !expired && (!complete || !posterReady);

  useLayoutEffect(() => {
    const image = imageRef.current, host = hostRef.current || image?.parentElement;
    if (!image || !host) return;
    return mountLibraryPlacement({ host, element: image, onRect });
  }, [hostRef, imageState, onRect]);

  useLayoutEffect(() => {
    const element = motionRef.current, host = hostRef.current || element?.parentElement;
    if (!element || !host || !requested) return;
    return mountLibraryPlacement({ host, element, landing: true, transition, keyframes: foldMoveKeyframes });
  }, [hostRef, requested, transition, holdCanvas]);

  useEffect(() => {
    if (!requested) return;
    let disposed = false, ownedPack;
    // Parent passive effects may attach a preloader later in this same flush.
    const ready = Promise.resolve().then(() => {
      if (disposed) return null;
      const pack = framesRef?.current || (ownedPack = createPaperFramePack());
      return pack.ready;
    });
    const controller = createPaperPlayback({ framesReady: ready, startedAt: transition.startedAt,
      drawFrame: (frame) => { paintPaperFrame(canvasRef.current, frame); painted.current = true; },
      onState: (next) => {
        setPhase(next);
        if (next === 'ended' || next === 'fallback') {
          ownedPack?.dispose(); framesRef?.current?.dispose(); controller.dispose(); onComplete?.();
        }
      } });
    controller.start();
    const deadline = setTimeout(() => setExpired(true), Math.max(0, transition.startedAt + 3000 - performance.now()));
    return () => { disposed = true; clearTimeout(deadline); controller.dispose(); ownedPack?.dispose(); };
  }, [requested, transition, framesRef, onComplete]);

  return <>
    {imageState !== 'hidden' && <img ref={imageRef} className="library-paper" alt="" aria-hidden="true"
      src={imageState === 'primary' ? libraryAssets.poster : libraryAssets.fallback} decoding="async" draggable="false"
      style={{ visibility: 'hidden', opacity: complete ? 1 : 0 }}
      onLoad={() => setPosterReady(true)} onError={() => {
        setPosterReady(false); setImageState((previous) => previous === 'primary' ? 'fallback' : 'hidden');
      }} />}
    {holdCanvas && <div ref={motionRef} className="library-paper library-motion" data-flow-phase={phase} aria-hidden="true"
      style={{ visibility: 'hidden' }}>
      <img src={entryAssets.paper} alt="" draggable="false" className="library-motion-start" style={{ opacity: painted.current ? 0 : 1 }} />
      <canvas ref={canvasRef} width={960} height={540} style={{ opacity: painted.current ? 1 : 0 }} />
    </div>}
  </>;
}
