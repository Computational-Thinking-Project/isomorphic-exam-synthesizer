// One timeline for alpha-frame playback, artwork movement and navigation deadline.
export const PAPER_TRANSITION_MS = 1100;
export const PAPER_HERO_MOVE_MS = 780;
export const PAPER_VIDEO_FPS = 30;
export const PAPER_VIDEO_FRAMES = 33;
export const PAPER_SOURCE_LAST_FRAME = 210;
export const PAPER_SAMPLE_INDICES = Object.freeze(Array.from({ length: PAPER_VIDEO_FRAMES },
  (_, index) => Math.round(index * PAPER_SOURCE_LAST_FRAME / (PAPER_VIDEO_FRAMES - 1))));

// Monotone Hermite timing: zero endpoint velocity, shared velocity at each join.
// CSS x controls 1/3 and 2/3 make each segment linear in time, not in distance.
export function motionProfile(stops) {
  const slopes = stops.slice(1).map(([t, p], i) => (p - stops[i][1]) / (t - stops[i][0]));
  const points = stops.map(([at, progress], i) => {
    let velocity = 0;
    if (i > 0 && i < stops.length - 1) {
      const a = at - stops[i - 1][0], b = stops[i + 1][0] - at;
      const w1 = 2 * b + a, w2 = b + 2 * a;
      velocity = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
    }
    return { at, progress, velocity, offset: at / stops.at(-1)[0] };
  });
  return Object.freeze(points.map((point, i) => {
    const next = points[i + 1];
    const span = next && (next.at - point.at) / (next.progress - point.progress);
    return Object.freeze({ ...point, easing: next
      ? `cubic-bezier(0.3333333333333333, ${point.velocity * span / 3}, 0.6666666666666666, ${1 - next.velocity * span / 3})`
      : 'linear' });
  }));
}

export const PAPER_HERO_MOTION = motionProfile([[0, 0], [120, .05], [420, .7], [660, .96], [780, 1]]);
export const PAPER_FOLD_MOTION = motionProfile([[0, 0], [150, .05], [650, .7], [950, .97], [1100, 1]]);

export function foldMoveKeyframes(previous, target) {
  return PAPER_FOLD_MOTION.map(({ progress: p, offset, easing }) => ({ offset, easing,
    transform: p === 1 ? 'none' : `translate(${(previous.left - target.left) * (1-p)}px, ${(previous.top - target.top) * (1-p)}px) scale(${1 + (previous.width / target.width - 1) * (1-p)}, ${1 + (previous.height / target.height - 1) * (1-p)})` }));
}

// Also used by the geometry evidence/tests; WAAPI uses the same polynomial via easing.
export function paperMoveProgress(elapsed, profile) {
  if (elapsed <= 0) return 0;
  const end = profile.at(-1);
  if (elapsed >= end.at) return 1;
  const i = profile.findIndex(point => point.at > elapsed) - 1;
  const a = profile[i], b = profile[i + 1], dt = b.at - a.at, u = (elapsed - a.at) / dt;
  return (2*u**3 - 3*u**2 + 1)*a.progress + (u**3 - 2*u**2 + u)*dt*a.velocity
    + (-2*u**3 + 3*u**2)*b.progress + (u**3 - u**2)*dt*b.velocity;
}
