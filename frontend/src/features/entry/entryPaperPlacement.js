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
  const syncHeroMetrics = (rect) => {
    if (mode !== 'hero' || !host.style?.setProperty || !rect) return;
    const stage = host.querySelector?.('.entry-stage');
    const stageRect = stage?.getBoundingClientRect?.();
    const hostRect = host.getBoundingClientRect?.();
    const sheetEl = image.querySelector?.('.epa-sheet--original');
    const sheetRect = sheetEl?.getBoundingClientRect?.();
    const row3Tag = image.querySelector?.('.epa-sheet--original .epa-row:nth-child(3) .epa-row-tag');
    const row3Rect = row3Tag?.getBoundingClientRect?.();
    const headlineTop = host.querySelector?.('.entry-headline-top');
    const headlineRect = headlineTop?.getBoundingClientRect?.();

    const stageTop = stage?.offsetTop || 0;
    const stack = image.querySelector?.('.epa-stage');
    const title = host.querySelector?.('#login-intro-heading');
    if (stack?.offsetWidth && title && stageRect) {
      const titleBox = title.getBoundingClientRect();
      const top = titleBox.bottom - hostRect.top + 44;
      const available = stageRect.bottom - hostRect.top - top - 52;
      const scale = Math.max(0, Math.min(0.75, available / stack.offsetHeight,
        stageRect.width * 0.39 / stack.offsetWidth));
      const left = stageRect.left - hostRect.left + stageRect.width * 0.27 - stack.offsetWidth * scale / 2;
      stack.style.setProperty('--swap-x', `${left - rect.left - stack.offsetLeft}px`);
      stack.style.setProperty('--swap-y', `${top - rect.top - stack.offsetTop}px`);
      stack.style.setProperty('--swap-scale', String(scale));
      return;
    }
    const sheetTop = sheetRect && stageRect && sheetRect.height > 0
      ? Math.max(0, sheetRect.top - stageRect.top)
      : Math.max(0, rect.top + rect.height * 0.055 - stageTop);
    const sheetHeight = sheetRect && sheetRect.height > 0 ? sheetRect.height : rect.height * 0.89;
    const row3Bottom = row3Rect && stageRect && row3Rect.height > 0
      ? Math.max(0, row3Rect.bottom - stageRect.top)
      : sheetTop + sheetHeight * 0.775;
    const sheetLeft = sheetRect && hostRect && sheetRect.width > 0
      ? Math.max(0, sheetRect.left - hostRect.left)
      : rect.left + rect.width * 0.33;

    host.style.setProperty('--hero-sheet-top', `${sheetTop.toFixed(2)}px`);
    host.style.setProperty('--hero-row3-bottom', `${row3Bottom.toFixed(2)}px`);
    host.style.setProperty('--hero-sheet-left', `${sheetLeft.toFixed(2)}px`);
    if (headlineRect && headlineRect.width > 0) {
      host.style.setProperty('--hero-headline-width', `${headlineRect.width.toFixed(2)}px`);
    }
  };
  const measure = () => {
    if (disposed) return;
    const anchorRect = entryLayoutRect(anchor, host);
    const storyRect = entryLayoutRect(story, host);
    const viewportHeight = win?.visualViewport?.height ?? win?.innerHeight;
    const hostTop = host.getBoundingClientRect?.().top ?? 0;
    const hostHeight = Number.isFinite(viewportHeight)
      ? Math.min(host.clientHeight, Math.max(0, viewportHeight - hostTop)) : host.clientHeight;
    const stage = mode === 'hero' ? host.querySelector?.('.entry-stage') : null;
    const header = mode === 'hero' ? host.querySelector?.('.entry-header') : null;
    const heroHeight = stage && stage.offsetHeight > 0
      ? stage.offsetHeight + (header?.offsetHeight || 0)
      : host.clientHeight;
    const rect = mode === 'login'
      ? anchorRect && storyRect && fitEntryLoginPaper({ ...anchorRect, hostHeight, copyBottom: storyRect.top + storyRect.height })
      : fitEntryHeroPaper(host.clientWidth, heroHeight);
    if (!rect) { cancel(); target = null; first = false; image.style.visibility = 'hidden'; return; }
    if (target && ['left', 'top', 'width', 'height'].every((key) => Math.abs(target[key] - rect[key]) < .1)) {
      syncHeroMetrics(rect);
      return;
    }
    cancel(); target = rect;
    Object.assign(image.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, visibility: 'visible' });
    syncHeroMetrics(rect);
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
  doc?.fonts?.ready?.then?.(() => {
    if (!disposed) {
      target = null;
      measure();
    }
  });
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
    host.style?.removeProperty?.('--hero-sheet-top');
    host.style?.removeProperty?.('--hero-row3-bottom');
    host.style?.removeProperty?.('--hero-sheet-left');
    host.style?.removeProperty?.('--hero-headline-width');
    win?.removeEventListener('resize', measure); doc?.removeEventListener('visibilitychange', visibility);
    win?.removeEventListener('scroll', measure, true);
    win?.visualViewport?.removeEventListener('resize', measure);
  };
}
