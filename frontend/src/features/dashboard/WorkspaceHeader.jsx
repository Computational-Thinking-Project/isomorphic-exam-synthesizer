import { Link, NavLink } from 'react-router-dom';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';

export default function WorkspaceHeader({ bankEnabled, gradingEnabled }) {
  return <header className="border-b border-line bg-surface text-ink">
    <div className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-8">
      <Link className="font-bold text-strong" to="/dashboard">Exam Mirror</Link>
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-highlight [&_[aria-current=page]]:underline" aria-label="Điều hướng chính">
        <NavLink to="/dashboard">{bankEnabled ? 'Đề nháp' : 'Thư viện đề'}</NavLink>
        {bankEnabled && <NavLink to={BANK_ROUTE}>Ngân hàng đề</NavLink>}
        {gradingEnabled && <NavLink to={GRADING_INDEX_ROUTE}>Chấm bài</NavLink>}
      </nav>
    </div>
  </header>;
}
