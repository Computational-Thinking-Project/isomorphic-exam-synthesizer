import { BANK_ROUTE, LEGACY_DRAFT_ROUTES, legacyDraftDestination, GRADING_INDEX_ROUTE, bankPath } from '../../sessionPaths.js';

const storageKey = 'exam-mirror:workspace-login-target';

export function workspaceLoginTarget(value, { bankEnabled, gradingEnabled }) {
  if (typeof value !== 'string' || !value.startsWith('/')) return null;
  const [path, query] = value.split(/\?(.*)/s, 2);
  const params = new URLSearchParams(query);
  if (bankEnabled && (path === BANK_ROUTE || (path === '/dashboard' && (params.get('view') === 'bank' || params.has('bank_item_id'))))) {
    return params.has('bank_item_id') ? bankPath(params.get('bank_item_id')) : path === BANK_ROUTE ? value : BANK_ROUTE;
  }
  if (bankEnabled && /^\/bank\/[\w-]+$/.test(path)) return value;
  if (gradingEnabled && (path === GRADING_INDEX_ROUTE || /^\/session\/[\w-]+\/grading$/.test(path))) return value;
  if (LEGACY_DRAFT_ROUTES.includes(path)) return legacyDraftDestination(query);
  if (['/dashboard', '/statistics', '/settings'].includes(path)) return value;
  if (/^\/session\/[\w-]+\/(stage1|stage2|stage3(?:\/preview)?|export)$/.test(path)) return path;
  return null;
}

export function readWorkspaceLoginTarget() {
  try { return window.sessionStorage?.getItem(storageKey); }
  catch { return null; }
}

export function saveWorkspaceLoginTarget(value) {
  try {
    if (value) window.sessionStorage?.setItem(storageKey, value);
    else window.sessionStorage?.removeItem(storageKey);
  } catch { /* OAuth can still continue when browser storage is unavailable. */ }
}
