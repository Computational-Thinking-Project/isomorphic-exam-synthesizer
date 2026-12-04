let pending = null;
let sequence = 0;

export function prepareS05ReviewArrival(sessionId, accountKey, routeKey, { runKey = routeKey, lease = null } = {}) {
  pending?.lease?.dispose();
  const token = ++sequence;
  pending = { sessionId, accountKey, routeKey, runKey, lease, token };
  return { s05ReviewArrival: { token, routeKey, runKey } };
}

export function consumeS05ReviewArrival(sessionId, accountKey, state, navigationType) {
  const intent = pending;
  pending = null;
  const valid = intent && navigationType === 'REPLACE' && intent.sessionId === sessionId
    && intent.accountKey === accountKey && intent.token === state?.s05ReviewArrival?.token
    && intent.routeKey === state.s05ReviewArrival.routeKey && intent.runKey === state.s05ReviewArrival.runKey;
  if (!valid) { intent?.lease?.dispose(); return null; }
  return { ...intent, lease: intent.lease?.transfer(intent.runKey) ?? null };
}

export function takeS05ReviewArrival(sessionId, accountKey, state, navigationType) {
  const intent = consumeS05ReviewArrival(sessionId, accountKey, state, navigationType);
  intent?.lease?.dispose();
  return Boolean(intent);
}
