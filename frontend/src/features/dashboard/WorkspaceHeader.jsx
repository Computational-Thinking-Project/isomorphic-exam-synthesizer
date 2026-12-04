import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';
import { getSupabase } from '../../services/supabase.js';

export default function WorkspaceHeader({ bankEnabled, gradingEnabled }) {
  const [signOut, setSignOut] = useState('idle');
  async function handleSignOut() {
    setSignOut('pending');
    try {
      const { error } = await getSupabase().auth.signOut({ scope: 'local' });
      if (error) throw error;
      setSignOut('idle');
    } catch {
      setSignOut('error');
    }
  }
  return <header className="border-b border-line bg-surface text-ink">
    <div className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-8">
      <Link className="font-bold text-strong" to="/dashboard">Exam Mirror</Link>
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-highlight [&_[aria-current=page]]:underline" aria-label="Điều hướng chính">
        <NavLink to="/dashboard">Tổng quan</NavLink>
        {bankEnabled && <NavLink to={BANK_ROUTE}>Ngân hàng đề</NavLink>}
        {gradingEnabled && <NavLink to={GRADING_INDEX_ROUTE}>Chấm bài</NavLink>}
        <NavLink to="/statistics">Thống kê</NavLink>
      </nav>
      <nav className="flex flex-wrap gap-x-5 text-sm font-semibold text-highlight" aria-label="Cài đặt và hỗ trợ">
        <NavLink to="/settings">Cài đặt</NavLink>
        <NavLink to="/help">Trợ giúp</NavLink>
      </nav>
      <button type="button" onClick={handleSignOut} disabled={signOut === 'pending'}
        className="text-sm font-semibold text-highlight disabled:opacity-50">
        {signOut === 'pending' ? 'Đang đăng xuất…' : 'Đăng xuất'}
      </button>
      {signOut === 'error' && <p role="alert" className="text-danger">Không thể đăng xuất. Vui lòng thử lại.</p>}
    </div>
  </header>;
}
