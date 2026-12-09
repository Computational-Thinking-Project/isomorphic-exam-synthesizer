import { entryLayoutRect } from '../entry/entryPaperGeometry.js';
import { paperMoveProgress } from './paperTiming.js';
import { SOURCE_PAPER_PLACEMENT, SOURCE_PAPER_EDGE_PLACEMENT } from './sourcePaperTiming.js';

// Every pose shares the 1440x350 crop. Only outer placement changes between screens;
// never center or contain each frame's changing alpha bbox.
export function fitSourcePaperRect({ width, height, safeTop = 0 }) {
  if (![width, height, safeTop].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  const bottom = Math.min(24, Math.max(14, height * 0.025));
  const available = Math.max(0, height - bottom - safeTop - 12);
  // The unfolding ribbon reaches source left=0. Register that edge to the viewport,
  // not the fan's x=110 or the centered content gutter.
  const scale = Math.max(0.01, Math.min(1.15, width / 1440, (height * 0.36) / 350, available / 350));
  return {
    left: 0,
    top: height - bottom - 350 * scale,
    width: 1440 * scale,
    height: 350 * scale,
  };
}

export function readSourceLayout(host, win = globalThis.window) {
  if (!host) return null;
  const controls = entryLayoutRect(host.querySelector?.('[data-source-controls]'), host);
  const safeTop = controls ? controls.top + controls.height : 0;
  const viewportHeight = win?.visualViewport?.height ?? win?.innerHeight;
  const hostTop = host.getBoundingClientRect?.().top ?? 0;
  const height = Number.isFinite(viewportHeight)
    ? Math.min(host.clientHeight, Math.max(0, viewportHeight - hostTop))
    : host.clientHeight;
  return fitSourcePaperRect({ width: host.clientWidth, height, safeTop });
}

export function sourcePlacementKeyframes(previous, target) {
  const duration = SOURCE_PAPER_PLACEMENT.at(-1).at;
  // Bake both monotone placement curves into one compositor transform.
  // Fixed 20ms samples bound interpolation error while exact stop times lock x=0 at 912.5ms.
  const times = [...new Set([
    ...Array.from({ length: Math.ceil(duration / 20) + 1 }, (_, i) => Math.min(duration, i * 20)),
    ...SOURCE_PAPER_PLACEMENT.map((point) => point.at),
    ...SOURCE_PAPER_EDGE_PLACEMENT.map((point) => point.at),
  ])].sort((a, b) => a - b);
  return times.map((at) => {
    const progress = paperMoveProgress(at, SOURCE_PAPER_PLACEMENT);
    const edge = paperMoveProgress(at, SOURCE_PAPER_EDGE_PLACEMENT);
    return {
      offset: at / duration,
      easing: 'linear',
      transform: at === duration
        ? 'none'
        : `translate(${(previous.left - target.left) * (1 - edge)}px, ${(previous.top - target.top) * (1 - progress)}px) scale(${1 + (previous.width / target.width - 1) * (1 - progress)})`,
    };
  });
}

export function mountSourcePaperPlacement({
  host,
  element,
  requested = false,
  previousRect,
  startedAt,
  onRect = () => {},
  now = () => globalThis.performance.now(),
  Observer = globalThis.ResizeObserver,
  win = globalThis.window,
  doc = globalThis.document,
}) {
  const duration = SOURCE_PAPER_PLACEMENT.at(-1).at;
  let animation;
  let first = true;
  let lastTarget = null;
  let disposed = false;

  const measure = () => {
    if (disposed) return;
    const rect = readSourceLayout(host, win);
    if (!rect) {
      animation?.cancel();
      animation = null;
      lastTarget = null;
      first = false;
      element.style.visibility = 'hidden';
      return;
    }
    if (lastTarget && ['left', 'top', 'width', 'height'].every((key) => Math.abs(lastTarget[key] - rect[key]) < 0.1)) {
      return;
    }
    animation?.cancel();
    animation = null;
    lastTarget = rect;
    Object.assign(element.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      visibility: 'visible',
      transformOrigin: '0 0',
    });
    const elapsed = startedAt === undefined ? 0 : Math.max(0, now() - startedAt);
    if (first && requested && previousRect && element.animate && elapsed < duration && !doc?.hidden) {
      animation = element.animate(sourcePlacementKeyframes(previousRect, rect), { duration, easing: 'linear' });
      animation.currentTime = elapsed;
    }
    first = false;
    onRect(rect);
  };

  const visibility = () => {
    if (!animation) return;
    const elapsed = startedAt === undefined ? duration : now() - startedAt;
    if (doc?.hidden) animation.pause?.();
    else if (elapsed >= duration) animation.cancel();
    else {
      animation.currentTime = Math.max(0, elapsed);
      animation.play?.();
    }
  };

  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(host);
  const controls = host.querySelector?.('[data-source-controls]');
  if (controls) observer?.observe(controls);
  win?.addEventListener('resize', measure);
  win?.addEventListener('scroll', measure, true);
  win?.visualViewport?.addEventListener('resize', measure);
  doc?.addEventListener('visibilitychange', visibility);

  return () => {
    disposed = true;
    observer?.disconnect();
    win?.removeEventListener('resize', measure);
    win?.removeEventListener('scroll', measure, true);
    win?.visualViewport?.removeEventListener('resize', measure);
    doc?.removeEventListener('visibilitychange', visibility);
    animation?.cancel();
  };
}

/**
 * Anchors the S03 Warm Wooden Desk Intake Tray inside the bottom-left 4-column pocket
 * aligned flush with `[data-source-controls]`, leaving the 8-column right reader full-height.
 */
export function fitSourceTrayRect({ hostWidth, hostHeight, controlsRect }) {
  if (![hostWidth, hostHeight].every(Number.isFinite) || hostWidth <= 0 || hostHeight <= 0) {
    return null;
  }
  const bottom = Math.min(28, Math.max(16, hostHeight * 0.025));
  const hasControls = controlsRect
    && [controlsRect.left, controlsRect.top, controlsRect.width, controlsRect.height].every(Number.isFinite)
    && controlsRect.width > 0;
  const left = hasControls ? controlsRect.left : Math.min(64, Math.max(28, hostWidth * 0.045));
  const width = hasControls ? controlsRect.width : Math.min(440, hostWidth * 0.31);
  const safeTop = hasControls ? controlsRect.top + controlsRect.height : hostHeight * 0.58;
  const available = hostHeight - bottom - safeTop - 16;
  if (available < 88) return null;
  const trayHeight = Math.min(205, Math.max(112, available));
  return {
    left,
    top: hostHeight - bottom - trayHeight,
    width,
    height: trayHeight,
  };
}

export function mountSourceTrayPlacement({
  host,
  element,
  onRect = () => {},
  Observer = globalThis.ResizeObserver,
  win = globalThis.window,
}) {
  let lastTarget = null;
  let disposed = false;

  const measure = () => {
    if (disposed || !host || !element) return;
    const viewportHeight = win?.visualViewport?.height ?? win?.innerHeight;
    const hostTop = host.getBoundingClientRect?.().top ?? 0;
    const hostHeight = Number.isFinite(viewportHeight)
      ? Math.min(host.clientHeight, Math.max(0, viewportHeight - hostTop))
      : host.clientHeight;
    const controlsRect = entryLayoutRect(host.querySelector?.('[data-source-controls]'), host);
    const rect = fitSourceTrayRect({ hostWidth: host.clientWidth, hostHeight, controlsRect });
    if (!rect) {
      lastTarget = null;
      element.style.visibility = 'hidden';
      return;
    }
    if (lastTarget && ['left', 'top', 'width', 'height'].every((key) => Math.abs(lastTarget[key] - rect[key]) < 0.1)) {
      return;
    }
    lastTarget = rect;
    Object.assign(element.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      visibility: 'visible',
      transformOrigin: '0 0',
    });
    onRect(rect);
  };

  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(host);
  const controls = host?.querySelector?.('[data-source-controls]');
  if (controls) observer?.observe(controls);
  win?.addEventListener('resize', measure);
  win?.addEventListener('scroll', measure, true);
  win?.visualViewport?.addEventListener('resize', measure);

  return () => {
    disposed = true;
    observer?.disconnect();
    win?.removeEventListener('resize', measure);
    win?.removeEventListener('scroll', measure, true);
    win?.visualViewport?.removeEventListener('resize', measure);
  };
}
