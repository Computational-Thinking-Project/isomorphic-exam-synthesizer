import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { default: ExtFinalizePage } = await import('./ExtFinalizePage.jsx');

for (const [status, ready, step] of [
  ['draft', false, 'stage1'], ['configured', false, 'stage2'], ['failed', false, 'stage2'],
  ['blueprinted', false, 'stage1'], ['blueprinted', true, 'stage2'],
  ['generating', false, 'stage2'], ['partial_generated', false, 'stage3'], ['generated', false, 'stage3'],
  ['unrecognized', false, null],
]) {
  test(`resume ${status} readiness=${ready} opens ${step ?? 'no guessed destination'}`, async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const client = {
      receipt: async () => { throw Object.assign(new Error('not approved'), {
        response: { status: 404, data: { error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND' } },
      }); },
      session: async () => ({ id: 'round', status, blueprint_summary: { is_ready: ready } }),
      approve: async () => { throw new Error('Resume must never mutate'); },
    };
    try {
      await act(async () => root.render(React.createElement(MemoryRouter,
        { initialEntries: ['/session/round/stage3/preview'] },
        React.createElement(Routes, null, React.createElement(Route,
          { path: '/session/:sessionId/stage3/preview', element: React.createElement(ExtFinalizePage, { client }) })))));
      const link = container.querySelectorAll('a').find((node) => node.textContent === 'Tiếp tục lượt tạo đề');
      if (step) assert.equal(link?.getAttribute('href'), `/session/round/${step}`);
      else {
        assert.equal(link, undefined);
        assert.match(container.textContent, /chưa được hỗ trợ/);
      }
    } finally { await act(async () => root.unmount()); }
  });
}
