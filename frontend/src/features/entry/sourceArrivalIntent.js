const SOURCE_PATH_RE = /^\/session\/([^/]+)\/stage1\/?$/i;
const SOURCE_NEW_PATH_RE = /^\/session\/new\/stage1\/?$/i;

export function isSourceNewPath(pathname) {
  return typeof pathname === 'string' && SOURCE_NEW_PATH_RE.test(pathname);
}

export function isSourceRoutePath(pathname) {
  if (typeof pathname !== 'string') return false;
  const match = SOURCE_PATH_RE.exec(pathname);
  return Boolean(match && match[1].toLowerCase() !== 'new');
}

export function makeSourceArrivalIntent({
  fromKey,
  accountKey,
  targetPath,
  paper,
  input = 'pointer',
  instant = false,
  startedAt = performance.now(),
}) {
  return {
    kind: 'source-arrival',
    fromKey,
    accountKey,
    targetPath,
    paper,
    input,
    instant: Boolean(instant || input !== 'pointer' || !paper?.width || !paper?.height),
    startedAt,
  };
}

export function committedSourceIntent(
  intent,
  previousKey,
  location,
  navigationType,
  accountKey,
  reduced,
) {
  if (
    intent?.kind !== 'source-arrival' ||
    intent.fromKey !== previousKey ||
    intent.accountKey !== accountKey ||
    navigationType !== 'PUSH' ||
    location.key === previousKey ||
    !isSourceRoutePath(location.pathname) ||
    location.pathname.toLowerCase() !== intent.targetPath?.toLowerCase()
  ) {
    return null;
  }
  return {
    ...intent,
    key: location.key,
    instant: Boolean(intent.instant || reduced || !intent.paper?.width || !intent.paper?.height),
  };
}
