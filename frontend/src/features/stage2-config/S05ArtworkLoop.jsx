import { useEffect, useRef } from 'react';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SHOWCASE_PASSAGE_PHASE,
  normalizeArtworkVersions,
} from './s05MirrorGeometry.js';
import { renderS05MirrorScene } from './s05MirrorRenderer.js';

const DEFAULT_CSS_WIDTH = 560;
const DEFAULT_CSS_HEIGHT = 315;
const PHASE_SPEED = 1 / 7.6; // ~3.8s between staggered paper sheets (~7.6s full 2-wave cycle)

function readStageSize(canvas) {
  const host = canvas?.parentElement;
  const rect = typeof host?.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null;
  const width = rect?.width > 0 ? rect.width : DEFAULT_CSS_WIDTH;
  const height = rect?.height > 0 ? rect.height : DEFAULT_CSS_HEIGHT;
  return { width, height };
}

function paintCanvas(canvas, state) {
  if (!canvas) return;
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return;

  const { width, height } = readStageSize(canvas);
  const dpr = typeof window !== 'undefined'
    ? Math.min(3, Math.max(1, Number(window.devicePixelRatio) || 1))
    : 1;
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));

  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  ctx.save();
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(pixelWidth / LOGICAL_WIDTH, 0, 0, pixelHeight / LOGICAL_HEIGHT, 0, 0);
  }
  renderS05MirrorScene(ctx, {
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    phase: state.phase,
    numVersions: state.numVersions,
    generationMode: state.generationMode,
    paused: state.paused,
    complete: state.complete,
  });
  ctx.restore();
}

export default function S05ArtworkLoop({
  reduced = false,
  paused = false,
  numVersions = null,
  generationMode = 'ai_generation',
  complete = false,
}) {
  const canvasRef = useRef(null);
  const phaseRef = useRef(SHOWCASE_PASSAGE_PHASE);
  const intersectingRef = useRef(true);
  const safeVersions = normalizeArtworkVersions(numVersions);
  const normalizedMode = generationMode === 'shuffle_only' ? 'shuffle_only' : 'ai_generation';
  const still = Boolean(reduced || paused);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    intersectingRef.current = true;

    const renderFrame = (phase) => {
      paintCanvas(canvas, {
        phase,
        numVersions: safeVersions,
        generationMode: normalizedMode,
        paused,
        complete,
      });
    };

    renderFrame(still ? (reduced ? SHOWCASE_PASSAGE_PHASE : phaseRef.current) : phaseRef.current);

    let resizeObserver = null;
    if (typeof ResizeObserver === 'function' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => {
        renderFrame(reduced ? SHOWCASE_PASSAGE_PHASE : phaseRef.current);
      });
      resizeObserver.observe(canvas.parentElement);
    }

    if (still || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return () => {
        resizeObserver?.disconnect?.();
      };
    }

    let rafId = null;
    let lastTime = null;
    let disposed = false;

    const isActive = () => !disposed && !document.hidden && intersectingRef.current;

    const tick = (timestamp) => {
      if (!isActive()) {
        rafId = null;
        return;
      }
      const now = typeof timestamp === 'number' ? timestamp : performance.now();
      if (lastTime !== null) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        phaseRef.current = (phaseRef.current + dt * PHASE_SPEED) % 1;
      }
      lastTime = now;
      renderFrame(phaseRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncPlayback = () => {
      if (disposed) return;
      if (!isActive()) {
        if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(rafId);
        }
        rafId = null;
        lastTime = null;
      } else if (rafId === null) {
        lastTime = null;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    let intersectionObserver = null;
    if (typeof IntersectionObserver === 'function') {
      intersectionObserver = new IntersectionObserver((entries) => {
        intersectingRef.current = entries.some((entry) => entry.isIntersecting);
        syncPlayback();
      });
      intersectionObserver.observe(canvas);
    }

    document.addEventListener('visibilitychange', syncPlayback);
    syncPlayback();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', syncPlayback);
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      intersectionObserver?.disconnect?.();
      resizeObserver?.disconnect?.();
    };
  }, [still, reduced, paused, safeVersions, normalizedMode, complete]);

  return (
    <div
      className="s05-artwork"
      aria-hidden="true"
      data-artwork-kind={still ? 'canvas-3d-still' : 'canvas-3d-loop'}
      data-artwork-versions={safeVersions}
      data-artwork-mode={normalizedMode}
    >
      <canvas ref={canvasRef} className="s05-canvas" />
    </div>
  );
}
