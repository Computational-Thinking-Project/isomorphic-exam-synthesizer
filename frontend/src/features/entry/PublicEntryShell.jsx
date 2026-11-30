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
import useLibraryFrames from '../paper-motion/useLibraryFrames.js';
import { beginLibraryLogin, clearLibraryLogin, peekLibraryLogin, takeLibraryLogin, committedLibraryIntent } from './libraryArrivalIntent.js';
import '../../styles/entry.css';
import '../../styles/library.css';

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
  const location = useLocation(), navigationType = useNavigationType();
  const { pathname } = location;
  const mode = pathname === '/dashboard' ? 'library' : pathname === '/login' ? 'login' : 'hero';
  const status = useAuthStore((state) => state.status);
  const accountKey = useAuthStore((state) => `${state.user?.id ?? ''}:${state.sessionVersion}`);
  const restoring = mode === 'hero' && status === 'checking' && !bootstrapFailed;
  const rootRef = useRef(null), paperRef = useRef(null), logoRef = useRef(null);
  const pending = useRef(null), previousKey = useRef(location.key);
  const reduced = useEntryReducedMotion();
  const [paperState, setPaperState] = useState('primary');
  const [logoFailed, setLogoFailed] = useState(false);
  const [bridgeFinished, setBridgeFinished] = useState(null);
  const [warming, setWarming] = useState(() => mode === 'login' && peekLibraryLogin()?.input === 'pointer');
  const [arrivalFinished, setArrivalFinished] = useState(null);
  const [revealFinished, setRevealFinished] = useState(null);
  const mountVersion = useRef({ generation: 0 });
  const transition = useMemo(() => pending.current?.kind === 'verified-login'
    ? status === 'authenticated' && committedLibraryIntent(pending.current, previousKey.current, location, navigationType, accountKey, reduced)
    : committedEntryIntent(pending.current, previousKey.current, location, navigationType, reduced),
    [location, navigationType, reduced, accountKey, status]);
  const delay = useMemo(() => transition ? `${-Math.max(0, performance.now() - transition.startedAt)}ms` : '0ms', [transition]);
  const moving = Boolean(transition && !transition.instant);
  const libraryMoving = mode === 'library' && moving && arrivalFinished !== transition.key;
  const libraryRevealing = mode === 'library' && moving && revealFinished !== transition.key;
  const framesRef = useLibraryFrames(!reduced && (mode === 'login' && warming || libraryMoving));
  const finishLibrary = useCallback(() => setArrivalFinished(transition?.key), [transition]);

  useEffect(() => {
    if (mode !== 'library' || !moving) return;
    const timer = setTimeout(() => setRevealFinished(transition.key), Math.max(0, transition.startedAt + 1340 - performance.now()));
    return () => clearTimeout(timer);
  }, [mode, moving, transition]);
  const revealControls = (event) => {
    if (libraryRevealing && (['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)
      || event.target.closest?.('button,a,input,select,textarea'))) setRevealFinished(transition.key);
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
    pending.current = { kind: 'verified-login', from: '/login', fromKey: location.key, accountKey,
      startedAt: performance.now(), instant: ticket.input !== 'pointer', paper,
      logo: visibleEntryRect(logoRef.current, host), story: visibleEntryRect(host?.querySelector('[data-entry-story]'), host) };
  }, [status, location.key, accountKey]);

  useEffect(() => {
    if (mode !== 'login' || status === 'reauth_required' || !peekLibraryLogin()) {
      clearLibraryLogin(); setWarming(false);
    }
  }, [mode, status]);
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
    const intent = makeEntryIntent({ event, from: pathname, to, fromKey: location.key, now: () => performance.now(),
      paper: visibleEntryRect(paperRef.current, host), logo: visibleEntryRect(logoRef.current, host),
      story: visibleEntryRect(host?.querySelector('[data-entry-story]'), host),
      cta: visibleEntryRect(host?.querySelector('[data-entry-cta]'), host) });
    if (intent) pending.current = intent;
  }, [pathname, location.key]);
  const finishCtaBridge = useCallback(() => setBridgeFinished(transition?.key), [transition]);

  useLayoutEffect(() => {
    const root = rootRef.current, image = paperRef.current;
    if (!root || !image || restoring || mode === 'library') return;
    return mountEntryPaper({ host: root, image, mode, transition });
  }, [mode, restoring, paperState, transition]);

  useLayoutEffect(() => {
    previousKey.current = location.key;
    if (!transition && mode !== 'library') return;
    const host = rootRef.current, logo = logoRef.current;
    const rect = entryLayoutRect(logo, host);
    const elapsed = transition ? Math.max(0, performance.now() - transition.startedAt) : ENTRY_LOGO_MS;
    let animation;
    if (moving && transition.logo && rect && logo.animate && elapsed < ENTRY_LOGO_MS) {
      const scale = mode === 'library' ? .4875 : mode === 'login' ? .6125 : 1;
      animation = logo.animate([
        { transform: `translate(${transition.logo.left - rect.left}px, ${transition.logo.top - rect.top}px) scale(${transition.logo.width / 320}, ${transition.logo.height / 132})` },
        { transform: `scale(${scale})` },
      ], { duration: ENTRY_LOGO_MS, easing: ENTRY_EASE });
      animation.currentTime = elapsed;
    }
    const active = document.activeElement;
    if (!active || active === document.body || !host.contains(active)) {
      host.querySelector(mode === 'library' ? '#library-heading' : mode === 'login' ? '#login-title' : '#entry-title')?.focus({ preventScroll: true });
    }
    return () => animation?.cancel();
  }, [location.key, transition, moving, mode, status]);

  return (
    <main ref={rootRef} className={`exam-entry entry-mode-${mode}`} data-entry-motion={moving ? 'true' : undefined}
      data-library-reveal={libraryRevealing ? 'true' : undefined} onFocusCapture={revealControls} onPointerDownCapture={revealControls}
      style={{ '--entry-delay': delay }} aria-labelledby={restoring || mode === 'library' && status !== 'authenticated' ? undefined
        : mode === 'library' ? 'library-heading' : mode === 'login' ? 'login-intro-heading' : 'entry-title'}>
      <link rel="stylesheet" href={fontsUrl} />
      <div className="entry-ambient" aria-hidden="true" />
      {!restoring && mode !== 'library' && paperState !== 'hidden' && (
        <img ref={paperRef} className="entry-paper" src={paperState === 'primary' ? entryAssets.paper : entryAssets.paperFallback}
          alt="" aria-hidden="true" draggable="false" decoding="async"
          onError={() => setPaperState((state) => state === 'primary' ? 'fallback' : 'hidden')} />
      )}
      {mode === 'library' && status === 'authenticated' && <LibraryPaperLayer key={`${location.key}:${accountKey}`}
        hostRef={rootRef} transition={moving ? transition : null} framesRef={framesRef} onComplete={finishLibrary} />}
      <div className="entry-stage">
        <Link ref={logoRef} to={mode === 'library' ? '/dashboard' : '/'} replace={mode === 'hero'} onClick={(event) => prepareNavigation(event, '/')}
          className="entry-brand" aria-label={mode === 'library' ? 'Thư viện Exam Mirror' : 'Trang giới thiệu Exam Mirror'}>
          {logoFailed ? <span>Exam Mirror</span> : (
            <img src={entryAssets.logo} alt="Exam Mirror" draggable="false" onError={() => setLogoFailed(true)} />
          )}
        </Link>
        <Outlet context={{ prepareNavigation, finishCtaBridge, beginOAuth, cancelOAuth, prepareLibraryArrival,
          libraryArrival: libraryRevealing ? transition : null }} />
      </div>
      {moving && <EntryExitStory key={`story-${transition.key}`} transition={transition} />}
      {moving && transition.cta && bridgeFinished !== transition.key && <EntryCtaBridge key={`cta-${transition.key}`} transition={transition} hostRef={rootRef} />}
    </main>
  );
}
