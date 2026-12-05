import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { mountLibraryPlacement } from './libraryPaperLayout.js';
import { PAPER_TRANSITION_MS } from './paperTiming.js';

gsap.registerPlugin(useGSAP);

function readReducedMotion() {
  return typeof window !== 'undefined'
    && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

const SHELF_BINDERS = [
  { id: 'doc-origin', tone: 'terracotta', height: '84%', width: '10.5%' },
  { id: 'doc-101', tone: 'sage', height: '78%', width: '9.5%' },
  { id: 'doc-102', tone: 'linen', height: '82%', width: '9.5%', neighborLeft: true },
  { id: 'doc-103', tone: 'cobalt', height: '86%', width: '11%', incoming: true },
  { id: 'doc-201', tone: 'burgundy', height: '74%', width: '9.5%', neighborRight: true },
  { id: 'doc-202', tone: 'teal', height: '81%', width: '10%' },
  { id: 'doc-203', tone: 'amber', height: '72%', width: '9%' },
  { id: 'doc-301', tone: 'espresso', height: '76%', width: '9.5%', leaned: true },
];

function clampOffset(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function computeIncomingOffset(paperRect, shelfRect) {
  if (!paperRect || !shelfRect) return { startX: 110, startY: -85 };
  const rawX = (paperRect.left + paperRect.width * 0.5) - (shelfRect.left + shelfRect.width * 0.28);
  const rawY = (paperRect.top + paperRect.height * 0.5) - (shelfRect.top + shelfRect.height * 0.52);
  return {
    startX: clampOffset(Number.isFinite(rawX) ? rawX : 110, -200, 220),
    startY: clampOffset(Number.isFinite(rawY) ? rawY : -85, -150, 90),
  };
}

function BinderSpine({ binder, extraClass = '' }) {
  const classes = [
    'lbs-binder',
    `lbs-binder--${binder.tone}`,
    binder.leaned ? 'lbs-binder--leaned' : '',
    binder.neighborLeft ? 'lbs-binder--neighbor-left' : '',
    binder.neighborRight ? 'lbs-binder--neighbor-right' : '',
    extraClass,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      style={{ '--binder-h': binder.height, '--binder-w': binder.width }}
    >
      <span className="lbs-spine-band" />
      <span className="lbs-spine-label" />
      <span className="lbs-spine-bars" />
      <span className="lbs-spine-ring" />
    </div>
  );
}

/**
 * Warm Wooden Archival Bookshelf artwork for S02 rendered in pure DOM + CSS + GSAP.
 * Zero math equations on binders; S01 -> S02 (1100ms) turns the incoming exam dossier
 * edge-on to reveal its spine width and shelves it neatly into slot 103.
 */
export default function LibraryPaperLayer({ hostRef, transition, onComplete, onRect }) {
  const shellRef = useRef(null);
  const shelfRef = useRef(null);
  const shelfRectRef = useRef(null);
  const timelineRef = useRef(null);
  const intersectingRef = useRef(true);
  const completedKeyRef = useRef(null);

  const reducedMotion = readReducedMotion();
  const canAnimateInBrowser = typeof window !== 'undefined'
    && typeof window.getComputedStyle === 'function';
  const requested = Boolean(transition && !transition.instant && !reducedMotion);

  const handleRect = useCallback(
    (rect) => {
      shelfRectRef.current = rect;
      onRect?.(rect);
    },
    [onRect],
  );

  const notifyComplete = useCallback(() => {
    const key = transition?.key ?? '__static__';
    if (completedKeyRef.current === key) return;
    completedKeyRef.current = key;
    onComplete?.();
  }, [transition, onComplete]);

  const syncPlayback = useCallback(() => {
    const tl = timelineRef.current;
    if (!tl) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (reducedMotion || hidden || !intersectingRef.current) tl.pause();
    else tl.resume();
  }, [reducedMotion]);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const host = hostRef?.current || shell?.parentElement;
    if (!shell || !host) return undefined;
    return mountLibraryPlacement({
      host,
      element: shell,
      transition: null,
      onRect: handleRect,
    });
  }, [hostRef, handleRect]);

  useEffect(() => {
    if (!requested) return undefined;
    const remaining = Math.max(0, transition.startedAt + PAPER_TRANSITION_MS - performance.now());
    const timer = setTimeout(notifyComplete, remaining);
    return () => clearTimeout(timer);
  }, [requested, transition, notifyComplete]);

  useEffect(() => {
    if (!canAnimateInBrowser) return undefined;
    const node = shelfRef.current;
    if (!node) return undefined;

    const observer = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          intersectingRef.current = entries.some((entry) => entry.isIntersecting);
          syncPlayback();
        })
      : null;
    observer?.observe(node);

    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [canAnimateInBrowser, syncPlayback]);

  useGSAP(
    () => {
      timelineRef.current = null;
      if (!canAnimateInBrowser || reducedMotion || !shelfRef.current) return;

      const root = shelfRef.current;
      const cabinet = root.querySelector('.lbs-cabinet');
      const staticBinders = Array.from(root.querySelectorAll('.lbs-binder:not(.lbs-incoming-book)'));
      const incomingCover = root.querySelector('.lbs-incoming-cover');
      const incomingBook = root.querySelector('.lbs-incoming-book');
      const neighborLeft = root.querySelector('.lbs-binder--neighbor-left');
      const neighborRight = root.querySelector('.lbs-binder--neighbor-right');
      const glint = root.querySelector('.lbs-nameplate-glint');

      const master = gsap.timeline();

      if (requested) {
        const { startX, startY } = computeIncomingOffset(transition?.paper, shelfRectRef.current);

        if (cabinet) {
          master.fromTo(
            cabinet,
            { y: 16, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.34, ease: 'power2.out' },
            0,
          );
        }
        if (staticBinders.length) {
          master.fromTo(
            staticBinders,
            { y: 16, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.34, stagger: 0.02, ease: 'power2.out' },
            0,
          );
        }

        if (incomingCover) {
          master.fromTo(
            incomingCover,
            {
              x: startX,
              y: startY,
              rotationY: 0,
              scale: 1.15,
              opacity: 1,
              autoAlpha: 1,
            },
            {
              x: startX * 0.32,
              y: -34,
              rotationY: -88,
              scale: 1.06,
              opacity: 0,
              duration: 0.42,
              ease: 'power2.in',
            },
            0,
          );
          master.set(incomingCover, { autoAlpha: 0 }, 0.43);
        }

        if (incomingBook) {
          master.fromTo(
            incomingBook,
            {
              x: startX * 0.48,
              y: -38,
              rotationY: 86,
              scale: 1.08,
              opacity: 0,
            },
            {
              x: startX * 0.16,
              y: -26,
              rotationY: 0,
              scale: 1.04,
              opacity: 1,
              duration: 0.28,
              ease: 'power2.out',
            },
            0.2,
          );
          master.to(
            incomingBook,
            {
              x: 0,
              y: 0,
              scale: 1,
              duration: 0.46,
              ease: 'power3.out',
            },
            0.42,
          );
        }

        if (neighborLeft) {
          master.to(
            neighborLeft,
            { x: -2, duration: 0.14, yoyo: true, repeat: 1, ease: 'sine.inOut' },
            0.84,
          );
        }
        if (neighborRight) {
          master.to(
            neighborRight,
            { x: 2, duration: 0.14, yoyo: true, repeat: 1, ease: 'sine.inOut' },
            0.84,
          );
        }

        master.call(notifyComplete, null, PAPER_TRANSITION_MS / 1000);
      }

      if (glint) {
        const ambient = gsap.timeline({ repeat: -1, yoyo: true });
        ambient.fromTo(
          glint,
          { xPercent: -45, opacity: 0.25 },
          { xPercent: 55, opacity: 0.8, duration: 4.8, ease: 'sine.inOut' },
        );
        master.add(ambient, requested ? 1.0 : 0);
      }

      timelineRef.current = master;
      syncPlayback();
    },
    {
      scope: canAnimateInBrowser ? shelfRef : undefined,
      dependencies: [canAnimateInBrowser, requested, reducedMotion, transition],
      revertOnUpdate: true,
    },
  );

  return (
    <div
      ref={shellRef}
      className="library-paper"
      aria-hidden="true"
      data-library-artwork="dom"
      style={{ visibility: 'hidden' }}
    >
      <div ref={shelfRef} className="lbs-stage">
        <div className="lbs-floor-shadow" />
        <div className="lbs-cabinet">
          <div className="lbs-backboard" />
          <div className="lbs-side lbs-side--left" />
          <div className="lbs-side lbs-side--right" />

          <div className="lbs-row">
            {SHELF_BINDERS.map((binder) => {
              if (!binder.incoming) {
                return <BinderSpine key={binder.id} binder={binder} />;
              }

              return (
                <div
                  key={binder.id}
                  className="lbs-slot-incoming"
                  style={{ '--binder-h': binder.height, '--binder-w': binder.width }}
                >
                  <div className="lbs-incoming-cover">
                    <div className="lbs-cover-foil" />
                    <div className="lbs-cover-badge" />
                    <div className="lbs-cover-lines">
                      <span />
                      <span />
                    </div>
                  </div>
                  <BinderSpine binder={binder} extraClass="lbs-incoming-book" />
                </div>
              );
            })}
          </div>

          <div className="lbs-plank">
            <div className="lbs-plank-top" />
            <div className="lbs-plank-front">
              <div className="lbs-nameplate">
                <span>THƯ VIỆN ĐỀ</span>
                <div className="lbs-nameplate-glint" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
