export const ENTRY_PAPER_MS = 780;
export const ENTRY_LOGO_MS = 450;
export const ENTRY_CARD_MS = 520;
export const HERO_TO_LIBRARY_CTA_MS = 420;
export const ENTRY_EASE = 'cubic-bezier(.22,1,.36,1)';
export const BANANA_EASE = 'cubic-bezier(0.65, 0, 0.18, 1)';

// The same monotone Hermite profile as walkthrough PAPER_HERO_MOTION.
const stops = [[0, 0], [120, .05], [420, .7], [660, .96], [780, 1]];
const slopes = stops.slice(1).map(([time, progress], i) => (progress - stops[i][1]) / (time - stops[i][0]));
export const ENTRY_PAPER_PROFILE = stops.map(([time, progress], i) => {
  const a = i > 0 ? time - stops[i - 1][0] : 0;
  const b = i < stops.length - 1 ? stops[i + 1][0] - time : 0;
  const velocity = a && b ? (3 * (a + b)) / ((2 * b + a) / slopes[i - 1] + (b + 2 * a) / slopes[i]) : 0;
  return { time, progress, velocity, offset: time / ENTRY_PAPER_MS };
}).map((point, i, points) => {
  const next = points[i + 1];
  const span = next && (next.time - point.time) / (next.progress - point.progress);
  return { ...point, easing: next
    ? `cubic-bezier(0.3333333333333333, ${point.velocity * span / 3}, 0.6666666666666666, ${1 - next.velocity * span / 3})`
    : 'linear' };
});

export function entryPaperKeyframes(from, to) {
  return ENTRY_PAPER_PROFILE.map(({ progress, offset, easing }) => ({
    offset, easing,
    transform: progress === 1 ? 'none' : `translate(${(from.left - to.left) * (1 - progress)}px, ${(from.top - to.top) * (1 - progress)}px) scale(${1 + (from.width / to.width - 1) * (1 - progress)}, ${1 + (from.height / to.height - 1) * (1 - progress)})`,
  }));
}

// Finite sampled damped spring for the decorative CTA bridge, no motion runtime.
export function entryCtaKeyframes(from, to) {
  const duration = 520, damping = 31 / (2 * .9), omega = Math.sqrt(300 / .9 - damping * damping);
  return Array.from({ length: 34 }, (_, index) => {
    const offset = index / 33, time = offset * duration / 1000;
    const progress = index === 33 ? 1 : 1 - Math.exp(-damping * time) * (Math.cos(omega * time) + damping / omega * Math.sin(omega * time));
    return {
      offset,
      transform: `translate(${(from.left - to.left) * (1 - progress)}px, ${(from.top - to.top) * (1 - progress)}px) scale(${1 + (from.width / to.width - 1) * (1 - progress)}, ${1 + (from.height / to.height - 1) * (1 - progress)})`,
      opacity: Math.max(0, 1 - Math.max(0, offset * duration - 160) / 200),
    };
  });
}

export function heroToLibraryCtaKeyframes(from, to) {
  const sx = to.width > 0 ? from.width / to.width : 1;
  const sy = to.height > 0 ? from.height / to.height : 1;
  return [
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})` },
    { transform: 'translate(0px, 0px) scale(1, 1)' },
  ];
}
