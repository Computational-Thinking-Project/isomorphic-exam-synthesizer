import { useEffect, useState } from 'react';
import { createPreparationMonitor } from '../blueprint/blueprintPreparation.js';
import { getSourceArtifactStatus, retrySourceArtifacts } from '../../services/sourceConfirmation.js';

export function matchesSession(session, sessionId) {
  return Boolean(session && sessionId && (!session.id || String(session.id).toLowerCase() === String(sessionId).toLowerCase()));
}

export function blueprintReady(session) {
  return session?.status !== 'draft' && session?.blueprint_summary?.is_ready === true
    && Array.isArray(session.blueprint_summary.supported_modes);
}

// Monitor the confirmed source only. Generation has its own SSE lifecycle.
export function usePreparation(session, sessionId, account, setSession, enabled) {
  const [snapshot, setSnapshot] = useState(null);
  const pending = enabled && matchesSession(session, sessionId) && session.status === 'blueprinted'
    && !blueprintReady(session);
  useEffect(() => {
    if (!pending) return undefined;
    let live = true;
    let request;
    let timer;
    let state = { detail: session, phase: 'idle' };
    const monitor = createPreparationMonitor({
      id: sessionId,
      isCurrent: () => live,
      getState: () => state,
      busy: () => state.phase !== 'idle',
      readArtifacts: getSourceArtifactStatus,
      retryArtifacts: retrySourceArtifacts,
      begin() {
        const controller = new AbortController();
        request = controller;
        return { signal: controller.signal, current: () => live && request === controller };
      },
      publish(patch) {
        // Keep connection feedback visible while the next read is in flight.
        if (patch.phase === 'checking_status') state = { ...state, phase: patch.phase };
        else state = { ...state, ...patch };
        if (state.canonicalReady) {
          setSession(current => current === session ? state.detail : current);
          return;
        }
        setSnapshot({ ...state, account, retry: monitor.retryCanonical });
        schedule();
      },
    });
    function tick() {
      if (!document.hidden && live && !state.unavailable && !state.canonicalReady) {
        void monitor.checkCanonicalStatus();
      }
    }
    function schedule() {
      clearTimeout(timer);
      const failed = state.canonicalStatus === 'failed' && !state.retryAccepted
        && !state.retryOutcomeUnknown && !state.retryUnresolved;
      if (!failed && !document.hidden && !state.unavailable && state.phase === 'idle') {
        timer = setTimeout(tick, 2000);
      }
    }
    document.addEventListener('visibilitychange', tick);
    window.addEventListener?.('online', tick);
    tick();
    return () => {
      live = false;
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener?.('online', tick);
    };
  }, [pending, sessionId, session, account, setSession]);
  return pending && snapshot?.account === account && snapshot.detail === session ? snapshot : null;
}
