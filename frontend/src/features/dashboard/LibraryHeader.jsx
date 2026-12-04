import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, FolderOpen, HelpCircle, LogOut, Menu, Settings, ChartNoAxesCombined, ClipboardCheck, X } from 'lucide-react';
import UserAvatar from '../auth/UserAvatar.jsx';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';

function LibraryDrawer({ onClose, onCreate, isCreating, onSignOut, isSigningOut, bankEnabled, gradingEnabled }) {
  const panelRef = useRef(null);
  useEffect(() => {
    const trigger = document.activeElement;
    const panel = panelRef.current;
    const bodyStyle = document.body?.style;
    const overflow = bodyStyle?.overflow;
    if (bodyStyle) bodyStyle.overflow = 'hidden';
    panel?.querySelector('button')?.focus();
    const keydown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const controls = [...panel.querySelectorAll('a[href],button:not([disabled])')];
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      if (bodyStyle) bodyStyle.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      if ((!document.activeElement || document.activeElement === document.body || panel?.contains(document.activeElement))
        && trigger?.isConnected !== false) trigger?.focus();
    };
  }, [onClose]);
  return <div className="library-drawer-overlay" role="presentation">
    <button type="button" className="library-drawer-scrim" tabIndex={-1} aria-label="Đóng menu" onClick={onClose} />
    <aside ref={panelRef} className="library-drawer" role="dialog" aria-modal="true" aria-labelledby="library-menu-title">
      <div className="library-drawer-title"><h2 id="library-menu-title">Exam Mirror</h2>
        <button type="button" aria-label="Đóng menu điều hướng" onClick={onClose}><X size={18} aria-hidden="true" /></button></div>
      <nav aria-label="Điều hướng chính">
        <button type="button" aria-current="page" onClick={onClose}><FolderOpen size={18} aria-hidden="true" />{bankEnabled ? 'Đề nháp' : 'Thư viện đề'}</button>
        <button type="button" disabled={isCreating} onClick={(event) => { onClose(); onCreate(event); }}><FilePlus2 size={18} aria-hidden="true" />Tạo bộ đề mới</button>
        <Link to="/statistics" onClick={onClose}><ChartNoAxesCombined size={18} aria-hidden="true" />Thống kê sử dụng</Link>
        {bankEnabled && <Link to={BANK_ROUTE} onClick={onClose}><FolderOpen size={18} aria-hidden="true" />Ngân hàng đề</Link>}
        {gradingEnabled && <Link to={GRADING_INDEX_ROUTE} onClick={onClose}><ClipboardCheck size={18} aria-hidden="true" />Chấm bài</Link>}
        <Link to="/settings" onClick={onClose}><Settings size={18} aria-hidden="true" />Cài đặt cá nhân</Link>
        <Link to="/help" state={{ fromDashboard: true }} onClick={onClose}><HelpCircle size={18} aria-hidden="true" />Trợ giúp</Link>
      </nav>
      <button type="button" className="library-signout" disabled={isSigningOut} onClick={() => { onClose(); void onSignOut(); }}>
        <LogOut size={17} aria-hidden="true" />{isSigningOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
    </aside>
  </div>;
}

export default function LibraryHeader({ displayName, avatarUrl, avatarKey, onCreate, isCreating = false, onSignOut, isSigningOut, bankEnabled = false, gradingEnabled = false }) {
  const [open, setOpen] = useState(false);
  // A stable close callback keeps focus/scroll ownership for the lifetime of a drawer.
  const closeRef = useRef(() => setOpen(false));
  return <>
    <header className="library-header">
      <button type="button" className="library-menu-trigger" aria-label="Mở menu điều hướng" aria-expanded={open}
        onClick={() => setOpen(true)}><Menu size={20} strokeWidth={1.9} aria-hidden="true" /></button>
      <Link to="/settings" className="library-account" aria-label="Cài đặt cá nhân">
        <span title={displayName}>{displayName}</span><UserAvatar key={avatarKey} src={avatarUrl} name={displayName} />
      </Link>
    </header>
    {open && <LibraryDrawer onClose={closeRef.current} onCreate={onCreate} isCreating={isCreating} onSignOut={onSignOut}
      isSigningOut={isSigningOut} bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} />}
  </>;
}
