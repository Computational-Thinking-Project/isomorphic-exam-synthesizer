import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STYLES_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(STYLES_DIR, '..');

function readStyle(name) {
  return fs.readFileSync(path.join(STYLES_DIR, name), 'utf8');
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

test('atelier-tokens.css declares unified 5-surface, ink, action, semantic, shadow, 4-radius, and z-index tokens', () => {
  const tokensCss = readStyle('atelier-tokens.css');

  const requiredTokens = [
    '--atelier-canvas',
    '--atelier-canvas-band',
    '--atelier-paper',
    '--atelier-paper-raised',
    '--atelier-walnut-band',
    '--atelier-ink-strong',
    '--atelier-ink',
    '--atelier-ink-muted',
    '--atelier-ink-emphasis',
    '--atelier-action-primary',
    '--atelier-action-primary-hover',
    '--atelier-structural',
    '--atelier-selection-accent',
    '--atelier-gold-on-dark',
    '--atelier-success',
    '--atelier-warning',
    '--atelier-danger',
    '--atelier-seam',
    '--atelier-seam-strong',
    '--atelier-shadow-sm',
    '--atelier-shadow-paper',
    '--atelier-shadow-overlay',
    '--atelier-radius-control: 12px',
    '--atelier-radius-sheet: 18px',
    '--atelier-radius-stage: 24px',
    '--atelier-radius-pill: 999px',
    '--atelier-z-header: 40',
    '--atelier-z-toast: 90',
    '--atelier-z-modal: 100',
  ];

  for (const token of requiredTokens) {
    assert.ok(tokensCss.includes(token), `Missing expected token declaration: ${token}`);
  }
});

test('atelier-primitives.css uses unified tokens, zero raw hex, zero U+00B7, and covers surfaces, 6 button variants, inputs, and ambient guard', () => {
  const primitivesCss = readStyle('atelier-primitives.css');

  assert.equal(
    (primitivesCss.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length,
    0,
    'atelier-primitives.css must not contain raw hex color literals',
  );
  assert.equal(primitivesCss.includes('\u00b7'), false, 'atelier-primitives.css must not contain U+00B7');

  const requiredSelectors = [
    '.atelier-canvas',
    '.atelier-canvas--sunlit',
    '.atelier-band--linen',
    '.atelier-band--walnut',
    '.atelier-band--seam',
    '.atelier-crop-marks',
    '.atelier-sheet',
    '.atelier-sheet--raised',
    '.atelier-sheet--mirror',
    '.atelier-sheet--accent-left',
    '.atelier-row',
    '.atelier-inset',
    '.atelier-btn',
    '.atelier-btn--primary',
    '.atelier-btn--secondary',
    '.atelier-btn--structural',
    '.atelier-btn--ghost',
    '.atelier-btn--danger',
    '.atelier-btn--on-dark',
    '.atelier-btn:focus-visible',
    '.atelier-btn:disabled',
    '.atelier-btn.is-loading',
    '.atelier-input',
    '.atelier-search-console',
    '.atelier-search-input',
    '.atelier-chip',
    '.atelier-ambient',
    'prefers-reduced-motion: reduce',
  ];

  for (const selector of requiredSelectors) {
    assert.ok(primitivesCss.includes(selector), `Missing expected primitive selector: ${selector}`);
  }
});

test('legacy stylesheets index.css and warm-editorial-tokens.css alias to atelier tokens with zero raw hex', () => {
  const indexCss = fs.readFileSync(path.join(SRC_DIR, 'index.css'), 'utf8');
  const warmCss = readStyle('warm-editorial-tokens.css');

  assert.ok(indexCss.includes("@import './styles/atelier-tokens.css';"), 'index.css should import atelier-tokens.css');
  assert.equal((indexCss.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length, 0, 'index.css must alias legacy vars cleanly with zero raw hex');
  assert.equal((warmCss.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length, 0, 'warm-editorial-tokens.css must alias cleanly with zero raw hex');
});

test('workspace-atelier.css retires all 11 dead ws-* selectors', () => {
  const activeCss = stripCssComments(readStyle('workspace-atelier.css'));

  const retiredSelectors = [
    'ws-arch-window',
    'ws-arch-top',
    'ws-pedestal-arch',
    'ws-hero-monolith',
    'ws-filter-capsule',
    'ws-dossier-row',
    'ws-ledger-row',
    'ws-omr-ticket',
    'ws-search-console',
    'ws-search-input',
    'ws-pill-btn--cobalt',
  ];

  for (const cls of retiredSelectors) {
    assert.equal(
      new RegExp(`\\.${cls}\\b`).test(activeCss),
      false,
      `Retired selector .${cls} must not remain active in workspace-atelier.css`,
    );
  }
});

test('main.jsx imports atelier-tokens.css and atelier-primitives.css before index.css and workspace-atelier.css', () => {
  const mainSource = fs.readFileSync(path.join(SRC_DIR, 'main.jsx'), 'utf8');

  const tokenIdx = mainSource.indexOf('./styles/atelier-tokens.css');
  const primIdx = mainSource.indexOf('./styles/atelier-primitives.css');
  const indexIdx = mainSource.indexOf('./index.css');
  const wsIdx = mainSource.indexOf('./styles/workspace-atelier.css');

  assert.ok(tokenIdx >= 0 && primIdx > tokenIdx && indexIdx > primIdx && wsIdx > indexIdx);
});

test('Wave 2 migrated screens and styles contain zero raw hexes, zero bg-white, and zero retired ws-pill-btn--primary', () => {
  const wave2Files = [
    'styles/bank.css',
    'styles/grading.css',
    'features/bank/BankPage.jsx',
    'features/grading/GradingIndexPage.jsx',
    'features/grading/GradingPage.jsx',
    'features/export/SessionExportPage.jsx',
    'features/export/ExportFiles.jsx',
    'features/settings/SettingsPage.jsx',
    'features/settings/ExamMetadataForm.jsx',
    'features/settings/ProfileSectionSidebar.jsx',
    'features/settings/CreatableCombobox.jsx',
    'features/statistics/StatisticsPage.jsx',
    'features/statistics/StatisticsVisuals.jsx',
    'features/help/HelpPage.jsx',
  ];

  for (const relPath of wave2Files) {
    const raw = fs.readFileSync(path.join(SRC_DIR, relPath), 'utf8');
    const content = relPath.endsWith('.css') ? stripCssComments(raw) : raw;
    assert.equal(
      /#[0-9a-fA-F]{3,8}\b/.test(content),
      false,
      `${relPath} must not contain raw hex literals after Wave 2 migration`,
    );
    assert.equal(
      /\bbg-white\b/.test(content),
      false,
      `${relPath} must not contain bg-white after Wave 2 migration`,
    );
  }

  const retiredPrimaryCheckFiles = [
    'features/bank/BankPage.jsx',
    'features/grading/GradingIndexPage.jsx',
    'features/grading/GradingPage.jsx',
    'features/settings/SettingsPage.jsx',
    'features/settings/ExamMetadataForm.jsx',
    'features/statistics/StatisticsPage.jsx',
    'features/help/HelpPage.jsx',
    'features/export/SessionExportPage.jsx',
  ];

  for (const relPath of retiredPrimaryCheckFiles) {
    const content = fs.readFileSync(path.join(SRC_DIR, relPath), 'utf8');
    assert.equal(
      content.includes('ws-pill-btn--primary'),
      false,
      `${relPath} must use .atelier-btn--primary instead of retired .ws-pill-btn--primary`,
    );
  }
});

test('Wave 3 Core Flow screens and styles contain zero raw hexes, zero bg-white, and zero retired ws-pill-btn--primary', () => {
  const wave3Files = [
    'styles/library.css',
    'styles/source.css',
    'styles/config.css',
    'features/dashboard/ApplicationShell.jsx',
    'features/dashboard/CloneSessionModal.jsx',
    'features/dashboard/CreateSessionModal.jsx',
    'features/dashboard/DeleteSessionModal.jsx',
    'features/stage1-ingestion/BlueprintStatusCard.jsx',
    'features/stage1-ingestion/IncompleteContentDialog.jsx',
    'features/stage1-ingestion/S03ReviewSidebar.jsx',
    'features/stage1-ingestion/S03UploadDesk.jsx',
    'features/stage1-ingestion/SessionMetadataFields.jsx',
    'features/stage1-ingestion/SourceQuestionEditor.jsx',
    'features/stage1-ingestion/SourceQuestionPreview.jsx',
    'features/stage1-ingestion/SourceTemplateDownloads.jsx',
    'features/stage1-ingestion/Stage1Route.jsx',
    'features/stage1-ingestion/Stage1SourcePanel.jsx',
    'features/stage2-config/s04FolioDesk.css',
    'features/stage2-config/s05.css',
    'features/stage2-config/Stage2ConfigPage.jsx',
    'features/stage3-review/ShuffleOnlyConfirmRetry.jsx',
    'features/stage3-review/stage3Review.css',
    'features/stage3-review/Stage3ReviewPage.jsx',
    'features/stage3-preview/stage3Preview.css',
    'features/stage3-preview/Stage3PreviewPage.jsx',
    'features/stage3-preview/Stage3PreviewMetadataCard.jsx',
    'features/stage3-preview/S07ApprovalSeal.jsx',
  ];

  for (const relPath of wave3Files) {
    const raw = fs.readFileSync(path.join(SRC_DIR, relPath), 'utf8');
    const content = stripCssComments(raw);
    assert.equal(
      /#[0-9a-fA-F]{3,8}\b/.test(content),
      false,
      `${relPath} must not contain raw hex literals after Wave 3 migration`,
    );
    assert.equal(
      /\bbg-white\b/.test(content),
      false,
      `${relPath} must not contain bg-white after Wave 3 migration`,
    );
    assert.equal(
      content.includes('ws-pill-btn--primary'),
      false,
      `${relPath} must use .atelier-btn--primary instead of retired .ws-pill-btn--primary`,
    );
  }
});
