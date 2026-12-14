import { entryLayoutRect } from '../entry/entryPaperGeometry.js';

export function fitLibraryPaper({ width, height, columnLeft, columnWidth, listLeft, safeTop }) {
  if (![width, height, columnLeft, columnWidth, listLeft, safeTop].every(Number.isFinite)
    || width <= 0 || columnWidth <= 0 || height <= 0) return null;
  const paperLeft = columnLeft;
  const bottom = Math.min(28, Math.max(16, height * .03));
  const maxArtworkWidth = Math.min(columnWidth, listLeft - 64 - paperLeft);
  const scale = Math.min(.80, maxArtworkWidth / 542, (height - bottom - safeTop - 24) / 290);
  if (scale < 0.35) return null;
  const maxTop = height - bottom - 350 * scale;
  const minTop = safeTop + 24 - 60 * scale;
  const preferredTop = safeTop + 52 - 21 * scale;
  const top = Math.min(maxTop, Math.max(minTop, preferredTop));
  return { left: paperLeft - 110 * scale, top, width: 1440 * scale, height: 350 * scale };
}

export function fitLibraryLanding(rect) {
  if (!rect) return null;
  const scale = rect.width / 1440;
  const oldScale = 234 * scale / 491;
  return { left: rect.left + 110 * scale, top: rect.top + 60 * scale - 16 * oldScale,
    width: 960 * oldScale, height: 540 * oldScale };
}

export function readLibraryLayout(host, win = globalThis.window) {
  const column = entryLayoutRect(host.querySelector('[data-library-column]'), host);
  const controls = entryLayoutRect(host.querySelector('[data-library-controls]'), host);
  const list = entryLayoutRect(host.querySelector('[data-library-list]'), host);
  if (!column || !controls || !list) return null;
  const viewportHeight = win?.visualViewport?.height ?? win?.innerHeight;
  const hostTop = host.getBoundingClientRect?.().top ?? 0;
  const height = Number.isFinite(viewportHeight)
    ? Math.min(host.clientHeight, Math.max(0, viewportHeight - hostTop)) : host.clientHeight;
  return fitLibraryPaper({ width: host.clientWidth, height, columnLeft: column.left,
    columnWidth: column.width, listLeft: list.left, safeTop: controls.top + controls.height });
}

export function mountLibraryPlacement({ host, element, landing = false, transition, onRect = () => {},
  keyframes, now = () => performance.now(), Observer = globalThis.ResizeObserver,
  win = globalThis.window, doc = globalThis.document }) {
  let first = true, target, animation, disposed = false;
  const measure = () => {
    if (disposed) return;
    const poster = readLibraryLayout(host, win);
    const rect = landing ? fitLibraryLanding(poster) : poster;
    if (!rect) { animation?.cancel(); target = null; first = false; element.style.visibility = 'hidden'; return; }
    if (target && Object.keys(rect).every((key) => Math.abs(target[key] - rect[key]) < .1)) return;
    animation?.cancel();
    target = rect;
    Object.assign(element.style, Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, `${value}px`])));
    element.style.visibility = 'visible';
    const elapsed = transition ? Math.max(0, now() - transition.startedAt) : 1100;
    if (first && transition?.paper && keyframes && element.animate && elapsed < 1100 && !doc?.hidden) {
      animation = element.animate(keyframes(transition.paper, rect), { duration: 1100, easing: 'linear' });
      animation.currentTime = elapsed;
    }
    first = false;
    onRect(rect);
  };
  const visibility = () => {
    if (!animation) return;
    if (doc.hidden) animation.pause?.();
    else if (now() - transition.startedAt >= 1100) animation.cancel();
    else { animation.currentTime = now() - transition.startedAt; animation.play?.(); }
  };
  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(host);
  for (const selector of ['[data-library-column]', '[data-library-controls]', '[data-library-list]']) {
    const node = host.querySelector(selector); if (node) observer?.observe(node);
  }
  win?.addEventListener('resize', measure);
  win?.addEventListener('scroll', measure, true);
  win?.visualViewport?.addEventListener('resize', measure);
  doc?.addEventListener('visibilitychange', visibility);
  return () => {
    disposed = true; observer?.disconnect(); animation?.cancel();
    win?.removeEventListener('resize', measure); win?.removeEventListener('scroll', measure, true);
    win?.visualViewport?.removeEventListener('resize', measure);
    doc?.removeEventListener('visibilitychange', visibility);
  };
}
