export const PAPER_EASE = [0.22, 1, 0.36, 1];
export const LIBRARY_TIMING = Object.freeze({
  heading: 0.36, toolbar: 0.48, rows: 0.64, stagger: 0.1, reveal: 0.5,
});

// Dedicated library arrival; do not add these delays to filter/search interactions.
export function libraryReveal(delay, instant = false, axis = 'y', distance = 20) {
  return {
    enter: { opacity: instant ? 1 : 0, [axis]: instant ? 0 : distance },
    center: { opacity: 1, [axis]: 0,
      transition: { duration: instant ? 0 : LIBRARY_TIMING.reveal, delay: instant ? 0 : delay, ease: PAPER_EASE } },
    exit: { opacity: 0, [axis]: 0, transition: { duration: instant ? 0 : 0.2 } },
  };
}

export const SCREEN_TRANSITION = {
  duration: 0.48,
  ease: PAPER_EASE,
};

export const PROP_TRANSITION = {
  duration: 0.56,
  ease: PAPER_EASE,
};

export const steadySourcePane = {
  enter: { opacity: 1, x: 0, y: 0, scale: 1 },
  center: { opacity: 1, x: 0, y: 0, scale: 1, transition: { duration: 0 } },
  exit: { opacity: 0, x: 0, y: 0, transition: { duration: 0 } },
};
export function sourcePaneReveal(side) {
  return {
    enter: { opacity: 0, x: 0, y: side === 'left' ? 10 : 16, scale: 1 },
    center: { opacity: 1, x: 0, y: 0, scale: 1,
      transition: { delay: side === 'left' ? .12 : .18, duration: .28, ease: PAPER_EASE } },
    exit: { opacity: 0, x: 0, y: -6, transition: { duration: .18, ease: PAPER_EASE } },
  };
}

export const CTA_LAYOUT_TRANSITION = {
  type: 'spring',
  stiffness: 300,
  damping: 31,
  mass: 0.9,
};

export const SCREEN_ORDER = ['S00', 'S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'SUMMARY'];

export function getNavDirection(fromScreen, toScreen) {
  const fromIdx = SCREEN_ORDER.indexOf(fromScreen);
  const toIdx = SCREEN_ORDER.indexOf(toScreen);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return 1;
  return toIdx > fromIdx ? 1 : -1;
}

export const stageScreenVariants = {
  enter: (direction = 1) => ({
    opacity: 0,
    x: direction * 20,
    transition: SCREEN_TRANSITION,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: SCREEN_TRANSITION,
  },
  exit: (direction = 1) => ({
    opacity: 0,
    x: direction * -20,
    transition: { duration: 0.34, ease: PAPER_EASE },
  }),
};

export const sheetLeftVariants = {
  enter: (direction = 1) => ({
    opacity: 0,
    x: direction * 26,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.48, ease: PAPER_EASE },
  },
  exit: (direction = 1) => ({
    opacity: 0,
    x: direction * -26,
    transition: { duration: 0.32, ease: PAPER_EASE },
  }),
};

export const sheetRightVariants = {
  enter: (direction = 1) => ({
    opacity: 0,
    x: direction * 36,
    scale: 0.988,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: { duration: 0.52, ease: PAPER_EASE },
  },
  exit: (direction = 1) => ({
    opacity: 0,
    x: direction * -36,
    scale: 0.988,
    transition: { duration: 0.34, ease: PAPER_EASE },
  }),
};

export const bezelSettleVariants = {
  enter: {
    opacity: 0,
    y: 22,
    scale: 0.975,
  },
  center: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.52, ease: PAPER_EASE },
  },
  exit: {
    opacity: 0,
    y: -18,
    scale: 0.975,
    transition: { duration: 0.32, ease: PAPER_EASE },
  },
};

export const propBottomLeftVariants = {
  enter: {
    opacity: 0,
    x: -54,
    y: 34,
    scale: 0.95,
  },
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    transition: PROP_TRANSITION,
  },
  exit: {
    opacity: 0,
    x: -72,
    y: 26,
    scale: 0.94,
    transition: { duration: 0.36, ease: PAPER_EASE },
  },
};

export const propTopRightVariants = {
  enter: {
    opacity: 0,
    x: 46,
    y: -30,
    scale: 0.94,
  },
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    transition: { duration: 0.58, delay: 0.05, ease: PAPER_EASE },
  },
  exit: {
    opacity: 0,
    x: 56,
    y: -24,
    scale: 0.93,
    transition: { duration: 0.34, ease: PAPER_EASE },
  },
};

export const propBottomRightVariants = {
  enter: {
    opacity: 0,
    x: 64,
    y: 30,
    rotate: 2.2,
    scale: 0.95,
  },
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    rotate: 0,
    scale: 1,
    transition: PROP_TRANSITION,
  },
  exit: {
    opacity: 0,
    x: 72,
    y: 24,
    rotate: -1.5,
    scale: 0.94,
    transition: { duration: 0.34, ease: PAPER_EASE },
  },
};

export const propBottomRibbonVariants = {
  enter: {
    opacity: 0,
    y: 42,
    scaleX: 0.985,
  },
  center: {
    opacity: 1,
    y: 0,
    scaleX: 1,
    transition: { duration: 0.56, delay: 0.06, ease: PAPER_EASE },
  },
  exit: {
    opacity: 0,
    y: 48,
    scaleX: 0.985,
    transition: { duration: 0.32, ease: PAPER_EASE },
  },
};

export const dialStageVariants = {
  enter: {
    opacity: 0,
    scale: 0.92,
    rotate: -14,
  },
  center: {
    opacity: 1,
    scale: 1,
    rotate: 0,
    transition: { duration: 0.62, delay: 0.04, ease: PAPER_EASE },
  },
  exit: {
    opacity: 0,
    scale: 0.92,
    rotate: 10,
    transition: { duration: 0.32, ease: PAPER_EASE },
  },
};
