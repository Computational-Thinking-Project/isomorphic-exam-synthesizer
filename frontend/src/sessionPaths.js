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
export const DRAFTS_ROUTE = '/dashboard/drafts';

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
