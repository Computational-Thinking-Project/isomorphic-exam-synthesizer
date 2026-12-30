import { useEffect, useState } from 'react';
import {
  createBrowserRouter,
  Navigate,
  Route,
  RouterProvider,
  Routes,
  useLocation,
  useMatch,
} from 'react-router-dom';
import LoginPage from './features/auth/LoginPage.jsx';
import ProtectedRoute from './features/auth/ProtectedRoute.jsx';
import { useAuthStore } from './features/auth/authStore.js';
import { useAuthProfile } from './features/auth/useAuthProfile.js';
import DashboardRoute from './features/dashboard/DashboardRoute.jsx';
import BankRoute from './features/bank/BankRoute.jsx';
import StatisticsPage from './features/statistics/StatisticsPage.jsx';
import SettingsPage from './features/settings/SettingsPage.jsx';
import HelpPage from './features/help/HelpPage.jsx';
import ApplicationShell from './features/dashboard/ApplicationShell.jsx';
import AppFooter from './components/AppFooter.jsx';
import { AtelierToast, AtelierToastStack } from './components/AtelierToast.jsx';
import Stage1Route from './features/stage1-ingestion/Stage1Route.jsx';
import Stage2ConfigPage from './features/stage2-config/Stage2ConfigPage.jsx';
import {
  STAGE1_ROUTE,
  STAGE2_ROUTE,
  STAGE3_ROUTE,
  STAGE3_PREVIEW_ROUTE,
  EXPORT_ROUTE,
  GRADING_ROUTE,
  GRADING_INDEX_ROUTE,
  BANK_ROUTE,
  BANK_DETAIL_ROUTE,
  LEGACY_DRAFT_ROUTES,
  legacyDraftDestination,
} from './sessionPaths.js';
import Stage3ReviewPage from './features/stage3-review/Stage3ReviewPage.jsx';
import Stage3PreviewPage from './features/stage3-preview/Stage3PreviewPage.jsx';
import ExtFinalizePage from './features/stage3-preview/ExtFinalizePage.jsx';
import SessionExportPage from './features/export/SessionExportPage.jsx';
import { pdfGradingEnabled } from './features/grading/gradingConfig.js';
import GradingPage from './features/grading/GradingPage.jsx';
import GradingIndexPage from './features/grading/GradingIndexPage.jsx';
import { getSupabase } from './services/supabase.js';
import { classifyAuthError } from './services/authErrors.js';
import LandingRoute from './features/entry/LandingRoute.jsx';
import PublicEntryShell from './features/entry/PublicEntryShell.jsx';
import { isSourceNewPath, isSourceRoutePath } from './features/entry/sourceArrivalIntent.js';
import { isConfigRoutePath } from './features/entry/configArrivalIntent.js';
import WorkspacePrototypePreview from './features/prototype/WorkspacePrototypePreview.jsx';

let browserRouter;

export default function App() {
  browserRouter ??= createBrowserRouter([{ path: '*', element: <AppRoutes /> }]);
  return <RouterProvider router={browserRouter} />;
}

export function AppRoutes({
  bankEnabled = import.meta.env?.VITE_EXT04_BANK_ENABLED === 'true',
  gradingEnabled = pdfGradingEnabled,
  exportEnabled = import.meta.env?.VITE_PRIVATE_EXPORT_ENABLED === 'true',
} = {}) {
  return <SessionRoutes bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} exportEnabled={exportEnabled} />;
}

function SessionRoutes({ bankEnabled, gradingEnabled, exportEnabled }) {
  const { pathname: path, search } = useLocation();
  const isHero = path === '/' || path === '/login';
  const isHelp = useMatch('/help');
  const isLibrary = path === '/dashboard';
  const isEntry = ['/', '/login'].includes(path)
    || isSourceRoutePath(path) || isSourceNewPath(path) || isConfigRoutePath(path);
  const [authMessage, setAuthMessage] = useState(null);
  const [authAttempt, setAuthAttempt] = useState(0);
  const setChecking = useAuthStore((state) => state.setChecking);
  const setSession = useAuthStore((state) => state.setSession);
  const authenticated = useAuthStore((state) => state.status === 'authenticated');
  const isSigningOut = useAuthStore((state) => state.signOutStatus === 'pending');
  const profileState = useAuthProfile();

  useEffect(() => {
    let active = true;
    let subscription;
    let revision = 0;

    setChecking();
    setAuthMessage(null);

    const bootstrapVersion = useAuthStore.getState().sessionVersion;

    function canApplyBootstrap() {
      return (
        active &&
        revision === 0 &&
        useAuthStore.getState().sessionVersion === bootstrapVersion
      );
    }

    function handleFailure(cause) {
      if (!canApplyBootstrap()) return;

      const kind = classifyAuthError(cause);

      if (kind === 'expired') {
        setSession(null);
        setAuthMessage({
          kind: 'error',
          text: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
          retry: false,
        });
        return;
      }

      // Chưa xác minh được phiên: tiếp tục chặn truy cập,
      // giữ nguyên phiên lưu trong SDK và cho phép thử lại.
      setAuthMessage({
        kind: 'error',
        text: kind === 'temporary'
          ? 'Không thể kết nối để kiểm tra phiên. Kiểm tra mạng rồi thử lại.'
          : 'Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại.',
        retry: true,
      });
    }

    try {
      const supabase = getSupabase();

      const { data } = supabase.auth.onAuthStateChange(
        (event, nextSession) => {
          if (!active || event === 'INITIAL_SESSION') return;

          revision += 1;
          setSession(nextSession);

          setAuthMessage(
            event === 'SIGNED_OUT'
              ? {
                  kind: 'info',
                  text: 'Phiên đăng nhập đã kết thúc. Bạn có thể đăng nhập lại.',
                  retry: false,
                }
              : null,
          );
        },
      );

      subscription = data.subscription;

      supabase.auth.getSession()
        .then(({ data: sessionData, error }) => {
          if (!canApplyBootstrap()) return;

          if (error) {
            handleFailure(error);
            return;
          }

          setSession(sessionData.session);
          setAuthMessage(null);
        })
        .catch(handleFailure);
    } catch (cause) {
      handleFailure(cause);
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [authAttempt, setChecking, setSession]);

  return (
    <div className="flex min-h-dvh flex-col">
      <div
        className={
          isLibrary
            ? 'relative z-10 entry-route-frame entry-route-frame-library flex-1'
            : isHero
              ? 'relative z-10 entry-route-frame entry-route-frame-hero flex-1'
              : isEntry
                ? 'relative z-10 entry-route-frame'
                : 'relative z-10 flex flex-1 flex-col'
        }
      >
        <AtelierToastStack>
          {authMessage && (
            <AtelierToast
              tone={authMessage.kind === 'error' ? 'error' : 'info'}
              role={authMessage.kind === 'error' ? 'alert' : 'status'}
              actions={authMessage.retry ? (
                <button
                  type="button"
                  onClick={() => setAuthAttempt((attempt) => attempt + 1)}
                  className="atelier-toast-action"
                >
                  Thử lại
                </button>
              ) : null}
            >
              <p>{authMessage.text}</p>
            </AtelierToast>
          )}
        </AtelierToastStack>

        <Routes>
          <Route element={<PublicEntryShell bootstrapFailed={authMessage?.kind === 'error'} />}>
            <Route path="/" element={<LandingRoute bootstrapFailed={authMessage?.kind === 'error'} />} />
            <Route path="/login" element={<LandingRoute><LoginPage profileState={profileState} bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} /></LandingRoute>} />
            <Route element={<ProtectedRoute profileState={profileState} />}>
              <Route element={<ApplicationShell bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} />}>
                <Route path="/dashboard" element={<DashboardRoute bankEnabled={bankEnabled} />} />
                {LEGACY_DRAFT_ROUTES.map((path) => <Route key={path} path={path}
                  element={<Navigate to={legacyDraftDestination(search)} replace />} />)}
                <Route path={STAGE1_ROUTE} element={<Stage1Route />} />
                <Route path={STAGE2_ROUTE} element={<Stage2ConfigPage />} />
              </Route>
            </Route>
          </Route>

          <Route element={<ProtectedRoute profileState={profileState} />}>
            <Route element={<ApplicationShell bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} />}>
              {bankEnabled && <Route path={BANK_ROUTE} element={<BankRoute gradingEnabled={gradingEnabled} exportEnabled={exportEnabled} />} />}
              {bankEnabled && <Route path={BANK_DETAIL_ROUTE} element={<BankRoute gradingEnabled={gradingEnabled} exportEnabled={exportEnabled} />} />}
              <Route path="/statistics" element={<StatisticsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              {gradingEnabled && <Route path={GRADING_INDEX_ROUTE} element={<GradingIndexPage bankEnabled={bankEnabled} />} />}
              {authenticated && <Route path="/help" element={<HelpPage insideShell />} />}
              <Route path={STAGE3_ROUTE} element={<Stage3ReviewPage />} />
              <Route path={STAGE3_PREVIEW_ROUTE} element={import.meta.env?.VITE_EXT04_FINALIZE_ENABLED === 'true'
                ? <ExtFinalizePage bankEnabled={bankEnabled} exportEnabled={exportEnabled} />
                : <Stage3PreviewPage exportEnabled={exportEnabled} />} />
              <Route path={EXPORT_ROUTE} element={<SessionExportPage />} />
              {gradingEnabled && <Route path={GRADING_ROUTE} element={<GradingPage />} />}
            </Route>
          </Route>

          {!authenticated && <Route path="/help" element={<HelpPage />} />}
          {import.meta.env?.DEV && <Route path="/prototype/*" element={<WorkspacePrototypePreview />} />}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </div>
      {(isHero || isHelp) && (
        <AppFooter
          authenticated={authenticated}
          bankEnabled={bankEnabled}
          gradingEnabled={gradingEnabled}
          isSigningOut={isSigningOut}
        />
      )}
    </div>
  );
}
