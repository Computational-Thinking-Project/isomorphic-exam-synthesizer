import { useLayoutEffect, useRef } from 'react';
import { entryLayoutRect } from './entryPaperGeometry.js';
import { entryCtaKeyframes } from './entryPaperTiming.js';
import { ENTRY_CTA_COPY } from './entryCtaCopy.js';

export default function EntryCtaBridge({ transition, hostRef }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const bridge = ref.current, host = hostRef.current;
    const target = host?.querySelector('[data-entry-cta]');
    const rect = entryLayoutRect(target, host);
    const elapsed = performance.now() - transition.startedAt;
    if (!bridge || !rect || !bridge.animate || !transition.cta || elapsed >= 360) return;
    Object.assign(bridge.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, visibility: 'visible' });
    const animation = bridge.animate(entryCtaKeyframes(transition.cta, rect), { duration: 520, easing: 'linear', fill: 'both' });
    animation.currentTime = Math.max(0, elapsed);
    const reveal = target.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 360, fill: 'both' });
    if (reveal) reveal.currentTime = Math.max(0, elapsed);
    const stop = () => {
      animation.onfinish = null;
      if (reveal) reveal.onfinish = null;
      animation.cancel(); reveal?.cancel(); bridge.style.visibility = 'hidden';
    };
    animation.onfinish = stop;
    // Release the opacity override so a later Auth pending/disabled style wins.
    if (reveal) reveal.onfinish = () => reveal.cancel();
    window.addEventListener('resize', stop);
    document.addEventListener('visibilitychange', stop);
    return () => { stop(); window.removeEventListener('resize', stop); document.removeEventListener('visibilitychange', stop); };
  }, [transition, hostRef]);
  return (
    <div ref={ref} className="entry-cta entry-cta-bridge" data-entry-bridge="" aria-hidden="true" inert="" style={{ visibility: 'hidden' }}>
      <span>{transition.to === '/login' ? ENTRY_CTA_COPY.loginWithGoogle : ENTRY_CTA_COPY.landingToLogin}</span>
    </div>
  );
}
