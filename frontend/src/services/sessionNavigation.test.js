import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ensureDomEnvironment } from '../test-support/domHarness.js';
import { useAuthStore } from '../features/auth/authStore.js';
import { stageSessionHandoff } from './sessionHandoff.js';
import { GOLDEN_PREVIEW_FIXTURE } from './stage3PreviewService.js';

ensureDomEnvironment();
register('../test-loader.mjs', import.meta.url);
const { default: Stage2 } = await import('../features/stage2-config/Stage2ConfigPage.jsx');
const { default: Finalize } = await import('../features/stage3-preview/ExtFinalizePage.jsx');
const { default: Export } = await import('../features/export/SessionExportPage.jsx');
const id = GOLDEN_PREVIEW_FIXTURE.session_id;
const base = { id, user_id: 'teacher', title: 'Navigation fixture', subject: 'Toán', grade: 12,
  source_questions: [], exam_versions: [], generation_config: null,
  blueprint_summary: { is_ready: true, supported_modes: [] } };

async function mount(Component, props, step, state) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(MemoryRouter,
    { initialEntries: [{ pathname: `/session/${id}/${step}`, state }] },
    React.createElement(Routes, null, React.createElement(Route, {
      path: `/session/:sessionId/${step}`, element: React.createElement(Component, props),
    })))));
  return { container, unmount: () => act(async () => root.unmount()) };
}

test('Stage2 consumes normalized navigation detail once; reload fetches fresh detail', async () => {
  useAuthStore.getState().setUser({ id: 'teacher' });
  const detail = { ...base, status: 'blueprinted' };
  const state = stageSessionHandoff(detail, `/session/${id}/stage2`);
  let reads = 0;
  const props = { loadSession: async () => { reads++; return detail; },
    useSSEHook: () => ({ questionStatuses: {}, warnings: [], connectionState: 'idle' }) };
  const first = await mount(Stage2, props, 'stage2', state);
  assert.ok(first.container.querySelector('form'));
  assert.equal(reads, 0);
  await first.unmount();
  const reload = await mount(Stage2, props, 'stage2', state);
  assert.equal(reads, 1);
  await reload.unmount();
});

test('Preview keeps receipt and preview reads, reusing detail and preferences in navigation and direct entry', async () => {
  for (const navigation of [true, false]) {
    useAuthStore.getState().setUser({ id: 'teacher' });
    const detail = { ...base, status: 'reviewed', generation_config: {
      ordering_preferences: { shuffle_questions: false, shuffle_options: true },
    } };
    const state = navigation ? stageSessionHandoff(detail, `/session/${id}/stage3/preview`) : undefined;
    let reads = 0, receipts = 0, previews = 0;
    const client = {
      receipt: async () => { receipts++; throw Object.assign(new Error('missing'), {
        response: { status: 404, data: { error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND' } },
      }); },
      session: async () => { reads++; return detail; },
      preview: async () => { previews++; return { ...GOLDEN_PREVIEW_FIXTURE, ordering_preferences: undefined }; },
    };
    const page = await mount(Finalize, { client }, 'stage3/preview', state);
    assert.equal(receipts, 1);
    assert.equal(previews, 1);
    assert.equal(reads, navigation ? 0 : 1);
    assert.ok(page.container.querySelector('[data-testid="readonly-shuffle-options-notice"]'));
    await page.unmount();
  }
});

test('Export consumes full Dashboard detail, retains export status reads and fetches on reload', async () => {
  useAuthStore.getState().setUser({ id: 'teacher' });
  const detail = { ...base, status: 'approved' };
  const state = stageSessionHandoff(detail, `/session/${id}/export`);
  let reads = 0, statuses = 0;
  const props = { privateExportEnabled: true,
    loadSession: async () => { reads++; return detail; },
    getStatus: async () => { statuses++; return { status: 'idle' }; },
  };
  const first = await mount(Export, props, 'export', state);
  assert.equal(reads, 0);
  assert.equal(statuses, 1);
  await first.unmount();
  const reload = await mount(Export, props, 'export', state);
  assert.equal(reads, 1);
  assert.equal(statuses, 2);
  await reload.unmount();
});
