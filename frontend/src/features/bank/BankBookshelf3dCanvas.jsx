import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveBinderAppearance } from './bankShelfModel.js';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  buildBookshelf3dScene,
  createInitialShelf3dState,
  hitTestBookshelfScene,
  resolveShelfViewport,
  stepShelf3dState,
} from './bankShelf3dGeometry.js';
import { renderBookshelf3d } from './bankShelf3dRenderer.js';

const DEFAULT_CSS_WIDTH = 1280;
const DEFAULT_CSS_HEIGHT = 360;

function readReducedMotion() {
  return typeof window !== 'undefined'
    && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

function getTargetIndex(items, activeId) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const idx = items.findIndex((item) => item.bank_item_id === activeId);
  return idx >= 0 ? idx : 0;
}

function toLogicalPoint(canvas, clientX, clientY) {
  if (!canvas || typeof clientX !== 'number' || typeof clientY !== 'number') return null;
  const rect = canvas.getBoundingClientRect?.();
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  const { fitScale, offsetX, offsetY } = resolveShelfViewport(rect.width, rect.height);
  return {
    x: (clientX - rect.left - offsetX) / fitScale,
    y: (clientY - rect.top - offsetY) / fitScale,
  };
}

/**
 * Projects the current Hero frontCover polygon from logical scene coordinates to viewport rect.
 */
export function measureHeroCoverRect(canvas, scene) {
  if (!canvas || !scene || !Array.isArray(scene.books)) return null;
  const rect = canvas.getBoundingClientRect?.();
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;

  const hero = scene.books.find((book) => book.isHero);
  const cover = hero?.faces?.find((face) => face.kind === 'frontCover');
  if (!cover || !Array.isArray(cover.pts2) || cover.pts2.length === 0) return null;

  const { fitScale, offsetX, offsetY } = resolveShelfViewport(rect.width, rect.height);
  if (!(fitScale > 0)) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of cover.pts2) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const width = (maxX - minX) * fitScale;
  const height = (maxY - minY) * fitScale;
  if (!(width > 0) || !(height > 0)) return null;

  return {
    left: rect.left + offsetX + minX * fitScale,
    top: rect.top + offsetY + minY * fitScale,
    width,
    height,
  };
}

/**
 * Interactive 1-point eye-level 3D bookshelf canvas host.
 * Event-driven rAF stops automatically when spring transitions settle.
 */
export default function BankBookshelf3dCanvas({
  items = [],
  activeId = null,
  onSelectId,
  onOpenItem,
  heroRectRef,
  hasPrevPage = false,
  hasNextPage = false,
  onPrevPage,
  onNextPage,
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const targetIndex = getTargetIndex(items, activeId);

  if (heroRectRef) {
    heroRectRef.current = () => measureHeroCoverRect(canvasRef.current, sceneRef.current);
  }

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const targetIndexRef = useRef(targetIndex);
  targetIndexRef.current = targetIndex;
  const paginationRef = useRef({ hasPrevPage, hasNextPage });
  paginationRef.current = { hasPrevPage, hasNextPage };

  const stateRef = useRef(createInitialShelf3dState(targetIndex, items.length));
  const sceneRef = useRef(
    buildBookshelf3dScene(items, stateRef.current, { hasPrevPage, hasNextPage }),
  );
  const hoveredIndexRef = useRef(-1);
  const parallaxTargetRef = useRef({ x: 0, y: 0 });
  const cssSizeRef = useRef({ width: DEFAULT_CSS_WIDTH, height: DEFAULT_CSS_HEIGHT });
  const rafIdRef = useRef(null);
  const lastFrameTimeRef = useRef(null);
  const intersectingRef = useRef(true);
  const mountedRef = useRef(true);
  const didMountUpdateRef = useRef(false);
  const wheelCooldownRef = useRef(0);
  const swipeStartRef = useRef(null);
  const suppressNextClickRef = useRef(false);

  const [reducedMotion, setReducedMotion] = useState(readReducedMotion);
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const syncCanvasBuffer = useCallback((width, height) => {
    const canvas = canvasRef.current;
    if (!canvas) return 1;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    return dpr;
  }, []);

  const paintFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    const { width, height } = cssSizeRef.current;
    const dpr = syncCanvasBuffer(width, height);
    const viewport = resolveShelfViewport(width, height);
    const scene = buildBookshelf3dScene(itemsRef.current, stateRef.current, {
      maxVisibleBooks: viewport.maxVisibleBooks,
      hasPrevPage: paginationRef.current.hasPrevPage,
      hasNextPage: paginationRef.current.hasNextPage,
    });
    sceneRef.current = scene;
    renderBookshelf3d(ctx, scene, width, height, dpr);
  }, [syncCanvasBuffer]);

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = null;
    lastFrameTimeRef.current = null;
  }, []);

  const stepAndScheduleRef = useRef(null);

  const startLoop = useCallback(() => {
    if (rafIdRef.current !== null || reducedMotionRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!intersectingRef.current || !mountedRef.current) return;
    if (typeof requestAnimationFrame !== 'function') {
      stateRef.current = createInitialShelf3dState(targetIndexRef.current, itemsRef.current.length);
      paintFrame();
      return;
    }
    lastFrameTimeRef.current = null;
    rafIdRef.current = requestAnimationFrame((now) => {
      stepAndScheduleRef.current?.(now);
    });
  }, [paintFrame]);

  stepAndScheduleRef.current = (now) => {
    rafIdRef.current = null;
    if (!mountedRef.current || reducedMotionRef.current || !intersectingRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    const prevTime = lastFrameTimeRef.current ?? now - 16.67;
    lastFrameTimeRef.current = now;
    const dtSec = Math.max(0.001, (now - prevTime) / 1000);

    const nextState = stepShelf3dState(
      stateRef.current,
      targetIndexRef.current,
      hoveredIndexRef.current,
      parallaxTargetRef.current,
      dtSec,
      itemsRef.current.length,
    );
    stateRef.current = nextState;
    paintFrame();

    if (!nextState.settled) {
      rafIdRef.current = requestAnimationFrame((ts) => {
        stepAndScheduleRef.current?.(ts);
      });
    } else {
      lastFrameTimeRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    const stage = stageRef.current;

    if (stage?.getBoundingClientRect) {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cssSizeRef.current = { width: rect.width, height: rect.height };
      }
    }

    paintFrame();

    const resizeObserver = typeof ResizeObserver === 'function' && stage
      ? new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry?.contentRect) return;
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            cssSizeRef.current = { width, height };
            paintFrame();
          }
        })
      : null;
    if (resizeObserver && stage) resizeObserver.observe(stage);

    const intersectionObserver = typeof IntersectionObserver === 'function' && stage
      ? new IntersectionObserver((entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          intersectingRef.current = visible;
          if (!visible) {
            stopLoop();
          } else if (!stateRef.current.settled) {
            startLoop();
          }
        })
      : null;
    if (intersectionObserver && stage) intersectionObserver.observe(stage);

    const mediaQuery = typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-reduced-motion: reduce)')
      : null;
    const handleMotionChange = () => {
      const reduced = Boolean(mediaQuery?.matches);
      reducedMotionRef.current = reduced;
      setReducedMotion(reduced);
      if (reduced) {
        stopLoop();
        stateRef.current = createInitialShelf3dState(targetIndexRef.current, itemsRef.current.length);
        paintFrame();
      }
    };
    mediaQuery?.addEventListener?.('change', handleMotionChange);

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopLoop();
      } else if (!stateRef.current.settled) {
        startLoop();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      mountedRef.current = false;
      didMountUpdateRef.current = false;
      stopLoop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      mediaQuery?.removeEventListener?.('change', handleMotionChange);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [paintFrame, startLoop, stopLoop]);

  useEffect(() => {
    if (!didMountUpdateRef.current) {
      didMountUpdateRef.current = true;
      return;
    }

    const listChanged = stateRef.current.hoverAmounts.length !== items.length;
    if (reducedMotion || listChanged) {
      stopLoop();
      hoveredIndexRef.current = -1;
      stateRef.current = createInitialShelf3dState(targetIndex, items.length);
      paintFrame();
      return;
    }

    if (Math.abs(stateRef.current.focusFloat - targetIndex) >= 0.002) {
      startLoop();
    } else {
      paintFrame();
    }
  }, [items, targetIndex, reducedMotion, hasPrevPage, hasNextPage, paintFrame, startLoop, stopLoop]);

  function handleMouseMove(event) {
    if (reducedMotionRef.current) return;
    const canvas = canvasRef.current;
    const logical = toLogicalPoint(canvas, event.clientX, event.clientY);
    if (!logical) return;

    const hit = hitTestBookshelfScene(sceneRef.current, logical.x, logical.y);
    const nextHovered = hit && !hit.isHero && !hit.isPageStub ? hit.index : -1;
    const { width, height } = cssSizeRef.current;
    const viewport = resolveShelfViewport(width, height);
    const normX = Math.max(-1, Math.min(1, (logical.x - LOGICAL_WIDTH / 2) / (viewport.logicalWidth / 2)));
    const normY = Math.max(-1, Math.min(1, (logical.y - LOGICAL_HEIGHT / 2) / (LOGICAL_HEIGHT / 2)));

    if (
      nextHovered !== hoveredIndexRef.current
      || Math.abs(normX * 0.4 - parallaxTargetRef.current.x) > 0.02
      || Math.abs(normY * 0.35 - parallaxTargetRef.current.y) > 0.02
    ) {
      hoveredIndexRef.current = nextHovered;
      parallaxTargetRef.current = { x: normX * 0.4, y: normY * 0.35 };
      startLoop();
    }
  }

  function handleMouseLeave() {
    if (hoveredIndexRef.current !== -1 || parallaxTargetRef.current.x !== 0 || parallaxTargetRef.current.y !== 0) {
      hoveredIndexRef.current = -1;
      parallaxTargetRef.current = { x: 0, y: 0 };
      if (!reducedMotionRef.current) {
        startLoop();
      }
    }
  }

  function handlePointerDown(event) {
    if (items.length <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    swipeStartRef.current = {
      pointerId: event.pointerId ?? 0,
      clientX: event.clientX,
      clientY: event.clientY,
    };
  }

  function handlePointerUp(event) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || items.length <= 1) return;
    if ((event.pointerId ?? 0) !== start.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      suppressNextClickRef.current = true;
      const step = dx < 0 ? 1 : -1;
      const nextIdx = (targetIndex + step + items.length) % items.length;
      const nextItem = items[nextIdx];
      if (nextItem) {
        onSelectId?.(nextItem.bank_item_id);
      }
    }
  }

  function handlePointerCancel() {
    swipeStartRef.current = null;
  }

  function handleClick(event) {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const canvas = canvasRef.current;
    const logical = toLogicalPoint(canvas, event.clientX, event.clientY);
    if (!logical) return;
    const hit = hitTestBookshelfScene(sceneRef.current, logical.x, logical.y);
    if (!hit) return;

    if (hit.isPageStub) {
      hoveredIndexRef.current = -1;
      if (hit.pageDirection === 'prev') {
        onPrevPage?.();
      } else if (hit.pageDirection === 'next') {
        onNextPage?.();
      }
      return;
    }

    if (hit.isHero) {
      onOpenItem?.(hit.bankItemId, measureHeroCoverRect(canvasRef.current, sceneRef.current));
    } else {
      hoveredIndexRef.current = -1;
      onSelectId?.(hit.bankItemId);
    }
  }

  function handleWheel(event) {
    if (items.length <= 1) return;
    const horizontalIntent = Math.abs(event.deltaX) > 18 || (event.shiftKey && Math.abs(event.deltaY) > 18);
    if (!horizontalIntent) return;
    const now = Date.now();
    if (now - wheelCooldownRef.current < 260) return;
    wheelCooldownRef.current = now;

    const delta = Math.abs(event.deltaX) >= Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const step = delta > 0 ? 1 : -1;
    const nextIdx = (targetIndex + step + items.length) % items.length;
    const nextItem = items[nextIdx];
    if (nextItem) {
      onSelectId?.(nextItem.bank_item_id);
    }
  }

  const activeItem = items[targetIndex] ?? null;
  const activeAppearance = activeItem ? resolveBinderAppearance(activeItem, targetIndex) : null;

  return (
    <div
      ref={stageRef}
      data-testid="bank-shelf-3d-stage"
      data-active-bank-id={activeItem?.bank_item_id ?? ''}
      data-binder-tone={activeAppearance?.tone ?? ''}
      data-book-count={items.length}
      data-shelf-motion={reducedMotion ? 'reduced' : 'animated'}
      className="bank-shelf-3d-stage"
    >
      <canvas
        ref={canvasRef}
        data-testid="bank-shelf-3d-canvas"
        aria-hidden="true"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClick={handleClick}
        onWheel={handleWheel}
        className="bank-shelf-3d-canvas"
      />
    </div>
  );
}
