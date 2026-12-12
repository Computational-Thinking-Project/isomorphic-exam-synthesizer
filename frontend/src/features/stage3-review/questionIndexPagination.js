// Match stage3Review.css. Budget for the expanded label, two digits and a status icon
// even on pages without the selected question, so selecting never changes page size.
const STEP = 48 + 10;
const FIRST = 132 + 2 * 4;
const ARROWS = 2 * (44 + 10);
export const MAX_VISIBLE_QUESTIONS = 5;

export function questionCapacity(width, count) {
  if (count < 2) return Math.max(1, count);
  const capped = Math.min(count, MAX_VISIBLE_QUESTIONS);
  if (width <= 0) return capped;
  if (count <= MAX_VISIBLE_QUESTIONS && width >= FIRST + (count - 1) * STEP) {
    return count;
  }
  return Math.min(capped, Math.max(1, 1 + Math.floor((width - FIRST - ARROWS) / STEP)));
}

export function questionPage(index, capacity) {
  return Math.floor(Math.max(0, index) / capacity);
}
