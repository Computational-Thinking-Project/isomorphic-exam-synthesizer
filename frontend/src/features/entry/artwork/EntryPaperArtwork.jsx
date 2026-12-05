import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import EntryPaperSvg from './EntryPaperSvg.jsx';
import { computeCanvasBackingSize, drawEntryPaperFrame } from './entryPaperCanvas.js';

gsap.registerPlugin(useGSAP);

/**
 * Mirror Lens paper artwork for S00 / S01 (Canvas 2D `ctx.clip()` + static SVG fallback).
 * Two-layer ownership:
 *  - Outer shell (`ref`) is owned exclusively by `mountEntryPaper` (780ms Hermite FLIP & geometry).
 *  - Inner `<canvas>` redraws at native DPR (up to 3x); GSAP glides the warm-silver mirror lens
 *    across Câu 1 -> Câu 2 -> Câu 3 to reveal isomorphic Mã 102 variants, pausing when
 *    offscreen, tab-hidden, or under `prefers-reduced-motion: reduce`.
 */
const EntryPaperArtwork = forwardRef(function EntryPaperArtwork(
  { mode = 'hero', reducedMotion = false, className = 'entry-paper' },
  ref,
) {
  const shellRef = useRef(null);
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const timelineRef = useRef(null);
  const intersectingRef = useRef(true);
  const animStateRef = useRef({ lensProgress: 0.5, shimmer: 0, floatY: 0 });
  const [canvasFailed, setCanvasFailed] = useState(false);

  const canAnimateInBrowser = typeof window !== 'undefined'
    && typeof window.getComputedStyle === 'function'
    && typeof HTMLCanvasElement !== 'undefined';
  const useCanvas = canAnimateInBrowser && !canvasFailed;

  useImperativeHandle(ref, () => shellRef.current, []);

  const renderFrame = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    drawEntryPaperFrame(ctx, animStateRef.current);
  }, []);

  const syncPlayback = useCallback(() => {
    const tl = timelineRef.current;
    if (!tl) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (reducedMotion || hidden || !intersectingRef.current) tl.pause();
    else tl.resume();
  }, [reducedMotion]);

  useEffect(() => {
    if (!useCanvas) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext?.('2d');
    if (!ctx) {
      setCanvasFailed(true);
      return undefined;
    }
    ctxRef.current = ctx;

    const fitAndDraw = () => {
      const rect = canvas.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const metrics = computeCanvasBackingSize(rect.width, rect.height, window.devicePixelRatio || 1);
      if (!metrics) return;
      if (canvas.width !== metrics.width || canvas.height !== metrics.height) {
        canvas.width = metrics.width;
        canvas.height = metrics.height;
      }
      ctx.setTransform(metrics.scaleX, 0, 0, metrics.scaleY, 0, 0);
      renderFrame();
    };

    fitAndDraw();

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(fitAndDraw)
      : null;
    resizeObserver?.observe(canvas);
    if (shellRef.current) resizeObserver?.observe(shellRef.current);

    const intersectionObserver = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          intersectingRef.current = entries.some((entry) => entry.isIntersecting);
          syncPlayback();
        })
      : null;
    intersectionObserver?.observe(canvas);

    window.addEventListener('resize', fitAndDraw);
    window.visualViewport?.addEventListener('resize', fitAndDraw);
    document.addEventListener('visibilitychange', syncPlayback);

    return () => {
      ctxRef.current = null;
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener('resize', fitAndDraw);
      window.visualViewport?.removeEventListener('resize', fitAndDraw);
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [useCanvas, renderFrame, syncPlayback]);

  useGSAP(
    () => {
      timelineRef.current = null;
      if (!useCanvas) return;

      const state = animStateRef.current;
      if (reducedMotion) {
        state.lensProgress = 0.5;
        state.shimmer = 0;
        state.floatY = 0;
        renderFrame();
        return;
      }

      const isLogin = mode === 'login';
      state.lensProgress = isLogin ? 0.34 : 0.1;
      state.shimmer = -0.6;
      state.floatY = 0;
      renderFrame();

      const tl = gsap.timeline({
        repeat: -1,
        onUpdate: renderFrame,
      });

      if (isLogin) {
        tl.to(state, { lensProgress: 0.66, shimmer: 0.7, floatY: 1.5, duration: 2.8, ease: 'sine.inOut' })
          .to(state, { lensProgress: 0.34, shimmer: -0.6, floatY: 0, duration: 2.8, ease: 'sine.inOut' });
      } else {
        tl.to(state, { lensProgress: 0.5, shimmer: 0.25, floatY: 2.6, duration: 1.35, ease: 'power2.inOut' }, '+=0.9')
          .to(state, { lensProgress: 0.9, shimmer: 0.9, floatY: 0.8, duration: 1.35, ease: 'power2.inOut' }, '+=1.0')
          .to(state, { lensProgress: 0.1, shimmer: -0.6, floatY: 0, duration: 1.65, ease: 'power2.inOut' }, '+=1.0');
      }

      timelineRef.current = tl;
      syncPlayback();
    },
    { scope: useCanvas ? shellRef : undefined, dependencies: [useCanvas, mode, reducedMotion], revertOnUpdate: true },
  );

  return (
    <div
      ref={shellRef}
      className={className}
      aria-hidden="true"
      data-paper-artwork={useCanvas ? 'canvas' : 'vector'}
    >
      <div className="entry-paper-inner">
        {useCanvas ? (
          <canvas ref={canvasRef} className="entry-paper-canvas" />
        ) : (
          <EntryPaperSvg className="entry-paper-svg" />
        )}
      </div>
    </div>
  );
});

export default EntryPaperArtwork;
