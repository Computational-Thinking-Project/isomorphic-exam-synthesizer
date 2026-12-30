import { useEffect, useRef } from 'react';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  buildBlueprintScene,
  createInitialVisualState,
  normalizePlateCount,
  resolveVisualMode,
  stepBlueprintVisualState,
} from './s03BlueprintGeometry.js';
import { renderS03BlueprintScene } from './s03BlueprintRenderer.js';

const DEFAULT_CSS_WIDTH = 720;
const DEFAULT_CSS_HEIGHT = 266;

function readReducedMotion() {
  return typeof window !== 'undefined'
    && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

function readStageSize(canvas) {
  const host = canvas?.parentElement;
  const rect = typeof host?.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null;
  const width = rect?.width > 0 ? rect.width : DEFAULT_CSS_WIDTH;
  const height = rect?.height > 0 ? rect.height : DEFAULT_CSS_HEIGHT;
  return { width, height };
}

function isPaintable2dContext(ctx) {
  return Boolean(
    ctx &&
      typeof ctx.save === 'function' &&
      typeof ctx.restore === 'function' &&
      typeof ctx.clearRect === 'function' &&
      typeof ctx.beginPath === 'function' &&
      typeof ctx.moveTo === 'function' &&
      typeof ctx.lineTo === 'function' &&
      typeof ctx.fill === 'function' &&
      typeof ctx.stroke === 'function' &&
      typeof ctx.createLinearGradient === 'function',
  );
}

function paintCanvas(canvas, { visualState, visualMode, plateCount, pointerYaw, pointerPitch, reduced = false }) {
  if (!canvas) return;
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!isPaintable2dContext(ctx)) return;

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
  const scene = buildBlueprintScene({
    visualState,
    visualMode,
    plateCount,
    pointerYaw,
    pointerPitch,
    reduced,
  });
  renderS03BlueprintScene(ctx, scene);
  ctx.restore();
}

/**
 * Paper Atelier S03 3D Canvas ("Bàn rọi Phiến Bản vẽ 3D"):
 * Visually communicates Blueprint preparation state without exposing internal canonical schemas.
 */
const SETTLE_WINDOW_SEC = 0.9;
const READY_SETTLE_WINDOW_SEC = 1.5;

export default function S03BlueprintCanvas({
  compact = false,
  status = null,
  ready = false,
  retryInProgress = false,
  progress = null,
  questionCount = null,
  progressPercent = undefined,
}) {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const intersectingRef = useRef(true);
  const reduced = readReducedMotion();

  const totalSource = Number.isInteger(progress?.total) && progress.total > 0
    ? progress.total
    : questionCount;
  const measuredProgress = Boolean(
    Number.isInteger(progress?.completed)
    && Number.isInteger(progress?.total)
    && progress.total > 0
    && progress.completed >= 0,
  );
  const plateCount = normalizePlateCount(totalSource);
  const visualMode = resolveVisualMode({
    status,
    ready,
    retryInProgress,
    measuredProgress,
  });

  const nextTarget = {
    status,
    ready,
    retryInProgress,
    progressPercent,
    measuredProgress,
    plateCount,
    visualMode,
  };
  const targetRef = useRef(nextTarget);
  const visualStateRef = useRef(null);
  const pointerTargetRef = useRef({ yaw: 0, pitch: 0 });
  const pointerCurrentRef = useRef({ yaw: 0, pitch: 0 });
  const wakeLoopRef = useRef(null);
  const didMountUpdateRef = useRef(false);
  const burstRemainingSecRef = useRef(visualMode === 'ready' ? 0 : SETTLE_WINDOW_SEC);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas) return undefined;

    intersectingRef.current = true;
    if (!visualStateRef.current) {
      visualStateRef.current = createInitialVisualState(targetRef.current);
    }

    const paintNow = () => {
      const target = targetRef.current;
      const stateToPaint = reduced
        ? createInitialVisualState(target)
        : visualStateRef.current;
      paintCanvas(canvas, {
        visualState: stateToPaint,
        visualMode: target.visualMode,
        plateCount: target.plateCount,
        pointerYaw: reduced ? 0 : pointerCurrentRef.current.yaw,
        pointerPitch: reduced ? 0 : pointerCurrentRef.current.pitch,
        reduced,
      });
    };

    paintNow();

    let resizeObserver = null;
    if (typeof ResizeObserver === 'function' && host) {
      resizeObserver = new ResizeObserver(() => {
        paintNow();
      });
      resizeObserver.observe(host);
    }

    if (reduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return () => {
        resizeObserver?.disconnect?.();
      };
    }

    let rafId = null;
    let lastTime = null;
    let disposed = false;

    const pointerIsActive = () => (
      Math.abs(pointerTargetRef.current.yaw - pointerCurrentRef.current.yaw) > 0.002
      || Math.abs(pointerTargetRef.current.pitch - pointerCurrentRef.current.pitch) > 0.002
    );

    const needsAnimation = () => {
      const state = visualStateRef.current;
      if (!state) return true;
      if (pointerIsActive()) return true;
      if (state.mode === 'ready') return !state.isSettled;
      return burstRemainingSecRef.current > 0;
    };

    const isActive = () => !disposed && !document.hidden && intersectingRef.current && needsAnimation();

    const tick = (timestamp) => {
      if (!isActive()) {
        rafId = null;
        lastTime = null;
        return;
      }
      const now = typeof timestamp === 'number' ? timestamp : performance.now();
      const dt = lastTime === null ? 1 / 60 : Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      visualStateRef.current = stepBlueprintVisualState(visualStateRef.current, targetRef.current, dt);
      burstRemainingSecRef.current = Math.max(0, burstRemainingSecRef.current - dt);

      const pBlend = 1 - Math.exp(-dt * 9);
      pointerCurrentRef.current.yaw += (pointerTargetRef.current.yaw - pointerCurrentRef.current.yaw) * pBlend;
      pointerCurrentRef.current.pitch += (pointerTargetRef.current.pitch - pointerCurrentRef.current.pitch) * pBlend;
      if (!pointerIsActive()) {
        pointerCurrentRef.current.yaw = pointerTargetRef.current.yaw;
        pointerCurrentRef.current.pitch = pointerTargetRef.current.pitch;
      }

      paintNow();

      if (isActive()) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
        lastTime = null;
      }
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

    wakeLoopRef.current = syncPlayback;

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
      wakeLoopRef.current = null;
      didMountUpdateRef.current = false;
      document.removeEventListener('visibilitychange', syncPlayback);
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      intersectionObserver?.disconnect?.();
      resizeObserver?.disconnect?.();
    };
  }, [reduced]);

  // Wake rAF loop when status, progress, retry, or plateCount props update
  useEffect(() => {
    const updatedTarget = {
      status,
      ready,
      retryInProgress,
      progressPercent,
      measuredProgress,
      plateCount,
      visualMode,
    };
    targetRef.current = updatedTarget;

    if (!didMountUpdateRef.current) {
      didMountUpdateRef.current = true;
      return;
    }

    if (reduced) {
      const canvas = canvasRef.current;
      if (canvas) {
        paintCanvas(canvas, {
          visualState: createInitialVisualState(updatedTarget),
          visualMode: updatedTarget.visualMode,
          plateCount: updatedTarget.plateCount,
          pointerYaw: 0,
          pointerPitch: 0,
          reduced: true,
        });
      }
      return;
    }
    if (visualStateRef.current) {
      visualStateRef.current = stepBlueprintVisualState(visualStateRef.current, updatedTarget, 1 / 60);
    }
    burstRemainingSecRef.current = updatedTarget.visualMode === 'ready'
      ? READY_SETTLE_WINDOW_SEC
      : SETTLE_WINDOW_SEC;
    wakeLoopRef.current?.();
  }, [reduced, status, ready, retryInProgress, progressPercent, measuredProgress, plateCount, visualMode]);

  const handlePointerMove = (event) => {
    if (reduced || !hostRef.current || typeof hostRef.current.getBoundingClientRect !== 'function') return;
    if (event.pointerType && event.pointerType !== 'mouse') return;
    const rect = hostRef.current.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerTargetRef.current.yaw = Math.max(-1, Math.min(1, nx));
    pointerTargetRef.current.pitch = Math.max(-1, Math.min(1, ny));
    wakeLoopRef.current?.();
  };

  const handlePointerLeave = () => {
    pointerTargetRef.current.yaw = 0;
    pointerTargetRef.current.pitch = 0;
    wakeLoopRef.current?.();
  };

  return (
    <div
      ref={hostRef}
      className={compact ? 's03-blueprint-stage is-compact' : 's03-blueprint-stage'}
      aria-hidden="true"
      data-testid="s03-blueprint-canvas-stage"
      data-blueprint-density={compact ? 'compact' : 'standard'}
      data-blueprint-state={visualMode}
      data-blueprint-motion={reduced ? 'still' : 'animated'}
      data-blueprint-plates={plateCount}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <canvas ref={canvasRef} className="s03-blueprint-canvas" />
    </div>
  );
}
