import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ROUTE_ENTER_DURATION_MS } from '../motion/RouteTransitionStage.jsx';
import { mountLibraryPlacement } from './libraryPaperLayout.js';

gsap.registerPlugin(useGSAP);

export const LIBRARY_SHELF_TRANSITION_MS = 1180;

// Continuous 3-phase Banana S-Curve adapted for 2-element morph (dossier -> binder spine):
// 0..30% slow launch & compress (~20%), 30%..68% whip & 3D fold (~62%), 68%..100% cushion settle (~18%).
const SHELF_FLIGHT_STOPS = [[0, 0], [0.30, 0.20], [0.68, 0.82], [1, 1]];
const SHELF_FLIGHT_SLOPES = SHELF_FLIGHT_STOPS.slice(1).map(
  ([t, p], i) => (p - SHELF_FLIGHT_STOPS[i][1]) / (t - SHELF_FLIGHT_STOPS[i][0]),
);
const SHELF_FLIGHT_CURVE = SHELF_FLIGHT_STOPS.map(([at, progress], i) => {
  let velocity = 0;
  if (i > 0 && i < SHELF_FLIGHT_STOPS.length - 1) {
    const a = at - SHELF_FLIGHT_STOPS[i - 1][0];
    const b = SHELF_FLIGHT_STOPS[i + 1][0] - at;
    const w1 = 2 * b + a;
    const w2 = b + 2 * a;
    velocity = (w1 + w2) / (w1 / SHELF_FLIGHT_SLOPES[i - 1] + w2 / SHELF_FLIGHT_SLOPES[i]);
  }
  return { at, progress, velocity };
});

export function bananaEaseProgress(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const idx = Math.max(0, SHELF_FLIGHT_CURVE.findIndex((pt) => pt.at > u) - 1);
  const a = SHELF_FLIGHT_CURVE[idx];
  const b = SHELF_FLIGHT_CURVE[idx + 1];
  const dt = b.at - a.at;
  const s = (u - a.at) / dt;
  return (2 * s ** 3 - 3 * s ** 2 + 1) * a.progress
    + (s ** 3 - 2 * s ** 2 + s) * dt * a.velocity
    + (-2 * s ** 3 + 3 * s ** 2) * b.progress
    + (s ** 3 - s ** 2) * dt * b.velocity;
}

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

function computeStartScale(paperRect) {
  if (!paperRect?.width || paperRect.width <= 0) return 2.2;
  return clampOffset((paperRect.width * 0.56) / 132, 1.8, 2.6);
}

function computeIncomingOffset(paperRect, shelfRect) {
  if (!paperRect || !shelfRect) return { startX: 460, startY: -180 };
  const rawX = (paperRect.left + paperRect.width * 0.58) - (shelfRect.left + shelfRect.width * 0.255);
  const rawY = (paperRect.top + paperRect.height * 0.5) - (shelfRect.top + shelfRect.height * 0.50);
  return {
    startX: clampOffset(Number.isFinite(rawX) ? rawX : 460, -900, 900),
    startY: clampOffset(Number.isFinite(rawY) ? rawY : -180, -500, 500),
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
export default function LibraryPaperLayer({ hostRef, transition, routeEnterDir = null, onComplete, onRect }) {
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
  const [transitioning, setTransitioning] = useState(requested);
  const [activeRouteEnterDir, setActiveRouteEnterDir] = useState(
    () => (!requested && routeEnterDir && !reducedMotion ? routeEnterDir : null),
  );

  useEffect(() => {
    setTransitioning(requested);
  }, [requested]);

  useEffect(() => {
    if (requested || !routeEnterDir || reducedMotion) {
      setActiveRouteEnterDir(null);
      return undefined;
    }
    setActiveRouteEnterDir(routeEnterDir);
    const timer = setTimeout(() => {
      setActiveRouteEnterDir(null);
    }, ROUTE_ENTER_DURATION_MS);
    return () => clearTimeout(timer);
  }, [requested, routeEnterDir, reducedMotion]);

  const handleRect = useCallback(
    (rect) => {
      shelfRectRef.current = rect;
      onRect?.(rect);
    },
    [onRect],
  );

  const notifyComplete = useCallback(() => {
    setTransitioning(false);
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
    const remaining = Math.max(0, transition.startedAt + LIBRARY_SHELF_TRANSITION_MS - performance.now());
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

      const master = gsap.timeline();

      if (requested) {
        const { startX, startY } = computeIncomingOffset(transition?.paper, shelfRectRef.current);
        const startScale = computeStartScale(transition?.paper);

        if (cabinet) {
          master.fromTo(
            cabinet,
            { y: 14, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.44, ease: 'power2.out' },
            0,
          );
        }
        if (staticBinders.length) {
          master.fromTo(
            staticBinders,
            { y: 14, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.40, stagger: 0.018, ease: 'power2.out' },
            0.04,
          );
        }

        const applyFlight = (u) => {
          const p = bananaEaseProgress(u);
          const x = startX * (1 - p);
          const y = startY * (1 - p) - Math.sin(Math.PI * p) * 32;
          const coverScale = startScale + (1.06 - startScale) * clampOffset(u / 0.52, 0, 1);
          const bookScale = 1 + 0.14 * (1 - clampOffset((u - 0.47) / 0.53, 0, 1));

          if (incomingCover) {
            if (u <= 0.517) {
              const rotationY = u <= 0.30
                ? -16 * (u / 0.30)
                : -16 - 72 * clampOffset((u - 0.30) / 0.217, 0, 1);
              const coverAlpha = u <= 0.46 ? 1 : 1 - clampOffset((u - 0.46) / 0.057, 0, 1);
              gsap.set(incomingCover, { x, y, scale: coverScale, rotationY, autoAlpha: coverAlpha });
            } else {
              gsap.set(incomingCover, { autoAlpha: 0 });
            }
          }

          if (incomingBook) {
            if (u >= 0.475) {
              const rotationY = u <= 0.68 ? 84 * (1 - clampOffset((u - 0.475) / 0.205, 0, 1)) : 0;
              const bookAlpha = u <= 0.54 ? clampOffset((u - 0.475) / 0.065, 0, 1) : 1;
              gsap.set(incomingBook, { x, y, scale: bookScale, rotationY, autoAlpha: bookAlpha });
            } else {
              gsap.set(incomingBook, { autoAlpha: 0 });
            }
          }
        };

        applyFlight(0);
        const flight = { u: 0 };
        master.to(
          flight,
          {
            u: 1,
            duration: LIBRARY_SHELF_TRANSITION_MS / 1000,
            ease: 'none',
            onUpdate: () => applyFlight(flight.u),
          },
          0,
        );

        if (neighborLeft) {
          master.to(
            neighborLeft,
            { x: -2, duration: 0.11, yoyo: true, repeat: 1, ease: 'sine.inOut' },
            0.96,
          );
        }
        if (neighborRight) {
          master.to(
            neighborRight,
            { x: 2, duration: 0.11, yoyo: true, repeat: 1, ease: 'sine.inOut' },
            0.96,
          );
        }

        master.call(
          () => {
            gsap.set([...staticBinders, incomingBook].filter(Boolean), { clearProps: 'transform' });
            notifyComplete();
          },
          null,
          LIBRARY_SHELF_TRANSITION_MS / 1000,
        );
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
      data-shelf-transitioning={transitioning ? 'true' : undefined}
      data-route-enter-dir={activeRouteEnterDir || undefined}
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
                return (
                  <div
                    key={binder.id}
                    className={`lbs-binder-slot${binder.leaned ? ' lbs-binder-slot--leaned' : ''}`}
                    style={{ '--binder-h': binder.height, '--binder-w': binder.width }}
                  >
                    <BinderSpine binder={binder} />
                  </div>
                );
              }

              return (
                <div
                  key={binder.id}
                  className="lbs-slot-incoming"
                  style={{ '--binder-h': binder.height, '--binder-w': binder.width }}
                >
                  <div className="lbs-incoming-cover">
                    <div className="lbs-cover-dots">
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="lbs-cover-foil" />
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
            <div className="lbs-plank-front" />
          </div>
        </div>
      </div>
    </div>
  );
}
