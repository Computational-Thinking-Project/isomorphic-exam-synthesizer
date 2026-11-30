import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { useAuthStore } from '../auth/authStore.js';
import { entryAssets } from './entryAssets.js';
import { entryLayoutRect } from './entryPaperGeometry.js';
import { mountEntryPaper, visibleEntryRect } from './entryPaperPlacement.js';
import { committedEntryIntent, makeEntryIntent } from './entryNavigation.js';
import { ENTRY_EASE, ENTRY_LOGO_MS } from './entryPaperTiming.js';
import EntryCtaBridge from './EntryCtaBridge.jsx';
import EntryExitStory from './EntryExitStory.jsx';
import LibraryPaperLayer from '../paper-motion/LibraryPaperLayer.jsx';
import SourcePaperLayer from '../paper-motion/SourcePaperLayer.jsx';
import useLibraryFrames from '../paper-motion/useLibraryFrames.js';
import useSourceFrames from '../paper-motion/useSourceFrames.js';
import { beginLibraryLogin, clearLibraryLogin, peekLibraryLogin, takeLibraryLogin, committedLibraryIntent } from './libraryArrivalIntent.js';
import { committedSourceIntent, isSourceNewPath, isSourceRoutePath, makeSourceArrivalIntent } from './sourceArrivalIntent.js';
import '../../styles/entry.css';
import '../../styles/library.css';
import '../../styles/source.css';

const fontsUrl = 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@1,6..72,700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';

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
  const mode = isSourceRoutePath(pathname)
    ? 'source'
    : isSourceNewPath(pathname)
      ? 'source-new'
      : pathname === '/dashboard'
        ? 'library'
        : pathname === '/login'
          ? 'login'
          : 'hero';
  const status = useAuthStore((state) => state.status);
  const accountKey = useAuthStore((state) => `${state.user?.id ?? ''}:${state.sessionVersion}`);
  const restoring = mode === 'hero' && status === 'checking' && !bootstrapFailed;
  const rootRef = useRef(null);
  const paperRef = useRef(null);
  const logoRef = useRef(null);
  const pending = useRef(null);
  const previousKey = useRef(location.key);
  const libraryRectRef = useRef(null);
  const lastLibraryReadyRef = useRef(false);
  const reduced = useEntryReducedMotion();
  const [paperState, setPaperState] = useState('primary');
  const [logoFailed, setLogoFailed] = useState(false);
  const [bridgeFinished, setBridgeFinished] = useState(null);
  const [warming, setWarming] = useState(() => mode === 'login' && peekLibraryLogin()?.input === 'pointer');
  const [sourceWarming, setSourceWarming] = useState(false);
  const [arrivalFinished, setArrivalFinished] = useState(null);
  const [revealFinished, setRevealFinished] = useState(null);
  const [sourceArrivalFinished, setSourceArrivalFinished] = useState(null);
  const [sourceRevealFinished, setSourceRevealFinished] = useState(null);
  const mountVersion = useRef({ generation: 0 });

  const transition = useMemo(() => {
    if (pending.current?.kind === 'verified-login') {
      return status === 'authenticated'
        && committedLibraryIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced);
    }
    if (pending.current?.kind === 'source-arrival') {
      return status === 'authenticated'
        && committedSourceIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced);
    }
    return committedEntryIntent(pending.current, previousKey.current, location, navigationType, reduced);
  }, [location, navigationType, reduced, accountKey, status]);

  const delay = useMemo(() => (transition ? `${-Math.max(0, performance.now() - transition.startedAt)}ms` : '0ms'), [transition]);
  const moving = Boolean(transition && !transition.instant);
  const libraryMoving = mode === 'library' && moving && transition.kind !== 'source-arrival' && arrivalFinished !== transition.key;
  const libraryRevealing = mode === 'library' && moving && transition.kind !== 'source-arrival' && revealFinished !== transition.key;
  const sourceMoving = mode === 'source' && moving && transition.kind === 'source-arrival' && sourceArrivalFinished !== transition.key;
  const sourceRevealing = mode === 'source' && moving && transition.kind === 'source-arrival' && sourceRevealFinished !== transition.key;

  const framesRef = useLibraryFrames(!reduced && (mode === 'login' && warming || libraryMoving));
  const sourceFramesRef = useSourceFrames(!reduced && status === 'authenticated' && (mode === 'library' && sourceWarming || sourceMoving));
  const finishLibrary = useCallback(() => setArrivalFinished(transition?.key), [transition]);
  const finishSource = useCallback(() => setSourceArrivalFinished(transition?.key), [transition]);
  const onLibraryRect = useCallback((rect) => { libraryRectRef.current = rect; }, []);

  useEffect(() => {
    if (mode !== 'library' || !moving || transition.kind === 'source-arrival') return;
    const timer = setTimeout(() => setRevealFinished(transition.key), Math.max(0, transition.startedAt + 1340 - performance.now()));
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
    const ticket = beginLibraryLogin(event);
    setWarming(ticket?.input === 'pointer');
  }, []);
  const cancelOAuth = useCallback(() => { clearLibraryLogin(); setWarming(false); }, []);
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

  const beginSourceWarmup = useCallback((event) => {
    if (reduced || mode !== 'library' || status !== 'authenticated' || !lastLibraryReadyRef.current || event?.detail === 0) {
      return;
    }
    setSourceWarming(true);
  }, [reduced, mode, status]);

  const cancelSourceWarmup = useCallback(() => {
    setSourceWarming(false);
  }, []);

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
      setWarming(false);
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
    if (!root || !image || restoring || mode === 'library' || mode === 'source' || mode === 'source-new') return;
    return mountEntryPaper({ host: root, image, mode, transition });
  }, [mode, restoring, paperState, transition]);

  useLayoutEffect(() => {
    previousKey.current = location.key;
    if (!transition && mode !== 'library' && mode !== 'source') return;
    const host = rootRef.current;
    const logo = logoRef.current;
    const rect = logo ? entryLayoutRect(logo, host) : null;
    const elapsed = transition ? Math.max(0, performance.now() - transition.startedAt) : ENTRY_LOGO_MS;
    let animation;
    if (moving && transition.kind !== 'source-arrival' && transition.logo && rect && logo?.animate && elapsed < ENTRY_LOGO_MS) {
      const scale = mode === 'library' ? 0.4875 : mode === 'login' ? 0.6125 : 1;
      animation = logo.animate([
        { transform: `translate(${transition.logo.left - rect.left}px, ${transition.logo.top - rect.top}px) scale(${transition.logo.width / 320}, ${transition.logo.height / 132})` },
        { transform: `scale(${scale})` },
      ], { duration: ENTRY_LOGO_MS, easing: ENTRY_EASE });
      animation.currentTime = elapsed;
    }
    const active = document.activeElement;
    if (!active || active === document.body || !host?.contains(active)) {
      const targetId = mode === 'source'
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
    libraryArrival: libraryRevealing ? transition : null,
    beginSourceWarmup,
    cancelSourceWarmup,
    prepareSourceArrival,
    sourceArrival: sourceRevealing ? transition : null,
  }), [
    prepareNavigation,
    finishCtaBridge,
    beginOAuth,
    cancelOAuth,
    prepareLibraryArrival,
    libraryRevealing,
    transition,
    beginSourceWarmup,
    cancelSourceWarmup,
    prepareSourceArrival,
    sourceRevealing,
  ]);

  const showEntryPaper = !restoring && mode !== 'library' && mode !== 'source' && mode !== 'source-new' && paperState !== 'hidden';
  const showBrandLogo = mode === 'hero' || mode === 'login' || mode === 'library';
  const entryMoving = moving && transition.kind !== 'source-arrival';

  return (
    <main
      ref={rootRef}
      className={`exam-entry entry-mode-${mode}`}
      data-entry-motion={entryMoving ? 'true' : undefined}
      data-library-reveal={libraryRevealing ? 'true' : undefined}
      data-source-reveal={sourceRevealing ? 'true' : undefined}
      onFocusCapture={revealControls}
      onPointerDownCapture={revealControls}
      style={{ '--entry-delay': delay, '--source-delay': mode === 'source' ? delay : '0ms' }}
      aria-labelledby={
        restoring || (mode === 'library' || mode === 'source') && status !== 'authenticated'
          ? undefined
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
      <link rel="stylesheet" href={fontsUrl} />
      <div className="entry-ambient" aria-hidden="true" />
      {showEntryPaper && (
        <img
          ref={paperRef}
          className="entry-paper"
          src={paperState === 'primary' ? entryAssets.paper : entryAssets.paperFallback}
          alt=""
          aria-hidden="true"
          draggable="false"
          decoding="async"
          onError={() => setPaperState((state) => (state === 'primary' ? 'fallback' : 'hidden'))}
        />
      )}
      {mode === 'library' && status === 'authenticated' && (
        <LibraryPaperLayer
          key={`${location.key}:${accountKey}`}
          hostRef={rootRef}
          transition={entryMoving ? transition : null}
          framesRef={framesRef}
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
        />
      )}
      <div className="entry-stage">
        {showBrandLogo && (
          <Link
            ref={logoRef}
            to={mode === 'library' ? '/dashboard' : '/'}
            replace={mode === 'hero'}
            onClick={(event) => prepareNavigation(event, '/')}
            className="entry-brand"
            aria-label={mode === 'library' ? 'Thư viện Exam Mirror' : 'Trang giới thiệu Exam Mirror'}
          >
            {logoFailed ? <span>Exam Mirror</span> : (
              <img src={entryAssets.logo} alt="Exam Mirror" draggable="false" onError={() => setLogoFailed(true)} />
            )}
          </Link>
        )}
        <Outlet context={outletContext} />
      </div>
      {entryMoving && <EntryExitStory key={`story-${transition.key}`} transition={transition} />}
      {entryMoving && transition.cta && bridgeFinished !== transition.key && (
        <EntryCtaBridge key={`cta-${transition.key}`} transition={transition} hostRef={rootRef} />
      )}
    </main>
  );
}
