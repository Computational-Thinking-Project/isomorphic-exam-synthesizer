import { Link, useOutletContext } from 'react-router-dom';
import { AlertCircle, AlertTriangle, ArrowLeft, Info, Loader2, LogOut, RefreshCw } from 'lucide-react';
import EntryStory from '../entry/EntryStory.jsx';
import { ENTRY_CTA_COPY } from '../entry/entryCtaCopy.js';
import GoogleMark from './GoogleMark.jsx';
import '../../styles/login.css';

export default function LoginView({ status, profileState, sessionNotice, notice, noticeIsError, isSubmitting,
  isSigningOut, signOutError, isButtonDisabled, onGoogle, onSignOut }) {
  const entry = useOutletContext();
  return (
    <div className="entry-login-view">
      <Link to="/" className="login-back" onClick={(event) => entry?.prepareNavigation?.(event, '/')}>
        <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />Quay lại trang giới thiệu
      </Link>
      <div className="entry-login-layout">
        <div className="login-story-column">
          <EntryStory mode="login" />
          <div data-login-paper-anchor="" className="login-paper-anchor" aria-hidden="true" />
        </div>
        <div className="login-card-column">
          <div className="login-card-stack">
            <div className="login-card-sheet login-card-sheet--back" aria-hidden="true" />
            <div className="login-card-sheet login-card-sheet--front" aria-hidden="true" />
            <section className="login-card" aria-labelledby="login-title">
              <div className="login-card-intro">
                <h2 id="login-title" tabIndex={-1}>Đăng nhập</h2>
                <p>Dùng tài khoản Google để quản lý thư viện đề gốc và lưu tiến độ sinh mã đề.</p>
              </div>
              <button type="button" data-entry-cta="" className="entry-cta login-google"
                disabled={isButtonDisabled} onClick={onGoogle}
                onFocus={() => entry?.finishCtaBridge?.()} onPointerDown={() => entry?.finishCtaBridge?.()}>
                <span className="login-google-mark">{isSubmitting
                  ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <GoogleMark />}</span>
                <span>{isSubmitting ? 'Đang chuyển đến Google…' : ENTRY_CTA_COPY.loginWithGoogle}</span>
              </button>
              <div className="login-card-help"><span>Chưa muốn đăng nhập?</span><Link to="/help">Trung tâm trợ giúp</Link></div>
              {(status === 'profile_pending' || status === 'reauth_required') && (
                <button type="button" className="login-secondary" onClick={onSignOut} disabled={isSigningOut || isSubmitting}>
                  <LogOut size={15} aria-hidden="true" />{isSigningOut ? 'Đang đăng xuất…' : 'Đăng xuất tài khoản hiện tại'}
                </button>
              )}
              {(sessionNotice || notice) && (
                <div role={noticeIsError ? 'alert' : 'status'} aria-live={noticeIsError ? 'assertive' : 'polite'}
                  className={`login-feedback ${noticeIsError ? 'login-feedback--error' : ''}`}>
                  {noticeIsError ? <AlertCircle size={16} aria-hidden="true" />
                    : isSubmitting || isSigningOut || status === 'checking' || profileState?.isLoading
                      ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}
                  <p>{sessionNotice || notice}</p>
                </div>
              )}
              {profileState?.error && (
                <div role="alert" className="login-feedback login-feedback--error login-profile-error">
                  <div><AlertCircle size={16} aria-hidden="true" /><p>{profileState.error}</p></div>
                  {profileState.retry && <button type="button" className="login-secondary" onClick={profileState.retry} disabled={isSubmitting || isSigningOut}>
                    <RefreshCw size={14} aria-hidden="true" />Thử lại tải hồ sơ
                  </button>}
                </div>
              )}
              {signOutError && <div role="alert" className="login-feedback login-feedback--error">
                <AlertTriangle size={16} aria-hidden="true" /><p>{signOutError}</p>
              </div>}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
