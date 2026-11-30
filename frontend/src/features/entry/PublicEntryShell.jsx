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
import '../../styles/entry.css';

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
  const mode = pathname === '/login' ? 'login' : 'hero';
  const status = useAuthStore((state) => state.status);
  const restoring = mode === 'hero' && status === 'checking' && !bootstrapFailed;
  const rootRef = useRef(null), paperRef = useRef(null), logoRef = useRef(null);
  const pending = useRef(null), previousKey = useRef(location.key);
  const reduced = useEntryReducedMotion();
  const [paperState, setPaperState] = useState('primary');
  const [logoFailed, setLogoFailed] = useState(false);
  const [bridgeFinished, setBridgeFinished] = useState(null);
  const transition = useMemo(() => committedEntryIntent(pending.current, previousKey.current, location, navigationType, reduced),
    [location, navigationType, reduced]);
  const delay = useMemo(() => transition ? `${-Math.max(0, performance.now() - transition.startedAt)}ms` : '0ms', [transition]);
  const moving = Boolean(transition && !transition.instant);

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
    if (!root || !image || restoring) return;
    return mountEntryPaper({ host: root, image, mode, transition });
  }, [mode, restoring, paperState, transition]);

  useLayoutEffect(() => {
    previousKey.current = location.key;
    if (!transition) return;
    const host = rootRef.current, logo = logoRef.current;
    const rect = entryLayoutRect(logo, host);
    const elapsed = Math.max(0, performance.now() - transition.startedAt);
    let animation;
    if (moving && transition.logo && rect && logo.animate && elapsed < ENTRY_LOGO_MS) {
      const scale = mode === 'login' ? .6125 : 1;
      animation = logo.animate([
        { transform: `translate(${transition.logo.left - rect.left}px, ${transition.logo.top - rect.top}px) scale(${transition.logo.width / 320}, ${transition.logo.height / 132})` },
        { transform: `scale(${scale})` },
      ], { duration: ENTRY_LOGO_MS, easing: ENTRY_EASE });
      animation.currentTime = elapsed;
    }
    const active = document.activeElement;
    if (!active || active === document.body || !host.contains(active)) {
      host.querySelector(mode === 'login' ? '#login-title' : '#entry-title')?.focus({ preventScroll: true });
    }
    return () => animation?.cancel();
  }, [location.key, transition, moving, mode]);

  return (
    <main ref={rootRef} className={`exam-entry entry-mode-${mode}`} data-entry-motion={moving ? 'true' : undefined}
      style={{ '--entry-delay': delay }} aria-labelledby={restoring ? undefined : mode === 'login' ? 'login-intro-heading' : 'entry-title'}>
      <link rel="stylesheet" href={fontsUrl} />
      <div className="entry-ambient" aria-hidden="true" />
      {!restoring && paperState !== 'hidden' && (
        <img ref={paperRef} className="entry-paper" src={paperState === 'primary' ? entryAssets.paper : entryAssets.paperFallback}
          alt="" aria-hidden="true" draggable="false" decoding="async"
          onError={() => setPaperState((state) => state === 'primary' ? 'fallback' : 'hidden')} />
      )}
      <div className="entry-stage">
        <Link ref={logoRef} to="/" replace={mode === 'hero'} onClick={(event) => prepareNavigation(event, '/')}
          className="entry-brand" aria-label="Trang giới thiệu Exam Mirror">
          {logoFailed ? <span>Exam Mirror</span> : (
            <img src={entryAssets.logo} alt="Exam Mirror" draggable="false" onError={() => setLogoFailed(true)} />
          )}
        </Link>
        <Outlet context={{ prepareNavigation, finishCtaBridge }} />
      </div>
      {moving && <EntryExitStory key={`story-${transition.key}`} transition={transition} />}
      {moving && transition.cta && bridgeFinished !== transition.key && <EntryCtaBridge key={`cta-${transition.key}`} transition={transition} hostRef={rootRef} />}
    </main>
  );
}
