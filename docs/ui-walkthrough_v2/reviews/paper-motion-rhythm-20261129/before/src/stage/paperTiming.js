// One timeline for alpha-frame playback, artwork movement and navigation deadline.
export const PAPER_TRANSITION_MS = 1100;
export const PAPER_HERO_MOVE_MS = 620;
export const PAPER_VIDEO_FPS = 30;
export const PAPER_VIDEO_FRAMES = 33;
export const PAPER_SOURCE_LAST_FRAME = 210;
export const PAPER_SAMPLE_INDICES = Object.freeze(Array.from({ length: PAPER_VIDEO_FRAMES },
  (_, index) => Math.round(index * PAPER_SOURCE_LAST_FRAME / (PAPER_VIDEO_FRAMES - 1))));
