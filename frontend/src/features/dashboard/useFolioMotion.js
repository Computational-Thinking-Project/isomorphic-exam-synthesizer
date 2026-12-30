import { useLayoutEffect, useRef } from 'react';

// Animate layout deltas on the list items, leaving card hover transforms independent.
export default function useFolioMotion(listRef, items, removedId, page) {
  const previous = useRef(null);
  const running = useRef(new WeakMap());

  // Fonts and viewport changes can resize cards without a React render.
  useLayoutEffect(() => {
    const results = listRef?.current?.querySelector('.library-results');
    if (!results?.getBoundingClientRect || !globalThis.ResizeObserver) return;
    const observer = new ResizeObserver(() => {
      const snapshot = previous.current;
      if (!snapshot || snapshot.removedId) return;
      snapshot.height = results.getBoundingClientRect().height;
      for (const node of snapshot.positions.keys()) snapshot.positions.set(node, node.offsetTop);
    });
    observer.observe(results);
    return () => observer.disconnect();
  }, [listRef]);

  useLayoutEffect(() => {
    const list = listRef?.current;
    const before = previous.current;
    const animations = running.current;
    const results = list?.querySelector('.library-results');
    if (!results?.getBoundingClientRect || !list.animate) return;
    // Reserve the outgoing slot until the next item arrives. The pager stays under the pointer.
    const samePage = before?.page === page;
    results.style.minHeight = removedId && samePage ? `${before.height}px` : '';
    const height = results.getBoundingClientRect().height;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      previous.current = { page, height, removedId, positions: new Map() };
      return;
    }
    const nodes = Array.from(list.querySelectorAll('[data-folio], .library-pagination'));
    const positions = new Map(nodes.map(node => [node, node.offsetTop]));
    previous.current = { positions, page, removedId, height };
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
