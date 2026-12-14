import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  S03_WORKSPACE_MODES,
  resolveS03StepperStep,
  resolveS03WorkspaceMode,
} from './s03WorkspaceState.js';

test('resolveS03WorkspaceMode selects Upload Desk for empty drafts and explicit source replacement', () => {
  assert.equal(
    resolveS03WorkspaceMode({ status: 'draft', questionCount: 0, replacingSource: false }),
    S03_WORKSPACE_MODES.UPLOAD,
  );
  assert.equal(
    resolveS03WorkspaceMode({ status: 'draft', questionCount: 20, replacingSource: true }),
    S03_WORKSPACE_MODES.UPLOAD,
  );
});

test('resolveS03WorkspaceMode selects Review Desk for populated drafts when not replacing', () => {
  assert.equal(
    resolveS03WorkspaceMode({ status: 'draft', questionCount: 1, replacingSource: false }),
    S03_WORKSPACE_MODES.REVIEW,
  );
  assert.equal(
    resolveS03WorkspaceMode({ status: 'draft', questionCount: 40, replacingSource: false }),
    S03_WORKSPACE_MODES.REVIEW,
  );
});

test('resolveS03WorkspaceMode selects Preparation Desk when session is blueprinted', () => {
  assert.equal(
    resolveS03WorkspaceMode({ status: 'blueprinted', questionCount: 20, replacingSource: true }),
    S03_WORKSPACE_MODES.PREPARATION,
  );
  assert.equal(
    resolveS03WorkspaceMode({ status: 'blueprinted', questionCount: 0 }),
    S03_WORKSPACE_MODES.PREPARATION,
  );
});

test('resolveS03StepperStep maps upload/review to step 1 and preparation to step 2', () => {
  assert.equal(resolveS03StepperStep(S03_WORKSPACE_MODES.UPLOAD), 1);
  assert.equal(resolveS03StepperStep(S03_WORKSPACE_MODES.REVIEW), 1);
  assert.equal(resolveS03StepperStep(S03_WORKSPACE_MODES.PREPARATION), 2);
});
