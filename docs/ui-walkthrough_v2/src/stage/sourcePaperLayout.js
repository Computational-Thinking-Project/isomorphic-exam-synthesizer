import { SOURCE_PAPER_PLACEMENT, SOURCE_PAPER_EDGE_PLACEMENT } from './sourcePaperTiming.js';
import { paperMoveProgress } from './paperTiming.js';

// Every pose shares the crop. Only the outer placement changes between screens;
// never center or contain each frame's changing alpha bbox.
export function fitSourcePaperRect({ width, height, safeTop = 0 }) {
  const bottom = Math.min(24, Math.max(14, height * .025));
  const available = Math.max(0, height - bottom - safeTop - 12);
  // The unfolding ribbon reaches source x=0. Register that edge to the viewport,
  // not the fan's x=110 or the centered content gutter. The prop is274/350 tall.
  const scale = Math.max(.01, Math.min(1.15, width / 1440, height * .36 / 350, available / 350));
  return { x: 0, y: height - bottom - 350 * scale,
    width: 1440 * scale, height: 350 * scale };
}

export function fitLibraryPaperRect({ width, height, columnLeft, columnWidth, listLeft, safeTop }) {
  // Match S02's centered1440px grid. Measured offsets override this fallback,
  // including when the CTA/heading dimensions change after fonts load.
  const contentWidth = Math.min(width, 1440);
  const padding = Math.min(72, Math.max(28, width * .05));
  const gap = Math.min(48, Math.max(24, width * .035));
  const contentLeft = Math.max(0, (width - 1440) / 2);
  const left = columnLeft ?? contentLeft + padding;
  const column = columnWidth ?? (contentWidth - 2 * padding - 11 * gap) * 5 / 12 + 4 * gap;
  const headingBottom = safeTop ?? Math.min(128, Math.max(92, height * .135))
    + Math.min(28, Math.max(8, height * .025))
    + Math.min(42, Math.max(32, width * .028)) * 1.12 + 20 + 48;
  const bottom = Math.min(24, Math.max(14, height * .025));
  // The5/7 grid supplies more room. A smaller optical bleed protects the larger
  // shadow: alpha begins42source pixels before the solid paper's left edge.
  const paperLeft = left - Math.min(24, Math.max(0, left - contentLeft - 44));
  const listStart = listLeft ?? left + column + gap;
  const desiredWidth = Math.max(0, listStart - 16 - paperLeft);
  // Visible paper is[110,60,652,294] in the1440x350 crop. Reserve24px
  // below controls, plus the full shadow/canvas below the visible paper foot.
  const scale = Math.max(.01, Math.min(1.1, desiredWidth / 542,
    Math.max(0, height - bottom - headingBottom - 24) / 290));
  return { x: paperLeft - 110 * scale, y: height - bottom - 350 * scale,
    width: 1440 * scale, height: 350 * scale };
}

function layoutOffset(node, stage) {
  let x = 0, y = 0;
  for (; node && node !== stage; node = node.offsetParent) {
    x += node.offsetLeft || 0; y += node.offsetTop || 0;
  }
  return { x, y };
}

export function readLibraryPaperLayout(stage) {
  const layout = { width: stage.clientWidth, height: stage.clientHeight };
  const column = stage.querySelector?.('[data-stage-present="true"] [data-library-column]');
  const controls = stage.querySelector?.('[data-stage-present="true"] [data-library-controls]');
  const list = stage.querySelector?.('[data-stage-present="true"] [data-library-list]');
  if (column?.clientWidth > 0) Object.assign(layout, {
    columnLeft: layoutOffset(column, stage).x, columnWidth: column.clientWidth,
  });
  if (controls?.offsetHeight > 0) layout.safeTop = layoutOffset(controls, stage).y + controls.offsetHeight;
  if (list?.clientWidth > 0) layout.listLeft = layoutOffset(list, stage).x;
  return layout;
}

export function fitEntryLandingRect(layout) {
  const target = fitLibraryPaperRect(layout);
  const scale = target.width / 1440;
  // Register the old fan's alpha>=160 [0,16,960,507] to the new visible
  // [110,60,652,294]. Left edge and paper foot agree; source shapes still differ.
  const oldScale = 234 * scale / 491;
  return { x: target.x + 110 * scale, y: target.y + 60 * scale - 16 * oldScale,
    width: 960 * oldScale, height: 540 * oldScale };
}

export function sourcePlacementKeyframes(previous, target) {
  const duration = SOURCE_PAPER_PLACEMENT.at(-1).at;
  // Bake both monotone placement curves into one compositor transform. These
  // keyframes are not image poses. Fixed20ms samples bound interpolation error,
  // while exact stop times make the horizontal edge lock deterministic.
  const times = [...new Set([
    ...Array.from({ length: Math.ceil(duration / 20) + 1 }, (_, i) => Math.min(duration, i * 20)),
    ...SOURCE_PAPER_PLACEMENT.map(point => point.at),
    ...SOURCE_PAPER_EDGE_PLACEMENT.map(point => point.at),
  ])].sort((a, b) => a - b);
  return times.map(at => {
    const progress = paperMoveProgress(at, SOURCE_PAPER_PLACEMENT);
    const edge = paperMoveProgress(at, SOURCE_PAPER_EDGE_PLACEMENT);
    return { offset: at / duration, easing: 'linear',
      transform: at === duration ? 'none'
        : `translate(${(previous.x - target.x) * (1 - edge)}px, ${(previous.y - target.y) * (1 - progress)}px) scale(${1 + (previous.width / target.width - 1) * (1 - progress)})` };
  });
}

export function mountSourcePaperPlacement({ stage, element, screen = 'S03', requested = false,
  previousRect, startedAt, onRect = () => {}, now = () => globalThis.performance.now(),
  Observer = globalThis.ResizeObserver, window: win = globalThis.window }) {
  const controls = stage.querySelector(screen === 'S02'
    ? '[data-stage-present="true"] [data-library-controls]'
    : '[data-stage-present="true"] [data-source-controls]');
  const column = screen === 'S02'
    ? stage.querySelector('[data-stage-present="true"] [data-library-column]') : null;
  let animation, first = true, lastTarget;
  const measure = () => {
    // Read layout offsets, not the transient translateY of the entering column.
    let safeTop = controls?.offsetHeight || 0;
    for (let node = controls; node && node !== stage; node = node.offsetParent) safeTop += node.offsetTop;
    const rect = screen === 'S02' ? fitLibraryPaperRect(readLibraryPaperLayout(stage))
      : fitSourcePaperRect({ width: stage.clientWidth, height: stage.clientHeight, safeTop });
    // ResizeObserver delivers an initial notification too. An unchanged target
    // must not cancel the FLIP started by the synchronous layout measurement.
    if (lastTarget && ['x', 'y', 'width', 'height'].every(key => Math.abs(lastTarget[key] - rect[key]) < .1)) return;
    animation?.cancel();
    Object.assign(element.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`,
      height: `${rect.height}px`, visibility: 'visible', transformOrigin: '0 0' });
    const elapsed = startedAt === undefined ? 0 : Math.max(0, now() - startedAt);
    const duration = SOURCE_PAPER_PLACEMENT.at(-1).at;
    if (first && screen === 'S03' && requested && previousRect && element.animate && elapsed < duration) {
      animation = element.animate(sourcePlacementKeyframes(previousRect, rect), { duration, easing: 'linear' });
      animation.currentTime = elapsed;
    }
    first = false; lastTarget = rect; onRect(rect);
  };
  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(stage); if (controls) observer?.observe(controls); if (column) observer?.observe(column);
  win?.addEventListener('resize', measure);
  return () => {
    if (animation && animation.playState !== 'finished' && element.getBoundingClientRect && stage.getBoundingClientRect) {
      const actual = element.getBoundingClientRect(), origin = stage.getBoundingClientRect();
      if (actual.width && actual.height) onRect({ x: actual.left - origin.left + (stage.scrollLeft || 0),
        y: actual.top - origin.top + (stage.scrollTop || 0), width: actual.width, height: actual.height });
    }
    observer?.disconnect(); win?.removeEventListener('resize', measure); animation?.cancel();
  };
}
