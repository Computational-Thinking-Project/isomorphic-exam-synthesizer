/**
 * Statistics chart color tokens — Warm Earthy × Minimal Editorial.
 * Roles (not random hues): brand yellow = main accent, terracotta = secondary,
 * caramel/brown = tertiary/supporting, warm gray = neutral, charcoal = strong contrast.
 * Only yellow / cream / orange / brown / warm-gray / charcoal families are allowed.
 */
export const CHART_TOKENS = {
  // Main accent
  yellow: '#F6B800',
  yellowLight: '#FFD45C',
  butter: '#FFF4CC',
  // Secondary accent
  terracotta: '#D9622B',
  terracottaLight: '#F28F5C',
  brick: '#B03A1A',
  // Tertiary / supporting
  caramel: '#C98A2B',
  brown: '#8A5A33',
  earth: '#5E3D26',
  sand: '#CBB994',
  // Neutral
  grayLight: '#B9AFA2',
  grayDark: '#7A7166',
  // Strong contrast
  charcoal: '#2B2622',
  nearBlack: '#1D1813',
  // Surfaces
  cream: '#FBF7EE',
  creamSoft: '#F3E6C8',
};

const T = CHART_TOKENS;

/** Rings drawn on the Deep Walnut overview band (light/warm tones for contrast). */
export const OVERVIEW_RING_COLORS = {
  in_progress_sessions: { color: T.yellow, track: 'rgba(246, 184, 0, 0.24)', text: '#FFCB2E' },
  approved_not_exported_sessions: { color: T.terracottaLight, track: 'rgba(242, 143, 92, 0.26)', text: '#F6A47A' },
  exported_sessions: { color: T.creamSoft, track: 'rgba(243, 230, 200, 0.22)', text: T.creamSoft },
};
