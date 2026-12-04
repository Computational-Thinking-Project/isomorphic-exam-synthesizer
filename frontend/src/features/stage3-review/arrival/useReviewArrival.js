import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createReviewArrivalController } from './reviewArrivalAnimation.js';
import { advanceReviewArrival, createReviewArrivalState, reviewVisibility } from './reviewArrivalState.js';

export function useReviewArrival({ rootRef, visitKey, requested, ready, blocked, reduced, lease }) {
  const controller = useRef(null), activeKey = useRef(visitKey), settledKey = useRef(null), startedKey = useRef(null);
  const leaseScope = useRef({ generation: 0 });
  activeKey.current = visitKey;
  const enabled = Boolean(requested && ready && !blocked && !reduced && settledKey.current !== visitKey);
  const [stored, setStored] = useState(() => createReviewArrivalState(visitKey, enabled));
  const [strategy, setStrategy] = useState(null);
  const state = stored.key === visitKey && (enabled || stored.phase === 'complete')
    ? stored : createReviewArrivalState(visitKey, enabled);
  const send = useCallback(event => {
    if (event.key === activeKey.current) setStored(previous => advanceReviewArrival(previous, event));
  }, []);
  const settle = useCallback((reason = 'interaction') => {
    settledKey.current = visitKey;
    controller.current?.settle(reason);
    send({ key: visitKey, type: 'SETTLE', reason });
  }, [send, visitKey]);
  useLayoutEffect(() => {
    const scope = leaseScope.current;
    const generation = ++scope.generation;
    return () => { queueMicrotask(() => { if (scope.generation === generation) lease?.dispose(); }); };
  }, [lease, visitKey]);
  useLayoutEffect(() => {
    if (blocked || reduced || !ready && startedKey.current === visitKey) settledKey.current = visitKey;
    const run = Boolean(requested && ready && !blocked && !reduced && settledKey.current !== visitKey);
    setStored(createReviewArrivalState(visitKey, run)); setStrategy(null);
    if (!run || !rootRef.current) {
      if (!requested || blocked || reduced || settledKey.current === visitKey) lease?.dispose();
      return undefined;
    }
    startedKey.current = visitKey;
    const instance = createReviewArrivalController({ root: rootRef.current, lease,
      onChrome: group => send({ key: visitKey, type: 'CHROME_DONE', group }),
      onStrategy: (kind, reason) => {
        if (activeKey.current === visitKey) { setStrategy(kind); rootRef.current.dataset.reviewStrategyReason = reason ?? ''; }
      },
      onTick: time => send({ key: visitKey, type: 'TICK', time }),
      onComplete: reason => { settledKey.current = visitKey; send({ key: visitKey, type: 'SETTLE', reason }); },
    });
    controller.current = instance; instance.start();
    return () => { instance.dispose(); if (controller.current === instance) controller.current = null; };
  }, [requested, ready, blocked, reduced, visitKey, lease, rootRef, send]);
  return { phase: state.phase, strategy, ...reviewVisibility(state, strategy), settle };
}
