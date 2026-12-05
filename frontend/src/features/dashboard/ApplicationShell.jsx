import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';
import { BANK_ROUTE, DRAFTS_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';
import { getSupabase } from '../../services/supabase.js';
import { useAuthStore } from '../auth/authStore.js';
import { googleAvatarUrl } from '../auth/googleAvatarUrl.js';
import UserAvatar from '../auth/UserAvatar.jsx';

function ManagementNavigation({ bankEnabled, gradingEnabled, onNavigate }) {
  const links = [
    ['/dashboard', 'Tổng quan'],
    [DRAFTS_ROUTE, 'Đề đang thực hiện'],
    ...(bankEnabled ? [[BANK_ROUTE, 'Ngân hàng đề']] : []),
    ...(gradingEnabled ? [[GRADING_INDEX_ROUTE, 'Chấm bài']] : []),
    ['/statistics', 'Thống kê'],
    ['/settings', 'Cài đặt'],
    ['/help', 'Trợ giúp'],
  ];
  return <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 lg:flex-row lg:flex-wrap">
    {links.map(([path, label]) => (
      <NavLink key={path} to={path} end={path !== BANK_ROUTE} onClick={onNavigate}
        className="flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold hover:bg-rail focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight aria-[current=page]:bg-rail aria-[current=page]:text-highlight">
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
    const desktop = window.matchMedia?.('(min-width: 1024px)');
    const closeOnDesktop = (event) => { if (event.matches) dialog.current?.close(); };
    desktop?.addEventListener('change', closeOnDesktop);
    return () => desktop?.removeEventListener('change', closeOnDesktop);
  }, []);
  return <div className="lg:hidden">
    <button ref={trigger} type="button" aria-label="Mở menu điều hướng" aria-expanded={open} aria-haspopup="dialog"
      className="grid size-11 place-items-center rounded-lg hover:bg-rail"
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
  const [signOut, setSignOut] = useState('idle');
  const mountedRef = useRef(true);
  const beforeSignOutHandlers = useRef(new Set());
  const name = user?.name?.trim() || user?.email || 'Tài khoản';
  const avatar = googleAvatarUrl(user?.id, session?.user);
  const navigation = { bankEnabled, gradingEnabled };

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  async function handleSignOut() {
    if (signOut === 'pending') return;
    for (const handler of [...beforeSignOutHandlers.current]) handler();
    entryContext?.cancelSourceWarmup?.();
    setSignOut('pending');
    try {
      const { error } = await getSupabase().auth.signOut({ scope: 'local' });
      if (error) throw error;
      if (mountedRef.current) setSignOut('idle');
    } catch {
      if (mountedRef.current) setSignOut('error');
    }
  }

  const outletContext = useMemo(() => ({
    ...(entryContext ?? {}),
    isSigningOut: signOut === 'pending',
    registerBeforeSignOut(handler) {
      beforeSignOutHandlers.current.add(handler);
      return () => { beforeSignOutHandlers.current.delete(handler); };
    },
  }), [entryContext, signOut]);

  return <div className="application-shell paper-ui min-h-dvh bg-canvas text-ink">
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-x-2 px-3 py-2 sm:px-8">
        <MobileNavigation pathname={location.pathname} {...navigation} />
        <Link to="/dashboard" aria-label="Tổng quan Exam Mirror" className="min-w-0">
          <BrandLogo size="sm" className="!w-28 sm:!w-44" />
        </Link>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <UserAvatar key={`${user?.id}:${avatar}`} src={avatar} name={name} />
          <span className="max-w-14 truncate text-xs font-semibold sm:max-w-44 sm:text-sm" title={name}>{name}</span>
          <button type="button" disabled={signOut === 'pending'} onClick={handleSignOut}
            className="min-h-11 whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-highlight hover:bg-rail disabled:opacity-50 sm:text-sm">
            {signOut === 'pending' ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
        </div>
        <div className="hidden w-full border-t border-line pt-1 lg:block">
          <ManagementNavigation {...navigation} />
        </div>
        {signOut === 'error' && <p role="alert" className="w-full text-sm text-danger">Không thể đăng xuất. Vui lòng thử lại.</p>}
      </div>
    </header>
    <Outlet context={outletContext} />
  </div>;
}
