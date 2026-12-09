import { useEffect, useRef, useState } from 'react';
import { s05PresentationAt, S05_TIMING } from './s05Presentation.js';

export function useS05Presentation({ runKey, mode, paused = false, staticComplete = false }) {
  const [clock, setClock] = useState({ key: runKey, elapsed: 0 });
  const elapsedRef = useRef({ key: runKey, elapsed: 0 });
  const [visible, setVisible] = useState(() => !document.hidden);
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(Boolean(media?.matches));
    media?.addEventListener?.('change', change);
    return () => media?.removeEventListener?.('change', change);
  }, []);
  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!visible || paused || reduced || staticComplete) return undefined;
    if (elapsedRef.current.key !== runKey) elapsedRef.current = { key: runKey, elapsed: 0 };
    const initial = elapsedRef.current.elapsed, started = performance.now();
    let timer;
    const tick = () => {
      const elapsed = initial + performance.now() - started;
      elapsedRef.current = { key: runKey, elapsed };
      setClock({ key: runKey, elapsed });
      const boundaries = [2400, 3120, 5520, 6240, 8640, 9360, 12360];
      const next = Math.min((Math.floor(elapsed / S05_TIMING.dots) + 1) * S05_TIMING.dots,
        ...boundaries.filter(value => value > elapsed));
      timer = setTimeout(tick, Math.max(1, next - elapsed));
    };
    tick();
    return () => {
      clearTimeout(timer);
      elapsedRef.current = { key: runKey, elapsed: initial + performance.now() - started };
    };
  }, [runKey, visible, paused, reduced, staticComplete]);
  const elapsed = clock.key === runKey ? clock.elapsed : 0;
  return { ...s05PresentationAt(staticComplete ? 12360 : elapsed, mode, reduced), visible, reduced };
}
