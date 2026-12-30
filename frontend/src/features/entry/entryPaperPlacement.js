import { entryLayoutRect, fitEntryHeroPaper } from './entryPaperGeometry.js';

export function visibleEntryRect(element, host) {
  if (!element?.getBoundingClientRect || !host?.getBoundingClientRect) return null;
  const box = element.getBoundingClientRect(), origin = host.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? {
    left: box.left - origin.left + (host.scrollLeft || 0), top: box.top - origin.top + (host.scrollTop || 0),
    width: box.width, height: box.height,
  } : null;
}

export function mountEntryPaper({ host, image, Observer = globalThis.ResizeObserver,
  win = globalThis.window, doc = globalThis.document }) {
  let disposed = false;
  const story = host.querySelector('[data-entry-story]');
  const syncHeroMetrics = (rect) => {
    if (!host.style?.setProperty || !rect) return;
    const stage = host.querySelector?.('.entry-stage');
    const stageRect = stage?.getBoundingClientRect?.();
    const hostRect = host.getBoundingClientRect?.();
    const sheetRect = entryLayoutRect(image.querySelector?.('.epa-sheet--original'), host);
    const row3Tag = image.querySelector?.('.epa-sheet--original .epa-row:nth-child(3) .epa-row-tag');
    const row3Rect = entryLayoutRect(row3Tag, host);
    const headlineTop = host.querySelector?.('.entry-headline-top');
    const headlineRect = headlineTop?.getBoundingClientRect?.();

    const stageTop = stage?.offsetTop || 0;
    const stack = image.querySelector?.('.epa-stage');
    const title = host.querySelector?.('#login-intro-heading');
    if (stack?.offsetWidth && title && stageRect) {
      const titleBox = entryLayoutRect(title, host);
      if (!titleBox) return;
      const top = titleBox.top + titleBox.height + 44;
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
      ? Math.max(0, sheetRect.top - stageTop)
      : Math.max(0, rect.top + rect.height * 0.055 - stageTop);
    const sheetHeight = sheetRect && sheetRect.height > 0 ? sheetRect.height : rect.height * 0.89;
    const row3Bottom = row3Rect && stageRect && row3Rect.height > 0
      ? Math.max(0, row3Rect.top + row3Rect.height - stageTop)
      : sheetTop + sheetHeight * 0.775;
    const sheetLeft = sheetRect && hostRect && sheetRect.width > 0
      ? Math.max(0, sheetRect.left)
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
    const stage = host.querySelector('.entry-stage');
    const header = host.querySelector('.entry-header');
    const heroHeight = stage && stage.offsetHeight > 0
      ? stage.offsetHeight + (header?.offsetHeight || 0)
      : host.clientHeight;
    const rect = fitEntryHeroPaper(host.clientWidth, heroHeight);
    if (!rect) return;
    Object.assign(image.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, visibility: 'visible' });
    syncHeroMetrics(rect);
  };
  measure();
  doc?.fonts?.ready?.then?.(measure);
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(host);
  const stage = host.querySelector('.entry-stage');
  if (stage) observer?.observe(stage);
  if (story) observer?.observe(story);
  win?.addEventListener('resize', measure);
  win?.visualViewport?.addEventListener('resize', measure);
  return () => {
    disposed = true; observer?.disconnect();
    host.style?.removeProperty?.('--hero-sheet-top');
    host.style?.removeProperty?.('--hero-row3-bottom');
    host.style?.removeProperty?.('--hero-sheet-left');
    host.style?.removeProperty?.('--hero-headline-width');
    win?.removeEventListener('resize', measure);
    win?.visualViewport?.removeEventListener('resize', measure);
  };
}
