import { BANK_ROUTE, bankPath } from '../../sessionPaths.js';

const storageKey = 'exam-mirror:workspace-login-target';

export function workspaceLoginTarget(value, { bankEnabled }) {
  if (!bankEnabled || typeof value !== 'string' || !value.startsWith('/')) return null;
  const [path, query] = value.split('?', 2);
  const params = new URLSearchParams(query);
  if (path === BANK_ROUTE || (path === '/dashboard' && (params.get('view') === 'bank' || params.has('bank_item_id')))) {
    return bankPath(params.get('bank_item_id'));
  }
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
