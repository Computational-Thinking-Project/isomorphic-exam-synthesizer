import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { computeRouteTransition } from './routeTransitionOrder.js';
import './routeTransition.css';

const CROSS_SHELL_WINDOW_MS = 1200;
const EXIT_DURATION_MS = 420;
const ENTER_DURATION_MS = 580;

export const ROUTE_ENTER_DURATION_MS = ENTER_DURATION_MS;

let lastRouteSnapshot = null;

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export function resetRouteTransitionSnapshot() {
  lastRouteSnapshot = null;
}

export function peekRouteEnterDirection(pathname, state = null) {
  if (prefersReducedMotion()) return null;
  if (!lastRouteSnapshot || (nowMs() - lastRouteSnapshot.time) >= CROSS_SHELL_WINDOW_MS) {
    return null;
  }
  if (lastRouteSnapshot.pathname === pathname) return null;
  const decision = computeRouteTransition(lastRouteSnapshot.pathname, pathname, state);
  if (!decision.enabled) return null;
  return decision.dir < 0 ? 'backward' : 'forward';
}

export default function RouteTransitionStage({ context }) {
  const location = useLocation();
  const outlet = useOutlet(context);
  const { pathname, state, key: locationKey } = location;

  const prevPathnameRef = useRef(pathname);
  const prevOutletRef = useRef(outlet);
  const currentOutletRef = useRef(outlet);
  currentOutletRef.current = outlet;

  const exitTimerRef = useRef(0);
  const enterTimerRef = useRef(0);

  const [exiting, setExiting] = useState(null);
  const [entering, setEntering] = useState(null);

  useLayoutEffect(() => {
    const prevPathname = prevPathnameRef.current;
    const isSameShellChange = prevPathname !== pathname;
    const currentNow = nowMs();

    let fromPathname = isSameShellChange ? prevPathname : null;
    if (!fromPathname && lastRouteSnapshot && (currentNow - lastRouteSnapshot.time) < CROSS_SHELL_WINDOW_MS) {
      if (lastRouteSnapshot.pathname !== pathname) {
        fromPathname = lastRouteSnapshot.pathname;
      }
    }

    const decision = computeRouteTransition(fromPathname, pathname, state);
    const prevOutlet = prevOutletRef.current;

    prevPathnameRef.current = pathname;
    prevOutletRef.current = currentOutletRef.current;
    lastRouteSnapshot = { pathname, time: currentNow };

    if (!isSameShellChange && !fromPathname) return undefined;

    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = 0;
    }
    if (enterTimerRef.current) {
      clearTimeout(enterTimerRef.current);
      enterTimerRef.current = 0;
    }

    if (!decision.enabled || prefersReducedMotion()) {
      setExiting(null);
      setEntering(null);
      return undefined;
    }

    const dirLabel = decision.dir < 0 ? 'backward' : 'forward';
    const slotKey = locationKey || pathname;

    if (isSameShellChange && prevOutlet) {
      setExiting({ key: `${slotKey}:exit`, element: prevOutlet, dirLabel });
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = 0;
        setExiting(null);
      }, EXIT_DURATION_MS);
    } else {
      setExiting(null);
    }

    setEntering({ key: slotKey, dirLabel });
    enterTimerRef.current = setTimeout(() => {
      enterTimerRef.current = 0;
      setEntering(null);
    }, ENTER_DURATION_MS);

    return undefined;
  }, [pathname, state, locationKey]);

  useLayoutEffect(() => {
    prevOutletRef.current = outlet;
  }, [outlet]);

  useEffect(() => () => {
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
  }, []);

  const isTransitioning = Boolean(exiting || entering);
  const activeDir = entering?.dirLabel || exiting?.dirLabel || undefined;

  return (
    <div
      className="route-transition-stage"
      data-route-transitioning={isTransitioning ? 'true' : undefined}
      data-transition-dir={activeDir}
    >
      {exiting && (
        <div
          key={exiting.key}
          className="route-transition-slot-exiting"
          data-transition-dir={exiting.dirLabel}
          aria-hidden="true"
          inert=""
        >
          {exiting.element}
        </div>
      )}
      <div
        key={pathname}
        className="route-transition-slot-active"
        data-transition-dir={entering?.dirLabel}
      >
        {outlet}
      </div>
    </div>
  );
}
