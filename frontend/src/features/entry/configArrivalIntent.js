const CONFIG_PATH_RE = /^\/session\/([^/]+)\/stage2\/?$/i;

export function isConfigRoutePath(pathname) {
  if (typeof pathname !== 'string') return false;
  const match = CONFIG_PATH_RE.exec(pathname);
  return Boolean(match && match[1].toLowerCase() !== 'new');
}

function hasValidSourceRect(rect) {
  return Boolean(
    rect &&
      [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) &&
      rect.width > 0 &&
      rect.height > 0,
  );
}

export function makeConfigArrivalIntent({
  fromKey,
  accountKey,
  targetPath,
  sourceRect,
  input = 'pointer',
  instant = false,
  reason = null,
  startedAt = performance.now(),
}) {
  return {
    kind: 'config-arrival',
    fromKey,
    accountKey,
    targetPath,
    sourceRect,
    input,
    instant: Boolean(instant || input !== 'pointer' || !hasValidSourceRect(sourceRect)),
    reason: input !== 'pointer' ? 'keyboard' : !hasValidSourceRect(sourceRect) ? 'invalid_geometry' : reason,
    startedAt,
  };
}

export function committedConfigIntent(
  intent,
  previousKey,
  location,
  navigationType,
  accountKey,
  reduced,
) {
  if (
    intent?.kind !== 'config-arrival' ||
    intent.fromKey !== previousKey ||
    intent.accountKey !== accountKey ||
    !['PUSH', 'REPLACE'].includes(navigationType) ||
    location.key === previousKey ||
    !isConfigRoutePath(location.pathname) ||
    location.pathname.toLowerCase() !== intent.targetPath?.toLowerCase()
  ) {
    return null;
  }
  return {
    ...intent,
    key: location.key,
    instant: Boolean(intent.instant || reduced || !hasValidSourceRect(intent.sourceRect)),
    reason: reduced ? 'reduced' : !hasValidSourceRect(intent.sourceRect) ? 'invalid_geometry' : intent.reason,
  };
}
