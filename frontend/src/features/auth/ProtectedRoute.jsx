import { Link, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useAuthStore } from './authStore.js';

export default function ProtectedRoute({ profileState }) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const parentContext = useOutletContext();

  if (status === 'checking') {
    return (
      <div className="paper-ui ws-canvas min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[24px] border border-[#1d1813]/12 bg-[#efe8d9] p-1.5 shadow-[0_18px_40px_rgba(61,41,26,0.1)]">
          <div className="rounded-[18px] border border-[#3d291a]/10 bg-[#fbf7ee] p-6 text-center text-[#1d1813]">
            <p role="status" className="text-sm font-medium text-[#5b5145]">
              Đang kiểm tra phiên đăng nhập…
            </p>
          </div>
        </div>
      </div>
    );
  }

  // A restored session still needs profile verification. Keep the requested URL
  // while blocking the outlet, so a reload does not detour through Login.
  if (status === 'profile_pending') {
    return (
      <div className="paper-ui ws-canvas min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[24px] border border-[#1d1813]/12 bg-[#efe8d9] p-1.5 shadow-[0_18px_40px_rgba(61,41,26,0.1)]">
          <section aria-label="Xác minh tài khoản" className="rounded-[18px] border border-[#3d291a]/10 bg-[#fbf7ee] p-6 text-[#1d1813]">
            {profileState?.error ? (
              <div role="alert" className="text-[#a32b32]">
                <p className="text-sm">{profileState.error}</p>
                <button type="button" onClick={profileState.retry}
                  className="mt-3 rounded-full border border-[#a32b32]/30 bg-[#fff1f2] px-4 py-2 text-sm font-semibold text-[#a32b32] hover:bg-[#ffe4e6] transition-colors">
                  Thử lại tải hồ sơ
                </button>
              </div>
            ) : <p role="status" className="text-sm font-medium text-[#5b5145]">Đang xác minh hồ sơ tài khoản…</p>}
            <Link to="/login" replace className="mt-4 inline-block text-sm font-semibold text-[#8c5828] hover:text-[#6e441e] hover:underline">
              Quay về đăng nhập
            </Link>
          </section>
        </div>
      </div>
    );
  }

  if (status !== 'authenticated' || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  return <Outlet context={parentContext} />;
}
