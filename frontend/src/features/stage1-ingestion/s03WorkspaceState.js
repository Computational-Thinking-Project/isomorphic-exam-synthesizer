/**
 * Pure presentation state resolution for S03 Adaptive Workspace.
 * Derives upload / review / preparation mode exclusively from authoritative session state
 * and explicit user source-replacement intent.
 */

export const S03_WORKSPACE_MODES = Object.freeze({
  UPLOAD: 'upload',
  REVIEW: 'review',
  PREPARATION: 'preparation',
});

export function resolveS03WorkspaceMode({
  status = 'draft',
  questionCount = 0,
  replacingSource = false,
} = {}) {
  if (status === 'blueprinted') {
    return S03_WORKSPACE_MODES.PREPARATION;
  }
  const hasQuestions = Number.isFinite(Number(questionCount)) && Number(questionCount) > 0;
  if (status === 'draft' && (replacingSource || !hasQuestions)) {
    return S03_WORKSPACE_MODES.UPLOAD;
  }
  return S03_WORKSPACE_MODES.REVIEW;
}

export function resolveS03StepperStep(workspaceMode) {
  return workspaceMode === S03_WORKSPACE_MODES.PREPARATION ? 2 : 1;
}
