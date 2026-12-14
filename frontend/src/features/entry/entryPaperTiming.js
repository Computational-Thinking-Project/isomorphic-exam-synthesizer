export const ENTRY_LOGO_MS = 450;
export const HERO_TO_LIBRARY_CTA_MS = 420;
export const ENTRY_EASE = 'cubic-bezier(.22,1,.36,1)';
export const BANANA_EASE = 'cubic-bezier(0.65, 0, 0.18, 1)';

export function heroToLibraryCtaKeyframes(from, to) {
  const sx = to.width > 0 ? from.width / to.width : 1;
  const sy = to.height > 0 ? from.height / to.height : 1;
  return [
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})` },
    { transform: 'translate(0px, 0px) scale(1, 1)' },
  ];
}
