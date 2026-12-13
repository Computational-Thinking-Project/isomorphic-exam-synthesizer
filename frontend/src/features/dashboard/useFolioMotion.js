import { useLayoutEffect, useRef } from 'react';

// Animate layout deltas on the list items, leaving card hover transforms independent.
export default function useFolioMotion(listRef, items, removedId, page) {
  const previous = useRef(null);
  const running = useRef(new Map());
  useLayoutEffect(() => {
    const list = listRef?.current;
    const before = previous.current;
    const animations = running.current;
    if (!list || !list.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      previous.current = null;
      return;
    }
    const nodes = Array.from(list.querySelectorAll('[data-folio], .library-pagination'));
    const positions = new Map(nodes.map(node => [node, node.offsetTop]));
    previous.current = { positions, page, removedId };
    if (!before || page !== before.page || !(removedId || before.removedId)) return;
    for (const [node, top] of positions) {
      const oldTop = before.positions.get(node);
      if (oldTop === top) continue;
      const active = animations.get(node);
      const offset = active ? new DOMMatrix(getComputedStyle(node).transform).m42 : 0;
      active?.cancel();
      const start = oldTop == null ? { opacity: 0, transform: 'translateY(8px)' }
        : { transform: `translateY(${oldTop - top + offset}px)` };
      const animation = node.animate([start, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
      animations.set(node, animation);
      animation.onfinish = () => animations.delete(node);
    }
  }, [listRef, items, removedId, page]);
}
