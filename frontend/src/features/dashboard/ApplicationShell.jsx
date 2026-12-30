import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigationType, useOutletContext } from 'react-router-dom';
import { ArrowUp, LogOut, Menu, X } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import RouteTransitionStage from '../motion/RouteTransitionStage.jsx';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';
import { getSupabase } from '../../services/supabase.js';
import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { googleAvatarUrl } from '../auth/googleAvatarUrl.js';
import UserAvatar from '../auth/UserAvatar.jsx';

const NAV_SLIDE_MS = 360;
const NAV_SLIDE_EASE = 'cubic-bezier(0.645, 0.045, 0.355, 1)';
const CROSS_SHELL_WINDOW_MS = 1200;
const HEADER_FONT_FAMILY = "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif";
let lastDarkNavSnapshot = null;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function readActiveRect(nav) {
  const active = nav?.querySelector('[aria-current="page"]');
  if (!active || active.offsetWidth <= 0 || active.offsetHeight <= 0) return null;
  return {
    left: active.offsetLeft,
    top: active.offsetTop,
    width: active.offsetWidth,
    height: active.offsetHeight,
  };
}

function isSameRect(a, b) {
  return Boolean(a && b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);
}

function captureNavSnapshot(nav, pathname) {
  const rect = readActiveRect(nav);
  if (rect) lastDarkNavSnapshot = { ...rect, pathname, time: performance.now() };
}

function readCrossShellSnapshot(pathname, now = performance.now()) {
  if (
    lastDarkNavSnapshot
    && lastDarkNavSnapshot.pathname !== pathname
    && (now - lastDarkNavSnapshot.time) < CROSS_SHELL_WINDOW_MS
  ) {
    return lastDarkNavSnapshot;
  }
  return null;
}

function guardNavigation(event) {
  if (isSignOutPending()) event.preventDefault();
}

function ManagementNavigation({ bankEnabled, gradingEnabled, isSigningOut, onNavigate, tone = 'light' }) {
  const { pathname } = useLocation();
  const navRef = useRef(null);
  const indicatorRef = useRef(null);
  const activeAnimationRef = useRef(null);
  const prevRectRef = useRef(null);
  const lastNavWidthRef = useRef(null);
  const [indicator, setIndicator] = useState(() => {
    if (tone === 'dark') {
      const snapshot = readCrossShellSnapshot(pathname);
      if (snapshot) {
        return {
          left: snapshot.left,
          top: snapshot.top,
          width: snapshot.width,
          height: snapshot.height,
          visible: true,
          animate: false,
        };
      }
    }
    return { left: 0, top: 0, width: 0, height: 0, visible: false, animate: false };
  });

  const captureSnapshot = () => {
    if (tone === 'dark') captureNavSnapshot(navRef.current, pathname);
  };

  useLayoutEffect(() => {
    if (tone !== 'dark') return undefined;
    const nav = navRef.current;
    if (!nav) return undefined;

    let raf1 = 0;
    let raf2 = 0;
    let currentSlide = null;

    const cancelPendingFrames = () => {
      if (raf1 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf1);
      if (raf2 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf2);
      raf1 = 0;
      raf2 = 0;
    };

    const syncIndicator = (allowSlide) => {
      cancelPendingFrames();
      const next = readActiveRect(nav);
      if (!next) {
        prevRectRef.current = null;
        lastDarkNavSnapshot = null;
        currentSlide = null;
        activeAnimationRef.current?.cancel?.();
        activeAnimationRef.current = null;
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false, animate: false } : prev));
        return;
      }

      const prevRectBefore = prevRectRef.current;
      const now = performance.now();

      let from = null;
      if (allowSlide) {
        if (prevRectBefore) {
          from = prevRectBefore;
        } else {
          from = readCrossShellSnapshot(pathname, now);
        }
      }

      prevRectRef.current = next;

      if (from && !isSameRect(from, next) && !prefersReducedMotion()) {
        currentSlide = { prevRectBefore };
        activeAnimationRef.current?.cancel?.();
        activeAnimationRef.current = null;

        if (typeof indicatorRef.current?.animate === 'function') {
          const scaleX = next.width > 0 ? from.width / next.width : 1;
          const scaleY = next.height > 0 ? from.height / next.height : 1;
          setIndicator({ ...next, visible: true, animate: false });
          activeAnimationRef.current = indicatorRef.current.animate(
            [
              {
                transform: `translate3d(${from.left}px, ${from.top}px, 0) scaleX(${scaleX}) scaleY(${scaleY})`,
              },
              {
                transform: `translate3d(${next.left}px, ${next.top}px, 0) scaleX(1) scaleY(1)`,
              },
            ],
            { duration: NAV_SLIDE_MS, easing: NAV_SLIDE_EASE },
          );
          return;
        }

        setIndicator({ left: from.left, top: from.top, width: from.width, height: from.height, visible: true, animate: false });
        if (typeof requestAnimationFrame === 'function') {
          raf1 = requestAnimationFrame(() => {
            raf1 = 0;
            raf2 = requestAnimationFrame(() => {
              raf2 = 0;
              setIndicator({ ...next, visible: true, animate: true });
            });
          });
          return;
        }
      } else {
        currentSlide = null;
      }

      setIndicator({ ...next, visible: true, animate: false });
    };

    syncIndicator(true);
    lastNavWidthRef.current = nav.clientWidth;

    const handleResize = () => {
      if (nav.clientWidth === lastNavWidthRef.current) return;
      lastNavWidthRef.current = nav.clientWidth;
      syncIndicator(false);
    };
    const handleWindowResize = () => syncIndicator(false);
    const handlePopState = () => captureNavSnapshot(nav, pathname);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    observer?.observe(nav);
    window?.addEventListener?.('resize', handleWindowResize);
    window?.addEventListener?.('popstate', handlePopState);

    return () => {
      if (currentSlide) {
        prevRectRef.current = currentSlide.prevRectBefore;
      }
      cancelPendingFrames();
      activeAnimationRef.current?.cancel?.();
      activeAnimationRef.current = null;
      observer?.disconnect();
      window?.removeEventListener?.('resize', handleWindowResize);
      window?.removeEventListener?.('popstate', handlePopState);
    };
  }, [tone, pathname, bankEnabled, gradingEnabled]);

  const links = [
    ['/dashboard', 'Tổng quan'],
    ...(bankEnabled ? [[BANK_ROUTE, 'Ngân hàng đề']] : []),
    ...(gradingEnabled ? [[GRADING_INDEX_ROUTE, 'Chấm bài']] : []),
    ['/statistics', 'Thống kê'],
    ['/help', 'Trợ giúp'],
  ];
  const linkClasses = tone === 'dark'
    ? `group relative z-10 flex min-h-11 items-center whitespace-nowrap rounded-[12px] px-2 text-[13px] xl:px-3 xl:text-sm font-semibold text-[var(--atelier-canvas-band)] transition-[color,background-color,transform] duration-150 ease-out hover:bg-[rgba(255,255,255,0.06)] hover:text-[var(--atelier-paper)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)] aria-[current=page]:text-[var(--atelier-paper)] aria-[current=page]:hover:bg-transparent ${indicator.visible ? '' : 'aria-[current=page]:bg-[rgba(251,247,238,0.18)]'}`
    : 'flex min-h-11 items-center whitespace-nowrap rounded-[12px] px-3 text-sm font-semibold hover:bg-rail focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight aria-[current=page]:bg-rail aria-[current=page]:text-highlight';
  const indicatorStyle = {
    transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
    transformOrigin: 'left top',
    willChange: 'transform',
    width: `${indicator.width}px`,
    height: `${indicator.height}px`,
    opacity: indicator.visible ? 1 : 0,
    transition: indicator.animate
      ? `transform ${NAV_SLIDE_MS}ms ${NAV_SLIDE_EASE}, width ${NAV_SLIDE_MS}ms ${NAV_SLIDE_EASE}, opacity 200ms ease`
      : 'none',
  };

  return <nav ref={navRef} aria-label="Điều hướng chính" className="relative flex flex-col gap-1 min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-0.5 xl:gap-1">
    {tone === 'dark' && (
      <span
        ref={indicatorRef}
        aria-hidden="true"
        data-nav-indicator=""
        style={indicatorStyle}
        className="pointer-events-none absolute left-0 top-0 z-0 rounded-[12px] border border-[rgba(251,247,238,0.25)] bg-[rgba(251,247,238,0.18)] shadow-[inset_0_1px_0_rgba(255,248,236,0.32),0_2px_10px_rgba(18,10,4,0.28)] motion-reduce:transition-none"
      >
        <span className="absolute bottom-[3px] left-1/2 h-[2px] w-[52%] -translate-x-1/2 rounded-full bg-[var(--atelier-gold-on-dark)] shadow-[0_0_8px_rgba(230,173,92,0.55)]" />
      </span>
    )}
    {links.map(([path, label]) => {
      const isSessionGradingRoute = /^\/session\/[^/]+\/grading\/?$/.test(pathname);
      const labelNode = (
        <span className={tone === 'dark' ? 'inline-block transition-transform duration-150 ease-out group-hover:-translate-y-px motion-reduce:transform-none' : undefined}>{label}</span>
      );
      const commonProps = {
        'aria-disabled': isSigningOut,
        tabIndex: isSigningOut ? -1 : undefined,
        onClick: (event) => {
          guardNavigation(event);
          if (!event.defaultPrevented) {
            captureSnapshot();
            onNavigate?.();
          }
        },
        className: linkClasses,
      };
      if (path === GRADING_INDEX_ROUTE && isSessionGradingRoute) {
        return <Link key={path} to={path} aria-current="page" {...commonProps}>{labelNode}</Link>;
      }
      return (
        <NavLink key={path} to={path} end={path !== BANK_ROUTE} {...commonProps}>
          {labelNode}
        </NavLink>
      );
    })}
  </nav>;
}

function MobileNavigation({ pathname, ...props }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { dialog.current?.close?.(); }, [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia?.('(min-width: 900px)');
    const closeOnDesktop = (event) => { if (event.matches) dialog.current?.close(); };
    desktop?.addEventListener('change', closeOnDesktop);
    return () => desktop?.removeEventListener('change', closeOnDesktop);
  }, []);
  return <div className="min-[900px]:hidden">
    <button ref={trigger} type="button" aria-label="Mở menu điều hướng" aria-expanded={open} aria-haspopup="dialog" disabled={props.isSigningOut}
      className="grid size-11 place-items-center rounded-[12px] text-[var(--atelier-canvas-band)] hover:bg-[rgba(255,255,255,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)]"
      onClick={() => { dialog.current.showModal(); setOpen(true); }}>
      <Menu size={21} aria-hidden="true" />
    </button>
    <dialog ref={dialog} aria-labelledby="management-menu-title"
      style={{ fontFamily: HEADER_FONT_FAMILY }}
      className="management-menu paper-ui fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-full border-r border-[var(--atelier-walnut-edge)] bg-[var(--atelier-walnut-band-deep)] p-4 text-[var(--atelier-paper)] backdrop:bg-[rgba(29,24,19,0.55)]"
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div className="min-h-full">
        <div className="mb-3 flex items-center justify-between border-b border-[rgba(90,61,40,0.7)] pb-3">
          <h2 id="management-menu-title" className="font-bold text-[var(--atelier-paper)]">Điều hướng</h2>
          <button type="button" aria-label="Đóng menu" className="grid size-11 place-items-center rounded-[12px] text-[var(--atelier-canvas-band)] hover:bg-[rgba(255,255,255,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)]"
            onClick={() => dialog.current.close()}><X size={20} aria-hidden="true" /></button>
        </div>
        {open && <ManagementNavigation {...props} tone="dark" onNavigate={() => dialog.current.close()} />}
      </div>
    </dialog>
  </div>;
}

export default function ApplicationShell({ bankEnabled, gradingEnabled }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const entryContext = useOutletContext();
  const [showBackToTop, setShowBackToTop] = useState(false);

  useLayoutEffect(() => {
    if (navigationType !== 'POP' && !location.hash && typeof window !== 'undefined' && window.scrollY > 0) {
      window.scrollTo?.(0, 0);
    }
  }, [location.pathname, location.hash, navigationType]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const syncBackToTop = () => setShowBackToTop((window.scrollY || 0) > 480);
    syncBackToTop();
    window.addEventListener('scroll', syncBackToTop, { passive: true });
    return () => window.removeEventListener('scroll', syncBackToTop);
  }, [location.pathname]);
  const user = useAuthStore((state) => state.user);
  const session = useAuthStore((state) => state.session);
  const signOut = useAuthStore((state) => state.signOutStatus);
  const isSigningOut = signOut === 'pending';
  const name = user?.name?.trim() || user?.email || 'Tài khoản';
  const avatar = googleAvatarUrl(user?.id, session?.user);
  const navigation = { bankEnabled, gradingEnabled, isSigningOut };

  function handleSignOut() {
    void useAuthStore.getState().signOut(
      () => getSupabase().auth.signOut({ scope: 'local' }),
      entryContext?.cancelSourceWarmup,
    );
  }

  const outletContext = useMemo(() => ({
    ...(entryContext ?? {}),
    isSigningOut,
    registerBeforeSignOut,
  }), [entryContext, isSigningOut]);

  return <div className="application-shell paper-ui min-h-dvh bg-[var(--atelier-canvas)] text-[var(--atelier-ink-strong)]">
    <header style={{ fontFamily: HEADER_FONT_FAMILY }} className="sticky top-0 z-40 border-b border-[var(--atelier-walnut-edge)] bg-[var(--atelier-structural)] text-[var(--atelier-paper)] shadow-[0_2px_10px_rgba(29,24,19,0.16)]">
      <div className="flex min-h-[72px] w-full items-center gap-x-2 px-3 py-3 sm:min-h-[76px] sm:gap-x-4 sm:px-6 sm:py-3.5 min-[900px]:gap-x-3 lg:gap-x-6 lg:px-10">
        <Link to="/dashboard" onClick={guardNavigation} aria-disabled={isSigningOut}
          tabIndex={isSigningOut ? -1 : undefined} aria-label="Tổng quan Exam Mirror" className="flex min-h-11 shrink-0 items-center rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)]">
          <BrandLogo size="sm" variant="light" className="!w-28 sm:!w-36 min-[900px]:!w-32 xl:!w-44" />
        </Link>
        <MobileNavigation pathname={location.pathname} {...navigation} />
        <div className="hidden min-w-0 items-center min-[900px]:flex">
          <ManagementNavigation {...navigation} tone="dark" />
        </div>
        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1 sm:gap-2">
          <NavLink
            to="/settings"
            onClick={guardNavigation}
            aria-disabled={isSigningOut}
            tabIndex={isSigningOut ? -1 : undefined}
            title="Cài đặt tài khoản"
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-[12px] px-1 py-1 text-[var(--atelier-canvas-band)] sm:px-2.5 transition-colors hover:bg-[rgba(255,255,255,0.1)] hover:text-[var(--atelier-paper)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)] aria-[current=page]:bg-[rgba(255,255,255,0.15)] aria-[current=page]:text-[var(--atelier-paper)] aria-[current=page]:ring-1 aria-[current=page]:ring-[rgba(230,173,92,0.5)]"
          >
            <UserAvatar key={`${user?.id}:${avatar}`} src={avatar} name={name} />
            <span className="hidden max-w-44 truncate text-sm font-semibold sm:inline">{name}</span>
          </NavLink>
          <button type="button" disabled={signOut === 'pending'} onClick={handleSignOut}
            aria-label={signOut === 'pending' ? 'Đang đăng xuất…' : 'Đăng xuất'}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[12px] px-1.5 text-xs sm:px-2.5 font-semibold text-[var(--atelier-gold-on-dark)] hover:bg-[rgba(255,255,255,0.1)] hover:text-[var(--atelier-amber)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)] disabled:opacity-50 sm:text-sm">
            <LogOut className="h-5 w-5 sm:hidden" aria-hidden="true" />
            <span className="hidden sm:inline">{signOut === 'pending' ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
          </button>
        </div>
      </div>
    </header>
    <AtelierToastStack>
      {signOut === 'error' && (
        <AtelierToast tone="error" role="alert">
          <p>Không thể đăng xuất. Vui lòng thử lại.</p>
        </AtelierToast>
      )}
    </AtelierToastStack>
    <div inert={isSigningOut ? "" : undefined} aria-busy={isSigningOut} className="application-shell-body">
      <RouteTransitionStage context={outletContext} />
    </div>
    {showBackToTop && (
      <button
        type="button"
        data-testid="back-to-top-btn"
        aria-label="Lên đầu trang"
        onClick={() => window.scrollTo?.({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })}
        className="fixed bottom-5 right-5 z-30 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--atelier-seam-strong)] bg-[rgba(251,247,238,0.95)] px-3.5 py-2 text-xs font-semibold text-[var(--atelier-structural)] shadow-[0_8px_22px_rgba(42,28,18,0.14)] backdrop-blur-sm transition-colors hover:bg-[var(--atelier-canvas-band)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-action-primary)] lg:left-6 lg:right-auto"
      >
        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Lên đầu trang</span>
      </button>
    )}
  </div>;
}
