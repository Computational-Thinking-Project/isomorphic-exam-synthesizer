import { generatePath } from 'react-router-dom';

export const STAGE1_ROUTE = '/session/:sessionId/stage1';
export const STAGE2_ROUTE = '/session/:sessionId/stage2';
export const STAGE3_ROUTE = '/session/:sessionId/stage3';
export const STAGE3_PREVIEW_ROUTE = '/session/:sessionId/stage3/preview';
export const EXPORT_ROUTE = '/session/:sessionId/export';
export const GRADING_ROUTE = '/session/:sessionId/grading';
export const GRADING_INDEX_ROUTE = '/grading';
export const BANK_ROUTE = '/bank';
export const BANK_DETAIL_ROUTE = '/bank/:bankItemId';
export const LEGACY_DRAFT_ROUTES = ['/drafts', '/dashboard/drafts'];

export function legacyDraftDestination(search) {
  const params = new URLSearchParams(search);
  const next = new URLSearchParams();
  const query = params.get('q');
  if (query && query.length <= 255) next.set('q', query);
  const status = params.get('status');
  if (['source', 'generation', 'review', 'finalize'].includes(status)) next.set('status', status);
  const page = params.get('page');
  if (page && /^[1-9][0-9]{0,6}$/.test(page) && Number(page) <= 1000000) next.set('page', page);
  return next.size ? '/dashboard?' + next.toString() : '/dashboard';
}

export function bankPath(bankItemId) {
  return bankItemId ? generatePath(BANK_DETAIL_ROUTE, { bankItemId: encodeURIComponent(bankItemId) }) : BANK_ROUTE;
}

function buildSessionPath(route, sessionId) {
  return generatePath(route, { sessionId: encodeURIComponent(sessionId) });
}

export function stage1Path(sessionId) {
  return buildSessionPath(STAGE1_ROUTE, sessionId);
}

export function stage2Path(sessionId) {
  return buildSessionPath(STAGE2_ROUTE, sessionId);
}

export function stage3Path(sessionId) {
  return buildSessionPath(STAGE3_ROUTE, sessionId);
}

export function stage3PreviewPath(sessionId) {
  return buildSessionPath(STAGE3_PREVIEW_ROUTE, sessionId);
}

export function exportPath(sessionId) {
  return buildSessionPath(EXPORT_ROUTE, sessionId);
}

export function gradingPath(sessionId) {
  return buildSessionPath(GRADING_ROUTE, sessionId);
}
