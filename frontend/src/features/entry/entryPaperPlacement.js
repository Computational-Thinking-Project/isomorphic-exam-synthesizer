import { entryLayoutRect, fitEntryHeroPaper, fitEntryLoginPaper } from './entryPaperGeometry.js';
import { ENTRY_PAPER_MS, entryPaperKeyframes } from './entryPaperTiming.js';

export function visibleEntryRect(element, host) {
  if (!element?.getBoundingClientRect || !host?.getBoundingClientRect) return null;
  const box = element.getBoundingClientRect(), origin = host.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? {
    left: box.left - origin.left + (host.scrollLeft || 0), top: box.top - origin.top + (host.scrollTop || 0),
    width: box.width, height: box.height,
  } : null;
}

export function mountEntryPaper({ host, image, mode, transition, now = () => performance.now(),
  Observer = globalThis.ResizeObserver, win = globalThis.window, doc = globalThis.document }) {
  let animation, first = true, disposed = false, target;
  const anchor = host.querySelector('[data-login-paper-anchor]');
  const story = host.querySelector('[data-entry-story]');
  const cancel = () => { animation?.cancel(); animation = null; };
  const measure = () => {
    if (disposed) return;
    const anchorRect = entryLayoutRect(anchor, host);
    const storyRect = entryLayoutRect(story, host);
    const viewportHeight = win?.visualViewport?.height ?? win?.innerHeight;
    const hostTop = host.getBoundingClientRect?.().top ?? 0;
    const hostHeight = Number.isFinite(viewportHeight)
      ? Math.min(host.clientHeight, Math.max(0, viewportHeight - hostTop)) : host.clientHeight;
    const rect = mode === 'login'
      ? anchorRect && storyRect && fitEntryLoginPaper({ ...anchorRect, hostHeight, copyBottom: storyRect.top + storyRect.height })
      : fitEntryHeroPaper(host.clientWidth, host.clientHeight);
    if (!rect) { cancel(); target = null; first = false; image.style.visibility = 'hidden'; return; }
    if (target && ['left', 'top', 'width', 'height'].every((key) => Math.abs(target[key] - rect[key]) < .1)) return;
    cancel(); target = rect;
    Object.assign(image.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, visibility: 'visible' });
    const elapsed = transition ? Math.max(0, now() - transition.startedAt) : ENTRY_PAPER_MS;
    if (first && transition?.paper && !transition.instant && image.animate && elapsed < ENTRY_PAPER_MS && !doc?.hidden) {
      animation = image.animate(entryPaperKeyframes(transition.paper, rect), { duration: ENTRY_PAPER_MS, easing: 'linear' });
      animation.currentTime = elapsed;
    }
    first = false;
  };
  const visibility = () => {
    if (!animation || disposed) return;
    if (doc.hidden) animation.pause?.();
    else {
      const elapsed = Math.max(0, now() - transition.startedAt);
      if (elapsed >= ENTRY_PAPER_MS) cancel();
      else { animation.currentTime = elapsed; animation.play?.(); }
    }
  };
  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(host);
  if (anchor) observer?.observe(anchor);
  if (story) observer?.observe(story);
  win?.addEventListener('resize', measure);
  win?.addEventListener('scroll', measure, true);
  win?.visualViewport?.addEventListener('resize', measure);
  doc?.addEventListener('visibilitychange', visibility);
  return () => {
    disposed = true; cancel(); observer?.disconnect();
    win?.removeEventListener('resize', measure); doc?.removeEventListener('visibilitychange', visibility);
    win?.removeEventListener('scroll', measure, true);
    win?.visualViewport?.removeEventListener('resize', measure);
  };
}
