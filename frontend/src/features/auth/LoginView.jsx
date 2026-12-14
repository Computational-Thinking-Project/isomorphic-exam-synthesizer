import { Link } from 'react-router-dom';
import { Loader2, LogOut, RefreshCw, X } from 'lucide-react';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import { ENTRY_CTA_COPY } from '../entry/entryCtaCopy.js';
import GoogleMark from './GoogleMark.jsx';
import '../../styles/login.css';

export default function LoginView({ status, profileState, sessionNotice, notice, noticeIsError, isSubmitting,
  isSigningOut, signOutError, isButtonDisabled, onGoogle, onSignOut, onClose }) {
  const noticeTone = noticeIsError
    ? 'error'
    : isSubmitting || isSigningOut || status === 'checking' || profileState?.isLoading
      ? 'loading'
      : 'info';

  const isCompletingLogin = (status === 'checking' || status === 'profile_pending') && !profileState?.error;

  return (
    <>
      <div className="login-card-stack">
        <div className="login-card-sheet login-card-sheet--back" aria-hidden="true" />
        <div className="login-card-sheet login-card-sheet--front" aria-hidden="true" />
        <section className="login-card" aria-labelledby="login-title">
          <Link
            to="/"
            className="login-close login-back"
            onClick={onClose}
            aria-label="Đóng đăng nhập"
            title="Đóng"
          >
            <X size={18} aria-hidden="true" />
          </Link>
          <div className="login-card-intro">
            <h2 id="login-title" tabIndex={-1}>
              {isCompletingLogin ? 'Đang hoàn tất đăng nhập' : 'Đăng nhập'}
            </h2>
            {!isCompletingLogin && (
              <p>Dùng tài khoản Google để mở Thư viện đề và lưu đề gốc, câu đang duyệt.</p>
            )}
          </div>
          {isCompletingLogin ? (
            <p role="status" className="login-pending-status">
              <Loader2 size={16} className="animate-spin shrink-0" aria-hidden="true" />
              <span>
                {status === 'checking'
                  ? 'Đang kiểm tra phiên đăng nhập…'
                  : 'Đang tải hồ sơ và chuyển vào Thư viện đề…'}
              </span>
            </p>
          ) : (
            <>
              <button type="button" data-entry-cta="" className="entry-cta login-google"
                disabled={isButtonDisabled} onClick={onGoogle}>
                <span className="login-google-mark">{isSubmitting
                  ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <GoogleMark />}</span>
                <span>{isSubmitting ? 'Đang chuyển đến Google…' : ENTRY_CTA_COPY.loginWithGoogle}</span>
              </button>
              <div className="login-card-help"><span>Cần xem trước cách dùng?</span><Link to="/help">Xem hướng dẫn sử dụng</Link></div>
            </>
          )}
          {(status === 'profile_pending' || status === 'reauth_required') && (
            <button type="button" className="login-secondary" onClick={onSignOut} disabled={isSigningOut || isSubmitting}>
              <LogOut size={15} aria-hidden="true" />{isSigningOut ? 'Đang đăng xuất…' : 'Đăng xuất tài khoản hiện tại'}
            </button>
          )}
        </section>
      </div>
      <AtelierToastStack>
        {(sessionNotice || notice) && (
          <AtelierToast
            tone={noticeTone}
            role={noticeIsError ? 'alert' : 'status'}
            ariaLive={noticeIsError ? 'assertive' : 'polite'}
          >
            <p>{sessionNotice || notice}</p>
          </AtelierToast>
        )}
        {profileState?.error && (
          <AtelierToast
            tone="error"
            role="alert"
            actions={profileState.retry ? (
              <button
                type="button"
                className="atelier-toast-action"
                onClick={profileState.retry}
                disabled={isSubmitting || isSigningOut}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Thử lại tải hồ sơ</span>
              </button>
            ) : null}
          >
            <p>{profileState.error}</p>
          </AtelierToast>
        )}
        {signOutError && (
          <AtelierToast tone="error" role="alert">
            <p>{signOutError}</p>
          </AtelierToast>
        )}
      </AtelierToastStack>
    </>
  );
}
