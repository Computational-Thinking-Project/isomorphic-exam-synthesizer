import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';
import { getSupabase } from '../../services/supabase.js';
import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { googleAvatarUrl } from '../auth/googleAvatarUrl.js';
import UserAvatar from '../auth/UserAvatar.jsx';

const NAV_SLIDE_EASE = 'cubic-bezier(0.65, 0, 0.18, 1)';
let lastDarkNavSnapshot = null;

function guardNavigation(event) {
  if (isSignOutPending()) event.preventDefault();
}

function ManagementNavigation({ bankEnabled, gradingEnabled, isSigningOut, onNavigate, tone = 'light' }) {
  const { pathname } = useLocation();
  const navRef = useRef(null);
  const hasMeasuredRef = useRef(false);
  const [indicator, setIndicator] = useState({ left: 0, top: 0, width: 0, height: 0, visible: false, animate: false });

  useLayoutEffect(() => {
    if (tone !== 'dark') return undefined;
    const nav = navRef.current;
    if (!nav) return undefined;

    let rafId = 0;

    const readActiveRect = () => {
      const active = nav.querySelector('[aria-current="page"]');
      if (!active || active.offsetWidth <= 0 || active.offsetHeight <= 0) return null;
      return {
        left: active.offsetLeft,
        top: active.offsetTop,
        width: active.offsetWidth,
        height: active.offsetHeight,
      };
    };

    const syncIndicator = (shouldAnimate) => {
      const next = readActiveRect();
      if (!next) {
        hasMeasuredRef.current = false;
        lastDarkNavSnapshot = null;
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false, animate: false } : prev));
        return;
      }

      const recentCrossShell = !hasMeasuredRef.current
        && lastDarkNavSnapshot
        && lastDarkNavSnapshot.pathname !== pathname
        && (performance.now() - lastDarkNavSnapshot.time) < 500;

      if (recentCrossShell && typeof requestAnimationFrame === 'function') {
        const prevSnap = lastDarkNavSnapshot;
        hasMeasuredRef.current = true;
        setIndicator({ left: prevSnap.left, top: prevSnap.top, width: prevSnap.width, height: prevSnap.height, visible: true, animate: false });
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          lastDarkNavSnapshot = { ...next, pathname, time: performance.now() };
          setIndicator({ ...next, visible: true, animate: true });
        });
        return;
      }

      const animate = shouldAnimate && hasMeasuredRef.current;
      hasMeasuredRef.current = true;
      lastDarkNavSnapshot = { ...next, pathname, time: performance.now() };
      setIndicator({ ...next, visible: true, animate });
    };

    syncIndicator(true);

    const handleResize = () => syncIndicator(false);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    observer?.observe(nav);
    window?.addEventListener?.('resize', handleResize);

    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      observer?.disconnect();
      window?.removeEventListener?.('resize', handleResize);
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
    ? `relative z-10 flex min-h-11 items-center whitespace-nowrap rounded-lg px-2 text-[13px] xl:px-3 xl:text-sm font-semibold text-[#efe8d9] transition-colors duration-200 hover:bg-white/10 hover:text-[#fbf7ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e6ad5c] aria-[current=page]:text-[#fbf7ee] aria-[current=page]:hover:bg-transparent ${indicator.visible ? '' : 'aria-[current=page]:bg-white/15'}`
    : 'flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold hover:bg-rail focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight aria-[current=page]:bg-rail aria-[current=page]:text-highlight';
  const indicatorStyle = {
    transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
    width: `${indicator.width}px`,
    height: `${indicator.height}px`,
    opacity: indicator.visible ? 1 : 0,
    transition: indicator.animate
      ? `transform 320ms ${NAV_SLIDE_EASE}, width 320ms ${NAV_SLIDE_EASE}, opacity 200ms ease`
      : 'opacity 200ms ease',
  };

  return <nav ref={navRef} aria-label="Điều hướng chính" className="relative flex flex-col gap-1 min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-0.5 xl:gap-1">
    {tone === 'dark' && (
      <span
        aria-hidden="true"
        data-nav-indicator=""
        style={indicatorStyle}
        className="pointer-events-none absolute left-0 top-0 z-0 rounded-lg bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] motion-reduce:transition-none"
      />
    )}
    {links.map(([path, label]) => (
      <NavLink key={path} to={path} end={path !== BANK_ROUTE} aria-disabled={isSigningOut} tabIndex={isSigningOut ? -1 : undefined}
        onClick={(event) => { guardNavigation(event); if (!event.defaultPrevented) onNavigate?.(); }}
        className={linkClasses}>
        {label}
      </NavLink>
    ))}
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
      className="grid size-11 place-items-center rounded-lg text-[#efe8d9] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e6ad5c]"
      onClick={() => { dialog.current.showModal(); setOpen(true); }}>
      <Menu size={21} aria-hidden="true" />
    </button>
    <dialog ref={dialog} aria-labelledby="management-menu-title"
      className="management-menu paper-ui fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-full border-r border-line bg-surface p-4 text-ink backdrop:bg-black/40"
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div className="min-h-full">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="management-menu-title" className="font-bold">Điều hướng</h2>
          <button type="button" aria-label="Đóng menu" className="grid size-11 place-items-center rounded-lg hover:bg-rail"
            onClick={() => dialog.current.close()}><X size={20} aria-hidden="true" /></button>
        </div>
        {open && <ManagementNavigation {...props} onNavigate={() => dialog.current.close()} />}
      </div>
    </dialog>
  </div>;
}

export default function ApplicationShell({ bankEnabled, gradingEnabled }) {
  const location = useLocation();
  const entryContext = useOutletContext();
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

  return <div className="application-shell paper-ui min-h-dvh bg-canvas text-ink">
    <header className="border-b border-[#5a3d28] bg-[#3d291a] text-[#fbf7ee] shadow-[0_2px_10px_rgba(29,24,19,0.16)]">
      <div className="flex min-h-[72px] w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:min-h-[76px] sm:px-6 sm:py-3.5 min-[900px]:flex-nowrap min-[900px]:gap-x-3 lg:gap-x-6 lg:px-10">
        <MobileNavigation pathname={location.pathname} {...navigation} />
        <Link to="/" onClick={guardNavigation} aria-disabled={isSigningOut}
          tabIndex={isSigningOut ? -1 : undefined} aria-label="Trang giới thiệu Exam Mirror" className="min-w-0 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e6ad5c]">
          <BrandLogo size="sm" variant="light" className="!w-28 min-[900px]:!w-32 xl:!w-44" />
        </Link>
        <div className="hidden min-w-0 items-center min-[900px]:flex">
          <ManagementNavigation {...navigation} tone="dark" />
        </div>
        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">
          <NavLink
            to="/settings"
            onClick={guardNavigation}
            aria-disabled={isSigningOut}
            tabIndex={isSigningOut ? -1 : undefined}
            title="Cài đặt tài khoản"
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2.5 py-1 text-[#efe8d9] transition-colors hover:bg-white/10 hover:text-[#fbf7ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e6ad5c] aria-[current=page]:bg-white/15 aria-[current=page]:text-[#fbf7ee] aria-[current=page]:ring-1 aria-[current=page]:ring-[#e6ad5c]/50"
          >
            <UserAvatar key={`${user?.id}:${avatar}`} src={avatar} name={name} />
            <span className="max-w-16 truncate text-xs font-semibold sm:max-w-44 sm:text-sm">{name}</span>
          </NavLink>
          <button type="button" disabled={signOut === 'pending'} onClick={handleSignOut}
            className="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold text-[#e6ad5c] hover:bg-white/10 hover:text-[#f0bf78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e6ad5c] disabled:opacity-50 sm:text-sm">
            {signOut === 'pending' ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
        </div>
      </div>
      {signOut === 'error' && <p role="alert" className="w-full border-t border-white/10 px-4 py-2 text-sm text-[#fda4af] sm:px-6 lg:px-10">Không thể đăng xuất. Vui lòng thử lại.</p>}
    </header>
    <div inert={isSigningOut ? "" : undefined} aria-busy={isSigningOut}>
      <Outlet context={outletContext} />
    </div>
  </div>;
}
