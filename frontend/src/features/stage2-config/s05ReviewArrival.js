let pending = null;

export function prepareS05ReviewArrival(sessionId, accountKey, routeKey) {
  pending = { sessionId, accountKey, routeKey };
  return { s05ReviewArrival: routeKey };
}

export function takeS05ReviewArrival(sessionId, accountKey, state, navigationType) {
  const intent = pending;
  pending = null;
  return Boolean(intent && navigationType === 'REPLACE' && intent.sessionId === sessionId
    && intent.accountKey === accountKey && intent.routeKey === state?.s05ReviewArrival);
}
