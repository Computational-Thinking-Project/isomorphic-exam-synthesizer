import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ensureDomEnvironment } from '../test-support/domHarness.js';

ensureDomEnvironment();
register('../test-loader.mjs', import.meta.url);

const {
  AtelierToast,
  AtelierToastStack,
  TOAST_DURATIONS_MS,
  resolveToastDuration,
} = await import('./AtelierToast.jsx');

test('resolveToastDuration maps each toast category and respects overrides', () => {
  assert.deepEqual(TOAST_DURATIONS_MS, {
    loading: null,
    success: 3500,
    info: 4500,
    warning: 6000,
    error: 7000,
    actionable: 10000,
  });

  assert.equal(resolveToastDuration({ tone: 'loading' }), null);
  assert.equal(resolveToastDuration({ tone: 'loading', hasActions: true }), null);
  assert.equal(resolveToastDuration({ tone: 'success' }), 3500);
  assert.equal(resolveToastDuration({ tone: 'info' }), 4500);
  assert.equal(resolveToastDuration({ tone: 'warning' }), 6000);
  assert.equal(resolveToastDuration({ tone: 'error' }), 7000);
  assert.equal(resolveToastDuration({ tone: 'error', hasActions: true }), 10000);
  assert.equal(resolveToastDuration({ tone: 'info', hasActions: true }), 10000);
  assert.equal(resolveToastDuration({ tone: 'warning', duration: 2000 }), 2000);
  assert.equal(resolveToastDuration({ tone: 'error', duration: null }), null);
});

test('AtelierToast renders countdown progress per category without manual close button', () => {
  const successHtml = renderToStaticMarkup(
    React.createElement(
      AtelierToastStack,
      null,
      React.createElement(AtelierToast, { tone: 'success' }, React.createElement('p', null, 'Đã xóa đề nháp.')),
    ),
  );
  assert.match(successHtml, /data-toast-duration="3500"/);
  assert.match(successHtml, /atelier-toast-progress/);
  assert.match(successHtml, /--toast-duration:3500ms/);
  assert.doesNotMatch(successHtml, /Đóng thông báo/);

  const loadingHtml = renderToStaticMarkup(
    React.createElement(
      AtelierToastStack,
      null,
      React.createElement(AtelierToast, { tone: 'loading' }, React.createElement('p', null, 'Đang mở phiên…')),
    ),
  );
  assert.doesNotMatch(loadingHtml, /data-toast-duration=/);
  assert.doesNotMatch(loadingHtml, /atelier-toast-progress/);

  const actionableErrorHtml = renderToStaticMarkup(
    React.createElement(
      AtelierToastStack,
      null,
      React.createElement(
        AtelierToast,
        {
          tone: 'error',
          actions: React.createElement('button', { type: 'button', className: 'atelier-toast-action' }, 'Thử lại'),
        },
        React.createElement('p', null, 'Không tải được phiên.'),
      ),
    ),
  );
  assert.match(actionableErrorHtml, /role="alert"/);
  assert.match(actionableErrorHtml, /data-toast-duration="10000"/);
  assert.match(actionableErrorHtml, /--toast-duration:10000ms/);
});
