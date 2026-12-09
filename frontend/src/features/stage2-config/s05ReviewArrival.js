let pending = null;
let sequence = 0;

export function prepareS05ReviewArrival(sessionId, accountKey, routeKey, { runKey = routeKey } = {}) {
  const token = ++sequence;
  pending = { sessionId, accountKey, routeKey, runKey, token };
  return { s05ReviewArrival: { token, routeKey, runKey } };
}

export function consumeS05ReviewArrival(sessionId, accountKey, state, navigationType) {
  const intent = pending;
  pending = null;
  const valid = intent && navigationType === 'REPLACE' && intent.sessionId === sessionId
    && intent.accountKey === accountKey && intent.token === state?.s05ReviewArrival?.token
    && intent.routeKey === state.s05ReviewArrival.routeKey && intent.runKey === state.s05ReviewArrival.runKey;
  return valid ? intent : null;
}

export function takeS05ReviewArrival(sessionId, accountKey, state, navigationType) {
  return Boolean(consumeS05ReviewArrival(sessionId, accountKey, state, navigationType));
}
