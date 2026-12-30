const WORKFLOW_STAGE_PATTERNS = [
  { pattern: /^\/session\/([^/]+)\/stage1\/?$/i, order: 1, stage: 'stage1' },
  { pattern: /^\/session\/([^/]+)\/stage2\/?$/i, order: 2, stage: 'stage2' },
  { pattern: /^\/session\/([^/]+)\/stage3\/?$/i, order: 3, stage: 'stage3' },
  { pattern: /^\/session\/([^/]+)\/stage3\/preview\/?$/i, order: 4, stage: 'preview' },
  { pattern: /^\/session\/([^/]+)\/export\/?$/i, order: 5, stage: 'export' },
  { pattern: /^\/session\/([^/]+)\/grading\/?$/i, order: 6, stage: 'grading' },
];

const NAV_ROUTE_MAP = {
  '/dashboard': { group: 'nav', order: 0, stage: 'dashboard' },
  '/bank': { group: 'nav', order: 1, stage: 'bank', isDetail: false },
  '/grading': { group: 'nav', order: 2, stage: 'grading-index' },
  '/statistics': { group: 'nav', order: 3, stage: 'statistics' },
  '/help': { group: 'nav', order: 4, stage: 'help' },
  '/settings': { group: 'nav', order: 5, stage: 'settings' },
};

const BANK_DETAIL_PATTERN = /^\/bank\/([^/]+)\/?$/i;

function normalizePathname(pathname) {
  if (typeof pathname !== 'string' || !pathname) return '';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function resolveRouteDescriptor(pathname) {
  const normalized = normalizePathname(pathname);
  if (!normalized) return null;

  for (const entry of WORKFLOW_STAGE_PATTERNS) {
    const match = entry.pattern.exec(normalized);
    if (match) {
      return {
        group: 'workflow',
        sessionId: decodeURIComponent(match[1]),
        order: entry.order,
        stage: entry.stage,
      };
    }
  }

  const navMatch = NAV_ROUTE_MAP[normalized.toLowerCase()];
  if (navMatch) return navMatch;

  if (BANK_DETAIL_PATTERN.test(normalized)) {
    return { group: 'nav', order: 1, stage: 'bank', isDetail: true };
  }

  return null;
}

export function computeRouteTransition(fromPathname, toPathname, toState = null) {
  const fromPath = normalizePathname(fromPathname);
  const toPath = normalizePathname(toPathname);

  if (!fromPath || !toPath || fromPath === toPath) {
    return { enabled: false, dir: 1, reason: 'same-or-initial' };
  }

  if (toState?.s05ReviewArrival) {
    return { enabled: false, dir: 1, reason: 's05-review-arrival' };
  }

  if (toState?.bankDossierOpen) {
    return { enabled: false, dir: 1, reason: 'bank-dossier-open' };
  }

  const from = resolveRouteDescriptor(fromPath);
  const to = resolveRouteDescriptor(toPath);

  if (!from || !to) {
    return { enabled: false, dir: 1, reason: 'unmapped-route' };
  }

  if (from.stage === 'dashboard' && to.stage === 'stage1') {
    return { enabled: false, dir: 1, reason: 'source-arrival' };
  }

  if (from.stage === 'stage1' && to.stage === 'stage2') {
    return { enabled: false, dir: 1, reason: 'config-arrival' };
  }

  if (from.stage === 'stage1' && to.stage === 'stage1') {
    return { enabled: false, dir: 1, reason: 'same-stage' };
  }

  if (from.group === 'workflow' && to.group === 'workflow') {
    return { enabled: true, dir: to.order < from.order ? -1 : 1 };
  }

  if (from.group === 'nav' && to.group === 'nav') {
    if (from.stage === 'bank' && to.stage === 'bank') {
      return { enabled: true, dir: from.isDetail && !to.isDetail ? -1 : 1 };
    }
    return { enabled: true, dir: to.order < from.order ? -1 : 1 };
  }

  if (from.group === 'nav' && to.group === 'workflow') {
    return { enabled: true, dir: 1 };
  }

  if (from.group === 'workflow' && to.group === 'nav') {
    return { enabled: true, dir: -1 };
  }

  return { enabled: true, dir: 1 };
}
