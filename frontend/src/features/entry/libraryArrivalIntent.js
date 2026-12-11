const KEY = 'exam-mirror:library-arrival:v1';
export const LIBRARY_TICKET_TTL = 10 * 60 * 1000;

function storageFor(storage) { return storage ?? globalThis.sessionStorage; }

export function clearLibraryLogin({ storage } = {}) {
  try { storageFor(storage)?.removeItem(KEY); } catch { /* Presentation remains optional. */ }
}

export function beginLibraryLogin(event, { storage, now = Date.now } = {}) {
  const ticket = { version: 1, issuedAt: now(), input: event?.detail > 0 ? 'pointer' : 'keyboard' };
  try { storageFor(storage)?.setItem(KEY, JSON.stringify(ticket)); return ticket; }
  catch { return null; }
}

function currentNavigationType() {
  return globalThis.performance?.getEntriesByType?.('navigation')?.[0]?.type;
}

// Keep the optional chain out of the parameter default: esbuild lowers it there into
// nested arrows that reference an out-of-scope variable, crashing production /login.
export function peekLibraryLogin({ storage, now = Date.now, navigation } = {}) {
  const navigationType = navigation === undefined ? currentNavigationType() : navigation;
  try {
    const ticket = JSON.parse(storageFor(storage)?.getItem(KEY) ?? 'null');
    if (navigationType !== 'navigate' || ticket?.version !== 1 || !['pointer', 'keyboard'].includes(ticket.input)
      || !Number.isFinite(ticket.issuedAt) || now() < ticket.issuedAt || now() - ticket.issuedAt > LIBRARY_TICKET_TTL) {
      return null;
    }
    return ticket;
  } catch { return null; }
}

export function takeLibraryLogin(options) {
  const ticket = peekLibraryLogin(options);
  clearLibraryLogin(options);
  return ticket;
}

export function committedLibraryIntent(intent, previousKey, location, navigationType, accountKey, reduced) {
  if (intent?.kind !== 'verified-login' || intent.fromKey !== previousKey || intent.accountKey !== accountKey
    || location.pathname !== '/dashboard' || location.key === previousKey || navigationType !== 'REPLACE') return null;
  return { ...intent, key: location.key, instant: intent.instant || reduced };
}

export function makeHeroLibraryIntent({ event, from, fromKey, accountKey, paper, logo, story, cta = null, now }) {
  if (from !== '/' || event?.defaultPrevented
    || event?.button > 0 || event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) {
    return null;
  }
  return {
    kind: 'hero-to-library',
    from: '/',
    fromKey,
    accountKey,
    startedAt: now(),
    instant: event?.detail === 0,
    paper,
    logo,
    story,
    cta,
  };
}

export function committedHeroLibraryIntent(intent, previousKey, location, navigationType, accountKey, reduced) {
  if (intent?.kind !== 'hero-to-library' || intent.fromKey !== previousKey || intent.accountKey !== accountKey
    || location.pathname !== '/dashboard' || location.key === previousKey || navigationType !== 'PUSH') return null;
  return { ...intent, key: location.key, instant: intent.instant || reduced };
}
