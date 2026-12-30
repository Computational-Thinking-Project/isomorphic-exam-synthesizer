import { useEffect, useRef, useState } from 'react';

/**
 * Tracks the currently visible source question inside the Review Desk reader
 * via IntersectionObserver, avoiding scroll-event re-render storms.
 */
export function useQuestionScrollSpy({ scrollRootRef, questionIds, enabled = true }) {
  const [activeId, setActiveId] = useState(() => questionIds[0] ?? null);
  const manualTargetRef = useRef(null);
  const manualTimerRef = useRef(null);

  useEffect(() => {
    if (!questionIds.length) {
      setActiveId(null);
      return;
    }
    setActiveId((previous) => (previous && questionIds.includes(previous) ? previous : questionIds[0]));
  }, [questionIds]);

  useEffect(() => () => {
    if (manualTimerRef.current) clearTimeout(manualTimerRef.current);
  }, []);

  useEffect(() => {
    const root = scrollRootRef?.current;
    if (!enabled || !root || !questionIds.length || typeof IntersectionObserver !== 'function') {
      return undefined;
    }

    const targets = questionIds
      .map((id) => root.querySelector(`[data-question-id="${id}"]`))
      .filter(Boolean);
    if (!targets.length) return undefined;

    const visibleRatios = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        if (manualTargetRef.current) return;
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-question-id');
          if (!id) continue;
          if (entry.isIntersecting) {
            visibleRatios.set(id, {
              ratio: entry.intersectionRatio,
              top: entry.boundingClientRect?.top ?? 0,
            });
          } else {
            visibleRatios.delete(id);
          }
        }
        if (visibleRatios.size === 0) return;

        let bestId = null;
        let bestTop = Infinity;
        for (const id of questionIds) {
          const metric = visibleRatios.get(id);
          if (!metric) continue;
          if (metric.top < bestTop) {
            bestTop = metric.top;
            bestId = id;
          }
        }
        if (bestId) {
          setActiveId((prev) => (prev === bestId ? prev : bestId));
        }
      },
      {
        root,
        rootMargin: '-8% 0px -62% 0px',
        threshold: [0, 0.2, 0.5],
      },
    );

    targets.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [enabled, questionIds, scrollRootRef]);

  const selectManually = (id) => {
    setActiveId(id);
    if (manualTimerRef.current) clearTimeout(manualTimerRef.current);
    manualTargetRef.current = id;
    manualTimerRef.current = setTimeout(() => {
      manualTargetRef.current = null;
      manualTimerRef.current = null;
    }, 450);
  };

  return [activeId, selectManually];
}
