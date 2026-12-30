import { Link, useLocation } from 'react-router-dom';
import BrandLogo from './BrandLogo.jsx';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../sessionPaths.js';

const FOOTER_FONT_FAMILY = "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif";

export default function AppFooter({
  authenticated = false,
  bankEnabled = false,
  gradingEnabled = false,
  isSigningOut = false,
}) {
  const { pathname } = useLocation();
  const navLinks = authenticated
    ? [
        ['/dashboard', 'Tổng quan'],
        ...(bankEnabled ? [[BANK_ROUTE, 'Ngân hàng đề']] : []),
        ...(gradingEnabled ? [[GRADING_INDEX_ROUTE, 'Chấm bài']] : []),
        ['/statistics', 'Thống kê'],
        ['/help', 'Trợ giúp'],
        ['/settings', 'Cài đặt tài khoản'],
      ]
    : [
        ['/', 'Trang giới thiệu'],
        ['/login', 'Đăng nhập'],
        ['/help', 'Trợ giúp'],
      ];

  const handleLinkClick = (targetPath) => (event) => {
    if (isSigningOut) {
      event.preventDefault();
      return;
    }
    if (pathname === targetPath && window.scrollY > 0) {
      window.scrollTo?.(0, 0);
    }
  };

  return (
    <footer
      style={{ fontFamily: FOOTER_FONT_FAMILY }}
      className="border-t border-[#D4C3A6] bg-[#E9DEC9] text-[#2A1E15]"
    >
      <div className="mx-auto w-full max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:items-start lg:gap-12">
          <div className="flex flex-col items-center text-center md:col-span-4">
            <Link
              to="/"
              onClick={handleLinkClick('/')}
              aria-disabled={isSigningOut}
              tabIndex={isSigningOut ? -1 : undefined}
              aria-label="Trang giới thiệu Exam Mirror"
              className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A5B13]"
            >
              <BrandLogo layout="stacked" variant="warm" size="lg" />
            </Link>
            <p className="mt-3 max-w-xs text-center text-sm leading-relaxed text-[#5C4938]">
              Công cụ nhân bản mã đề Toán Đại số đẳng cấu dành cho giáo viên và giảng viên.
            </p>
          </div>

          <div className="md:col-span-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#5C4938]">
              Điều hướng
            </h2>
            <nav
              aria-label="Điều hướng chân trang"
              className={navLinks.length > 4 ? 'mt-2.5 grid grid-cols-2 gap-x-6' : 'mt-2.5 flex flex-col items-start'}
            >
              {navLinks.map(([path, label]) => (
                <Link
                  key={path}
                  to={path}
                  onClick={handleLinkClick(path)}
                  aria-disabled={isSigningOut}
                  tabIndex={isSigningOut ? -1 : undefined}
                  className="inline-flex min-h-11 items-center rounded text-sm font-medium text-[#5C4938] transition-[color,transform] duration-150 ease-out hover:translate-x-0.5 hover:text-[#9A5B13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A5B13] motion-reduce:transform-none"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="md:col-span-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#5C4938]">
              Thông tin đồ án
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#5C4938]">
              <li>Trường ĐH Khoa học Tự nhiên, ĐHQG-HCM (HCMUS)</li>
              <li>Môn CSC10014 — Tư Duy Tính Toán (Nhóm 04)</li>
              <li>Phạm vi MVP: Toán Đại số không cần hình vẽ</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-[#3D291A]/12 bg-[#DFD1B8]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-xs font-medium text-[#5C4938] sm:px-6 lg:px-10">
          <span>© 2026 Exam Mirror</span>
          <span>Paper Atelier — MVP Toán Đại số</span>
        </div>
      </div>
    </footer>
  );
}
