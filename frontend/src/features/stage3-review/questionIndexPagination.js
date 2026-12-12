// Match stage3Review.css. Budget for the expanded label, two digits and a status icon
// even on pages without the selected question, so selecting never changes page size.
const STEP = 48 + 10;
const FIRST = 132 + 2 * 4;
const ARROWS = 2 * (44 + 10);

export function questionCapacity(width, count) {
  if (count < 2 || width <= 0 || width >= FIRST + (count - 1) * STEP) {
    return Math.max(1, count);
  }
  return Math.max(1, 1 + Math.floor((width - FIRST - ARROWS) / STEP));
}

export function questionPage(index, capacity) {
  return Math.floor(Math.max(0, index) / capacity);
}
