import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { getSupabase } from '../../services/supabase.js';
import { useAuthStore } from '../auth/authStore.js';
import { googleAvatarUrl } from '../auth/googleAvatarUrl.js';
import UserAvatar from '../auth/UserAvatar.jsx';
import { entryLayoutRect } from './entryPaperGeometry.js';
import { mountEntryPaper, visibleEntryRect } from './entryPaperPlacement.js';
import { committedEntryIntent, makeEntryIntent } from './entryNavigation.js';
import { ENTRY_EASE, ENTRY_LOGO_MS } from './entryPaperTiming.js';
import EntryCtaBridge from './EntryCtaBridge.jsx';
import EntryExitStory from './EntryExitStory.jsx';
import BrandLogoSvg from '../../components/vector/BrandLogoSvg.jsx';
import EntryPaperArtwork from './artwork/EntryPaperArtwork.jsx';
import LibraryPaperLayer from '../paper-motion/LibraryPaperLayer.jsx';
import SourcePaperLayer from '../paper-motion/SourcePaperLayer.jsx';
import ConfigMotionLayer from '../paper-motion/ConfigMotionLayer.jsx';
import S04Background from '../paper-motion/S04Background.jsx';
import useSourceFrames from '../paper-motion/useSourceFrames.js';
import {
  beginLibraryLogin,
  clearLibraryLogin,
  peekLibraryLogin,
  takeLibraryLogin,
  committedLibraryIntent,
  makeHeroLibraryIntent,
  committedHeroLibraryIntent,
} from './libraryArrivalIntent.js';
import { committedSourceIntent, isSourceNewPath, isSourceRoutePath, makeSourceArrivalIntent } from './sourceArrivalIntent.js';
import { committedConfigIntent, isConfigRoutePath, makeConfigArrivalIntent } from './configArrivalIntent.js';
import '../../styles/entry.css';
import '../../styles/entry-extended.css';
import '../../styles/library.css';
import '../../styles/source.css';
import '../../styles/config.css';
import S00ExtendedSections from './landing/S00ExtendedSections.jsx';


function useEntryReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const change = () => setReduced(media.matches);
    media.addEventListener?.('change', change);
    change();
    return () => media.removeEventListener?.('change', change);
  }, []);
  return reduced;
}

export default function PublicEntryShell({ bootstrapFailed = false }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const { pathname } = location;
  const mode = isConfigRoutePath(pathname)
    ? 'config'
    : isSourceRoutePath(pathname)
      ? 'source'
      : isSourceNewPath(pathname)
        ? 'source-new'
        : pathname === '/dashboard'
          ? 'library'
          : pathname === '/login'
            ? 'login'
            : 'hero';
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const session = useAuthStore((state) => state.session);
  const signOutStatus = useAuthStore((state) => state.signOutStatus);
  const signOutError = useAuthStore((state) => state.signOutError);
  const authenticated = status === 'authenticated' && Boolean(user);
  const isSigningOut = signOutStatus === 'pending';
  const accountName = user?.name?.trim() || user?.email || 'Tài khoản';
  const avatar = googleAvatarUrl(user?.id, session?.user);
  const accountKey = useAuthStore((state) => `${state.user?.id ?? ''}:${state.sessionVersion}`);
  const restoring = mode === 'hero' && status === 'checking' && !bootstrapFailed;
  const rootRef = useRef(null);
  const paperRef = useRef(null);
  const logoRef = useRef(null);
  const pending = useRef(null);
  const previousKey = useRef(location.key);
  const libraryRectRef = useRef(null);
  const lastLibraryReadyRef = useRef(false);
  const sourceRectRef = useRef(null);
  const lastSourceReadyRef = useRef(false);
  const configMotionRef = useRef(null);
  const reduced = useEntryReducedMotion();
  const [bridgeFinished, setBridgeFinished] = useState(null);
  const [sourceWarming, setSourceWarming] = useState(false);
  const [arrivalFinished, setArrivalFinished] = useState(null);
  const [revealFinished, setRevealFinished] = useState(null);
  const [sourceArrivalFinished, setSourceArrivalFinished] = useState(null);
  const [sourceRevealFinished, setSourceRevealFinished] = useState(null);
  const [configSurfaceActive, setConfigSurfaceActive] = useState(true);
  const [configPreload, setConfigPreload] = useState(null);
  const configScope = useRef(null);
  configScope.current = { accountKey, routeKey: location.key, mode };
  const setConfigPreloadReady = useCallback((owner, snapshot) => {
    const scope = configScope.current;
    if (snapshot && (scope.mode !== 'source' || snapshot.accountKey !== scope.accountKey
      || snapshot.routeKey !== scope.routeKey)) return;
    setConfigPreload(previous => snapshot ? { ...snapshot, owner }
      : previous?.owner === owner ? null : previous);
  }, []);
  const configPreloadReady = Boolean(configPreload?.confirmed && configPreload.accountKey === accountKey
    && configPreload.sessionId?.toLowerCase() === pathname.split('/')[2]?.toLowerCase());
  const mountVersion = useRef({ generation: 0 });

  const transition = useMemo(() => {
    if (pending.current?.kind === 'hero-to-library') {
      return status === 'authenticated'
        && committedHeroLibraryIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced);
    }
    if (pending.current?.kind === 'verified-login') {
      return status === 'authenticated'
        && committedLibraryIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced);
    }
    if (pending.current?.kind === 'source-arrival') {
      return status === 'authenticated'
        && committedSourceIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced);
    }
    if (pending.current?.kind === 'config-arrival') {
      return status === 'authenticated'
        && committedConfigIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced);
    }
    return committedEntryIntent(pending.current, previousKey.current, location, navigationType, reduced);
  }, [location, navigationType, reduced, accountKey, status]);

  const delay = useMemo(() => (transition ? `${-Math.max(0, performance.now() - transition.startedAt)}ms` : '0ms'), [transition]);
  const moving = Boolean(transition && !transition.instant);
  const libraryMoving = mode === 'library' && moving && transition.kind !== 'source-arrival' && transition.kind !== 'config-arrival' && arrivalFinished !== transition.key;
  const libraryRevealing = mode === 'library' && moving && transition.kind !== 'source-arrival' && transition.kind !== 'config-arrival' && revealFinished !== transition.key;
  const sourceMoving = mode === 'source' && moving && transition.kind === 'source-arrival' && sourceArrivalFinished !== transition.key;
  const sourceRevealing = mode === 'source' && moving && transition.kind === 'source-arrival' && sourceRevealFinished !== transition.key;
  const configMoving = mode === 'config' && moving && transition.kind === 'config-arrival' && configSurfaceActive;

  const sourceFramesRef = useSourceFrames(!reduced && status === 'authenticated' && (mode === 'library' && sourceWarming || sourceMoving));
  const finishLibrary = useCallback(() => setArrivalFinished(transition?.key), [transition]);
  const finishSource = useCallback(() => setSourceArrivalFinished(transition?.key), [transition]);
  const onLibraryRect = useCallback((rect) => { libraryRectRef.current = rect; }, []);
  const onSourceRect = useCallback((rect) => { sourceRectRef.current = rect; }, []);
  const settleConfigMotion = useCallback(() => { configMotionRef.current?.settle(); }, []);

  useEffect(() => {
    if (mode !== 'library' || !moving || transition.kind === 'source-arrival') return;
    const timer = setTimeout(() => setRevealFinished(transition.key), Math.max(0, transition.startedAt + 1280 - performance.now()));
    return () => clearTimeout(timer);
  }, [mode, moving, transition]);

  useEffect(() => {
    if (mode !== 'source' || !moving || transition.kind !== 'source-arrival') return;
    const timer = setTimeout(() => setSourceRevealFinished(transition.key), Math.max(0, transition.startedAt + 460 - performance.now()));
    return () => clearTimeout(timer);
  }, [mode, moving, transition]);

  const revealControls = (event) => {
    const interactive = ['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)
      || event.target.closest?.('button,a,input,select,textarea');
    if (!interactive) return;
    if (libraryRevealing) setRevealFinished(transition.key);
    if (sourceRevealing) setSourceRevealFinished(transition.key);
  };

  const beginOAuth = useCallback((event) => {
    beginLibraryLogin(event);
  }, []);
  const cancelOAuth = useCallback(() => { clearLibraryLogin(); }, []);
  const prepareLibraryArrival = useCallback(() => {
    const ticket = takeLibraryLogin();
    const host = rootRef.current;
    const paper = visibleEntryRect(paperRef.current, host);
    if (status !== 'authenticated' || !ticket || !paper) { pending.current = null; return; }
    pending.current = {
      kind: 'verified-login',
      from: '/login',
      fromKey: location.key,
      accountKey,
      startedAt: performance.now(),
      instant: ticket.input !== 'pointer',
      paper,
      logo: visibleEntryRect(logoRef.current, host),
      story: visibleEntryRect(host?.querySelector('[data-entry-story]'), host),
    };
  }, [status, location.key, accountKey]);

  const prepareHeroLibraryArrival = useCallback((event) => {
    const host = rootRef.current;
    const paper = visibleEntryRect(paperRef.current, host);
    if (status !== 'authenticated' || !paper) { pending.current = null; return; }
    const intent = makeHeroLibraryIntent({
      event,
      from: pathname,
      fromKey: location.key,
      accountKey,
      now: () => performance.now(),
      paper,
      logo: visibleEntryRect(logoRef.current, host),
      story: visibleEntryRect(host?.querySelector('[data-entry-story]'), host),
      cta: visibleEntryRect(host?.querySelector('[data-entry-cta]'), host),
    });
    if (intent) pending.current = intent;
  }, [status, pathname, location.key, accountKey]);

  const cancelSourceWarmup = useCallback(() => {
    setSourceWarming(false);
  }, []);

  const handleSignOut = useCallback(() => {
    void useAuthStore.getState().signOut(
      () => getSupabase().auth.signOut({ scope: 'local' }),
      cancelSourceWarmup,
    );
  }, [cancelSourceWarmup]);

  const beginSourceWarmup = useCallback((event) => {
    if (reduced || mode !== 'library' || status !== 'authenticated' || !lastLibraryReadyRef.current || event?.detail === 0) {
      return;
    }
    setSourceWarming(true);
  }, [reduced, mode, status]);

  const prepareConfigArrival = useCallback((event, targetPath) => {
    if (status !== 'authenticated' || mode !== 'source' || !isConfigRoutePath(targetPath)) {
      pending.current = null;
      return;
    }
    const sourceRect = sourceRectRef.current
      ? configMotionRef.current?.readSourceMetrics(sourceRectRef.current)
      : null;
    const isPointer = Boolean(event && event.detail !== 0);
    const instant = Boolean(
      reduced ||
      !lastSourceReadyRef.current ||
      !isPointer ||
      !sourceRect,
    );
    if (!instant) configMotionRef.current?.captureSource(sourceRectRef.current);
    pending.current = makeConfigArrivalIntent({
      fromKey: location.key,
      accountKey,
      targetPath,
      sourceRect,
      input: isPointer ? 'pointer' : 'keyboard',
      instant,
      reason: reduced ? 'reduced' : !isPointer ? 'keyboard' : !lastSourceReadyRef.current
        ? 'source_not_settled' : !sourceRect ? 'invalid_geometry' : null,
      startedAt: performance.now(),
    });
  }, [status, mode, reduced, location.key, accountKey]);

  const prepareSourceArrival = useCallback((event, targetPath) => {
    if (status !== 'authenticated' || mode !== 'library' || !isSourceRoutePath(targetPath)) {
      pending.current = null;
      setSourceWarming(false);
      return;
    }
    const instant = Boolean(reduced || !lastLibraryReadyRef.current || event?.detail === 0 || !libraryRectRef.current);
    pending.current = makeSourceArrivalIntent({
      fromKey: location.key,
      accountKey,
      targetPath,
      paper: libraryRectRef.current,
      input: event?.detail === 0 ? 'keyboard' : 'pointer',
      instant,
      startedAt: performance.now(),
    });
  }, [status, mode, reduced, location.key, accountKey]);

  useEffect(() => {
    if (mode !== 'login' || status === 'reauth_required' || !peekLibraryLogin()) {
      clearLibraryLogin();
    }
  }, [mode, status]);

  useEffect(() => {
    if (mode !== 'library' || status !== 'authenticated') {
      setSourceWarming(false);
    }
  }, [mode, status, accountKey]);

  useEffect(() => {
    const lifetime = mountVersion.current;
    const version = ++lifetime.generation;
    const restore = (event) => { if (event.persisted) cancelOAuth(); };
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pageshow', restore);
      queueMicrotask(() => { if (lifetime.generation === version) clearLibraryLogin(); });
    };
  }, [cancelOAuth]);

  const prepareNavigation = useCallback((event, to) => {
    const host = rootRef.current;
    const intent = makeEntryIntent({
      event,
      from: pathname,
      to,
      fromKey: location.key,
      now: () => performance.now(),
      paper: visibleEntryRect(paperRef.current, host),
      logo: visibleEntryRect(logoRef.current, host),
      story: visibleEntryRect(host?.querySelector('[data-entry-story]'), host),
      cta: visibleEntryRect(host?.querySelector('[data-entry-cta]'), host),
    });
    if (intent) pending.current = intent;
  }, [pathname, location.key]);
  const finishCtaBridge = useCallback(() => setBridgeFinished(transition?.key), [transition]);

  useLayoutEffect(() => {
    if (mode !== 'hero' && window.scrollY > 0) {
      window.scrollTo?.(0, 0);
    }
    if (mode !== 'config') setConfigSurfaceActive(true);
    if (mode !== 'source' && mode !== 'config') setConfigPreload(null);
  }, [mode]);

  useLayoutEffect(() => {
    if (mode === 'source') {
      lastSourceReadyRef.current = status === 'authenticated' && !sourceMoving;
    } else if (mode !== 'config') {
      lastSourceReadyRef.current = false;
      sourceRectRef.current = null;
    }
  }, [mode, status, sourceMoving]);

  useLayoutEffect(() => {
    if (mode === 'library') {
      lastLibraryReadyRef.current = status === 'authenticated' && !libraryMoving;
    } else if (mode !== 'source') {
      lastLibraryReadyRef.current = false;
      libraryRectRef.current = null;
    }
  }, [mode, status, libraryMoving]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const image = paperRef.current;
    if (!root || !image || restoring || mode === 'library' || mode === 'source' || mode === 'source-new' || mode === 'config') return;
    return mountEntryPaper({ host: root, image, mode, transition });
  }, [mode, restoring, transition]);

  useLayoutEffect(() => {
    previousKey.current = location.key;
    if (!transition && mode !== 'library' && mode !== 'source') return;
    const host = rootRef.current;
    const logo = logoRef.current;
    const rect = logo ? entryLayoutRect(logo, host) : null;
    const elapsed = transition ? Math.max(0, performance.now() - transition.startedAt) : ENTRY_LOGO_MS;
    let animation;
    if (moving && transition.kind !== 'source-arrival' && transition.kind !== 'config-arrival' && transition.logo && rect && rect.width > 0 && rect.height > 0 && logo?.animate && elapsed < ENTRY_LOGO_MS && (Math.abs(transition.logo.left - rect.left) > 1 || Math.abs(transition.logo.top - rect.top) > 1)) {
      animation = logo.animate([
        { transform: `translate(${transition.logo.left - rect.left}px, ${transition.logo.top - rect.top}px) scale(${transition.logo.width / rect.width}, ${transition.logo.height / rect.height})` },
        { transform: 'none' },
      ], { duration: ENTRY_LOGO_MS, easing: ENTRY_EASE });
      animation.currentTime = elapsed;
    }
    const active = document.activeElement;
    if (!active || active === document.body || !host?.contains(active)) {
      const targetId = mode === 'config'
        ? '#config-heading'
        : mode === 'source'
          ? '#source-heading'
          : mode === 'library'
            ? '#library-heading'
            : mode === 'login'
              ? '#login-title'
              : '#entry-title';
      host?.querySelector(targetId)?.focus({ preventScroll: true });
    }
    return () => animation?.cancel();
  }, [location.key, transition, moving, mode, status]);

  const outletContext = useMemo(() => ({
    prepareNavigation,
    finishCtaBridge,
    beginOAuth,
    cancelOAuth,
    prepareLibraryArrival,
    prepareHeroLibraryArrival,
    libraryArrival: libraryRevealing ? transition : null,
    beginSourceWarmup,
    cancelSourceWarmup,
    prepareSourceArrival,
    sourceArrival: sourceRevealing ? transition : null,
    prepareConfigArrival,
    configArrival: configMoving ? transition : null,
    settleConfigMotion,
    setConfigSurfaceActive,
    setConfigPreloadReady,
  }), [
    prepareNavigation,
    finishCtaBridge,
    beginOAuth,
    cancelOAuth,
    prepareLibraryArrival,
    prepareHeroLibraryArrival,
    libraryRevealing,
    transition,
    beginSourceWarmup,
    cancelSourceWarmup,
    prepareSourceArrival,
    sourceRevealing,
    prepareConfigArrival,
    configMoving,
    settleConfigMotion,
    setConfigPreloadReady,
  ]);

  const showEntryPaper = !restoring && mode !== 'library' && mode !== 'source' && mode !== 'source-new' && mode !== 'config';
  const showBrandLogo = mode === 'hero' || mode === 'login';
  const entryMoving = moving && transition.kind !== 'source-arrival' && transition.kind !== 'config-arrival';

  return (
    <main
      ref={rootRef}
      className={`exam-entry entry-mode-${mode}${mode === 'config' && !configSurfaceActive ? ' entry-mode-config-flow' : ''}`}
      data-entry-motion={entryMoving ? 'true' : undefined}
      data-library-reveal={libraryRevealing ? 'true' : undefined}
      data-source-reveal={sourceRevealing ? 'true' : undefined}
      onFocusCapture={revealControls}
      onPointerDownCapture={revealControls}
      style={{ '--entry-delay': delay, '--source-delay': mode === 'source' ? delay : '0ms' }}
      aria-labelledby={
        restoring || (mode === 'library' || mode === 'source' || mode === 'config') && status !== 'authenticated'
          ? undefined
          : mode === 'config'
            ? (configSurfaceActive ? 'config-heading' : undefined)
            : mode === 'source'
              ? 'source-heading'
              : mode === 'source-new'
                ? 'create-title'
              : mode === 'library'
                ? 'library-heading'
                : mode === 'login'
                  ? 'login-intro-heading'
                  : 'entry-title'
      }
    >
      <div className="entry-ambient" aria-hidden="true" />
      {showBrandLogo && (
        <header className="entry-header">
          <div className="entry-header-inner">
            <Link
              ref={logoRef}
              to="/"
              replace={mode === 'hero'}
              onClick={(event) => prepareNavigation(event, '/')}
              className="entry-brand"
              aria-label="Trang giới thiệu Exam Mirror"
            >
              <BrandLogoSvg className="entry-brand-svg" variant="light" aria-hidden="true" />
            </Link>
            {mode === 'hero' && !restoring && !authenticated && (
              <nav className="entry-header-nav" aria-label="Điều hướng giới thiệu">
                <Link to="/help" className="entry-header-link">Trợ giúp</Link>
                <Link
                  to="/login"
                  className="entry-header-action"
                  onClick={(event) => prepareNavigation(event, '/login')}
                >
                  Đăng nhập
                </Link>
              </nav>
            )}
            {mode === 'hero' && !restoring && authenticated && (
              <div className="entry-header-account">
                <Link to="/help" className="entry-header-link">Trợ giúp</Link>
                <Link
                  to="/settings"
                  className="entry-header-profile"
                  title="Cài đặt tài khoản"
                  aria-disabled={isSigningOut}
                  tabIndex={isSigningOut ? -1 : undefined}
                  onClick={(event) => {
                    if (isSigningOut) event.preventDefault();
                  }}
                >
                  <UserAvatar key={`${user?.id}:${avatar}`} src={avatar} name={accountName} />
                  <span className="entry-header-user">{accountName}</span>
                </Link>
                <button
                  type="button"
                  className="entry-header-signout"
                  disabled={isSigningOut}
                  onClick={handleSignOut}
                >
                  {isSigningOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
                </button>
              </div>
            )}
            {mode === 'hero' && !restoring && authenticated && signOutStatus === 'error' && (
              <p role="alert" className="entry-header-error">{signOutError || 'Không thể đăng xuất. Vui lòng thử lại.'}</p>
            )}
            {mode === 'login' && (
              <Link
                to="/"
                className="login-back entry-header-back"
                onClick={(event) => prepareNavigation(event, '/')}
              >
                <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
                Quay lại trang giới thiệu
              </Link>
            )}
          </div>
        </header>
      )}
      {showEntryPaper && (
        <EntryPaperArtwork
          ref={paperRef}
          className="entry-paper"
          mode={mode}
          reducedMotion={reduced}
        />
      )}
      {mode === 'library' && status === 'authenticated' && (
        <LibraryPaperLayer
          key={`${location.key}:${accountKey}`}
          hostRef={rootRef}
          transition={entryMoving ? transition : null}
          onComplete={finishLibrary}
          onRect={onLibraryRect}
        />
      )}
      {mode === 'source' && status === 'authenticated' && (
        <SourcePaperLayer
          key={`${location.key}:${accountKey}`}
          hostRef={rootRef}
          transition={sourceMoving ? transition : null}
          framesRef={sourceFramesRef}
          onComplete={finishSource}
          onRect={onSourceRect}
        />
      )}
      {mode === 'config' && status === 'authenticated' && configSurfaceActive && (
        <S04Background />
      )}
      {(mode === 'source' || (mode === 'config' && configSurfaceActive)) && status === 'authenticated' && (
        <ConfigMotionLayer
          key={accountKey}
          ref={configMotionRef}
          hostRef={rootRef}
          mode={mode}
          routeKey={location.key}
          sourceComplete={mode === 'source' && !sourceMoving && configPreloadReady}
          allowPreload={mode === 'source' && !sourceMoving && configPreloadReady && !reduced}
          sourceScope={configPreloadReady ? `${accountKey}:${configPreload.sessionId}:${configPreload.sourceRevision}` : null}
          requested={Boolean(configMoving)}
          instant={Boolean(reduced || transition?.instant)}
          reason={reduced ? 'reduced' : transition?.reason ?? 'direct'}
          startedAt={transition?.startedAt ?? 0}
          startRect={transition?.sourceRect ?? null}
          active={mode !== 'config' || configSurfaceActive}
        />
      )}
      <div className="entry-stage">
        <Outlet context={outletContext} />
        {mode === 'hero' && !restoring && (
          <a
            href="#s00-pain-points"
            className="s00-scroll-cue"
            onClick={(event) => {
              const target = rootRef.current?.querySelector('#s00-pain-points');
              if (target?.scrollIntoView) {
                event.preventDefault();
                target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
              }
            }}
          >
            <span>Khám phá chi tiết</span>
            <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
          </a>
        )}
      </div>
      {mode === 'hero' && !restoring && (
        <S00ExtendedSections authenticated={authenticated} reducedMotion={reduced} />
      )}
      {entryMoving && <EntryExitStory key={`story-${transition.key}`} transition={transition} />}
      {entryMoving && transition.cta && bridgeFinished !== transition.key && (
        <EntryCtaBridge key={`cta-${transition.key}`} transition={transition} hostRef={rootRef} />
      )}
    </main>
  );
}
