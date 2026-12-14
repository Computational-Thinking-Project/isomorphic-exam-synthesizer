import { useEffect, useMemo, useRef, useState } from 'react';
import { getSourceArtifactStatus } from '../../services/sourceConfirmation.js';

const DEFAULT_POLL_INTERVAL_MS = 5000;

function pickProgressFields(artifact) {
  return {
    ready: Boolean(artifact?.ready && artifact?.canonical_status === 'ready'),
    canonical_status: artifact?.canonical_status ?? null,
    completed_count: Number.isInteger(artifact?.completed_count) ? artifact.completed_count : null,
    total_questions: Number.isInteger(artifact?.total_questions) ? artifact.total_questions : null,
  };
}

function progressChanged(prev, next) {
  if (!prev) return true;
  return (
    prev.ready !== next.ready
    || prev.canonical_status !== next.canonical_status
    || prev.completed_count !== next.completed_count
    || prev.total_questions !== next.total_questions
  );
}

/**
 * Monitors only the currently visible preparing (`blueprinted && !source_ready`) Dashboard
 * sessions using bounded polling, single-flight requests per session, visibility pause/resume,
 * and automatic stop on completion, failure, unmount, or account switch.
 */
export function useBlueprintBackgroundMonitor({
  sessions = [],
  accountKey = '',
  enabled = true,
  readArtifacts = getSourceArtifactStatus,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  onSessionReady = null,
} = {}) {
  const [progressById, setProgressById] = useState({});
  const accountRef = useRef(accountKey);
  const progressRef = useRef(progressById);
  progressRef.current = progressById;
  const onSessionReadyRef = useRef(onSessionReady);
  onSessionReadyRef.current = onSessionReady;
  const readArtifactsRef = useRef(readArtifacts);
  readArtifactsRef.current = readArtifacts;

  const terminalIdsRef = useRef(new Set());
  const readyNotifiedRef = useRef(new Set());
  const initialPolledIdsRef = useRef(new Set());
  const inFlightRef = useRef(new Set());
  const controllersRef = useRef(new Map());

  if (accountRef.current !== accountKey) {
    accountRef.current = accountKey;
    for (const ctrl of controllersRef.current.values()) ctrl.abort();
    controllersRef.current.clear();
    inFlightRef.current.clear();
    terminalIdsRef.current.clear();
    readyNotifiedRef.current.clear();
    initialPolledIdsRef.current.clear();
    progressRef.current = {};
  }

  useEffect(() => {
    setProgressById({});
  }, [accountKey]);

  const activeCandidates = useMemo(
    () => (enabled && Array.isArray(sessions)
      ? sessions.filter((s) => s?.id && s.status === 'blueprinted' && !s.source_ready)
      : []),
    [enabled, sessions],
  );

  const sessionsByIdRef = useRef(new Map());
  sessionsByIdRef.current = new Map(activeCandidates.map((s) => [s.id, s]));

  const activeIdsKey = useMemo(() => {
    const ids = activeCandidates
      .map((s) => s.id)
      .filter((id) => !terminalIdsRef.current.has(id) && !progressById[id]?.ready && progressById[id]?.canonical_status !== 'failed')
      .sort();
    return ids.join('|');
  }, [activeCandidates, progressById]);

  useEffect(() => {
    const activeIds = activeIdsKey ? activeIdsKey.split('|') : [];
    const activeSet = new Set(activeIds);

    const controllers = controllersRef.current;
    const inFlight = inFlightRef.current;
    // Cancel any in-flight request for sessions no longer visible or already terminal
    for (const [id, ctrl] of controllers.entries()) {
      if (!activeSet.has(id)) {
        ctrl.abort();
        controllers.delete(id);
        inFlight.delete(id);
      }
    }

    if (!enabled || activeIds.length === 0) return undefined;

    let mounted = true;
    let timer = null;
    const capturedAccount = accountKey;

    const pollOne = async (sessionId) => {
      if (!mounted || accountRef.current !== capturedAccount) return;
      if (terminalIdsRef.current.has(sessionId) || inFlightRef.current.has(sessionId)) return;
      if (typeof document !== 'undefined' && document.hidden) return;

      const controller = new AbortController();
      controllers.set(sessionId, controller);
      inFlight.add(sessionId);
      initialPolledIdsRef.current.add(sessionId);
      try {
        const artifact = await readArtifactsRef.current(sessionId, { signal: controller.signal });
        if (!mounted || controller.signal.aborted || accountRef.current !== capturedAccount) return;
        if (!artifact || typeof artifact !== 'object') return;
        const status = artifact.canonical_status;
        const isReady = artifact.ready === true && status === 'ready';
        if (!status && !isReady && !Number.isInteger(artifact.completed_count)) return;

        const nextFields = pickProgressFields(artifact);
        if (isReady || status === 'failed') {
          terminalIdsRef.current.add(sessionId);
        }

        if (progressChanged(progressRef.current[sessionId], nextFields)) {
          setProgressById((prev) => {
            if (!progressChanged(prev[sessionId], nextFields)) return prev;
            return { ...prev, [sessionId]: nextFields };
          });
        }

        if (isReady && !readyNotifiedRef.current.has(sessionId)) {
          readyNotifiedRef.current.add(sessionId);
          const sessionObj = sessionsByIdRef.current.get(sessionId) ?? { id: sessionId };
          onSessionReadyRef.current?.(sessionObj, artifact);
        }
      } catch {
        // Keep last known progress steady across transient network errors
      } finally {
        if (controllers.get(sessionId) === controller) {
          controllers.delete(sessionId);
        }
        inFlight.delete(sessionId);
      }
    };

    const pollVisible = (onlyUnpolled = false) => {
      if (!mounted || (typeof document !== 'undefined' && document.hidden)) return;
      for (const sessionId of activeIds) {
        if (onlyUnpolled && initialPolledIdsRef.current.has(sessionId)) continue;
        void pollOne(sessionId);
      }
    };

    const stopTimer = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };

    const startTimer = () => {
      if (timer === null && (typeof document === 'undefined' || !document.hidden)) {
        timer = setInterval(() => pollVisible(false), pollIntervalMs);
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        stopTimer();
      } else {
        pollVisible(false);
        startTimer();
      }
    };

    if (typeof document === 'undefined' || !document.hidden) {
      pollVisible(true);
      startTimer();
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      mounted = false;
      stopTimer();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      for (const ctrl of controllers.values()) ctrl.abort();
      controllers.clear();
      inFlight.clear();
    };
  }, [activeIdsKey, accountKey, enabled, pollIntervalMs]);

  return enabled ? progressById : {};
}
