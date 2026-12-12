import { useLayoutEffect, useRef } from 'react';
import { entryLayoutRect } from './entryPaperGeometry.js';
import { BANANA_EASE, HERO_TO_LIBRARY_CTA_MS, entryCtaKeyframes, heroToLibraryCtaKeyframes } from './entryPaperTiming.js';
import { ENTRY_CTA_COPY } from './entryCtaCopy.js';

export default function EntryCtaBridge({ transition, hostRef }) {
  const ref = useRef(null);
  const fromLabelRef = useRef(null);
  const toLabelRef = useRef(null);
  const isHeroToLibrary = transition.kind === 'hero-to-library';

  useLayoutEffect(() => {
    const bridge = ref.current, host = hostRef.current;
    const target = host?.querySelector('[data-entry-cta]');
    const rect = entryLayoutRect(target, host);
    const elapsed = performance.now() - transition.startedAt;
    const maxElapsed = isHeroToLibrary ? HERO_TO_LIBRARY_CTA_MS : 360;
    if (!bridge || !rect || !bridge.animate || !transition.cta || elapsed >= maxElapsed) return undefined;

    Object.assign(bridge.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      visibility: 'visible',
    });

    const startTime = Math.max(0, elapsed);
    const animations = [];
    const sync = (anim) => {
      if (!anim) return null;
      anim.currentTime = startTime;
      animations.push(anim);
      return anim;
    };

    let mainAnimation;
    let reveal;

    if (isHeroToLibrary) {
      const duration = HERO_TO_LIBRARY_CTA_MS;
      mainAnimation = sync(bridge.animate(
        heroToLibraryCtaKeyframes(transition.cta, rect),
        { duration, easing: BANANA_EASE, fill: 'both' },
      ));
      sync(bridge.animate(
        [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.84 }, { opacity: 0, offset: 1 }],
        { duration, easing: 'linear', fill: 'both' },
      ));
      reveal = sync(target.animate?.(
        [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.80 }, { opacity: 1, offset: 1 }],
        { duration, easing: 'linear', fill: 'both' },
      ));
      sync(fromLabelRef.current?.animate?.(
        [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0, offset: 0.55 }, { opacity: 0, offset: 1 }],
        { duration, easing: 'linear', fill: 'both' },
      ));
      sync(toLabelRef.current?.animate?.(
        [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.72 }, { opacity: 1, offset: 1 }],
        { duration, easing: 'linear', fill: 'both' },
      ));
    } else {
      mainAnimation = sync(bridge.animate(
        entryCtaKeyframes(transition.cta, rect),
        { duration: 520, easing: 'linear', fill: 'both' },
      ));
      reveal = sync(target.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 360, fill: 'both' }));
    }

    const stop = () => {
      if (mainAnimation) mainAnimation.onfinish = null;
      if (reveal) reveal.onfinish = null;
      for (const anim of animations) anim.cancel();
      bridge.style.visibility = 'hidden';
    };

    if (mainAnimation) mainAnimation.onfinish = stop;
    if (reveal) reveal.onfinish = () => reveal.cancel();

    window.addEventListener('resize', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      stop();
      window.removeEventListener('resize', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [transition, hostRef, isHeroToLibrary]);

  return (
    <div ref={ref} className="entry-cta entry-cta-bridge" data-entry-bridge="" aria-hidden="true" inert="" style={{ visibility: 'hidden' }}>
      {isHeroToLibrary ? (
        <span className="entry-cta-bridge-stack">
          <span ref={fromLabelRef} className="entry-cta-bridge-label">{ENTRY_CTA_COPY.landingToLibrary}</span>
          <span ref={toLabelRef} className="entry-cta-bridge-label" style={{ opacity: 0 }}>{ENTRY_CTA_COPY.createExamSet}</span>
        </span>
      ) : (
        <span>{transition.to === '/login' ? ENTRY_CTA_COPY.loginWithGoogle : ENTRY_CTA_COPY.landingToLogin}</span>
      )}
    </div>
  );
}
