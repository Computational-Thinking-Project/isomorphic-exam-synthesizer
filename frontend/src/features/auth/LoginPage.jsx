import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import LoginView from './LoginView.jsx';
import { getSupabase } from '../../services/supabase.js';
import { useAuthStore } from './authStore.js';
import { beginLibraryLogin, clearLibraryLogin } from '../entry/libraryArrivalIntent.js';
import { readWorkspaceLoginTarget, saveWorkspaceLoginTarget, workspaceLoginTarget } from './workspaceLoginTarget.js';

export default function LoginPage({ profileState, bankEnabled, gradingEnabled }) {
  const navigate = useNavigate();
  const location = useLocation();
  const entry = useOutletContext();
  const redirected = useRef(false);
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const requested = workspaceLoginTarget(location.state?.from, { bankEnabled, gradingEnabled });

  useLayoutEffect(() => {
    if (status !== 'authenticated' || !user) { redirected.current = false; return; }
    if (redirected.current) return;
    redirected.current = true;
    const destination = requested ?? workspaceLoginTarget(readWorkspaceLoginTarget(), { bankEnabled, gradingEnabled });
    saveWorkspaceLoginTarget(null);
    if (destination) entry?.cancelOAuth?.();
    else entry?.prepareLibraryArrival?.();
    navigate(destination ?? '/dashboard', { replace: true });
  }, [status, user, navigate, entry, requested, bankEnabled, gradingEnabled]);

  const sessionNotice =
    status === 'checking'
      ? 'Đang khôi phục phiên đăng nhập…'
      : status === 'reauth_required'
        ? 'Phiên hiện tại không thể tiếp tục sử dụng. Hãy đăng xuất rồi đăng nhập lại.'
        : profileState?.isLoading
          ? 'Đang tải hồ sơ…'
          : '';

  async function handleGoogleSignIn(event) {
    if (isSubmitting || isSigningOut) return;

    setSignOutError('');
    setNoticeIsError(false);
    setIsSubmitting(true);
    setNotice('Đang chuyển đến Google…');
    saveWorkspaceLoginTarget(requested);
    if (entry?.beginOAuth) entry.beginOAuth(event);
    else beginLibraryLogin(event);

    try {
      const { error } = await getSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/login`,
        },
      });

      if (error) throw error;
    } catch (cause) {
      saveWorkspaceLoginTarget(null);
      clearLibraryLogin();
      entry?.cancelOAuth?.();
      setNoticeIsError(true);
      setNotice(
        cause instanceof Error
          ? cause.message
          : 'Không thể bắt đầu đăng nhập. Vui lòng thử lại.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    if (isSubmitting || isSigningOut) return;

    setIsSigningOut(true);
    setSignOutError('');
    setNotice('');
    setNoticeIsError(false);
    clearLibraryLogin();
    saveWorkspaceLoginTarget(null);
    entry?.cancelOAuth?.();

    try {
      const { error } = await getSupabase().auth.signOut({
        scope: 'local',
      });

      if (error) throw error;

      setNotice('Đã đăng xuất.');
    } catch (cause) {
      setSignOutError(
        cause instanceof Error
          ? cause.message
          : 'Không thể đăng xuất. Vui lòng thử lại.',
      );
    } finally {
      setIsSigningOut(false);
    }
  }

  const isButtonDisabled =
    isSubmitting ||
    isSigningOut ||
    status === 'checking' ||
    status === 'profile_pending' ||
    status === 'reauth_required';

  return (
    <LoginView
      status={status} profileState={profileState} sessionNotice={sessionNotice}
      notice={notice} noticeIsError={noticeIsError} isSubmitting={isSubmitting}
      isSigningOut={isSigningOut} signOutError={signOutError} isButtonDisabled={isButtonDisabled}
      onGoogle={handleGoogleSignIn} onSignOut={handleSignOut}
    />
  );
}
