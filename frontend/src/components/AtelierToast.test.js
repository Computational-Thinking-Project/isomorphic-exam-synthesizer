import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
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

test('AtelierToast renders countdown progress per category and manual close button by default', () => {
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
  assert.match(successHtml, /atelier-toast-close/);
  assert.match(successHtml, /aria-label="Đóng thông báo"/);

  const nonDismissibleHtml = renderToStaticMarkup(
    React.createElement(
      AtelierToastStack,
      null,
      React.createElement(
        AtelierToast,
        { tone: 'info', dismissible: false },
        React.createElement('p', null, 'Không cho đóng thủ công.'),
      ),
    ),
  );
  assert.doesNotMatch(nonDismissibleHtml, /Đóng thông báo/);

  const loadingHtml = renderToStaticMarkup(
    React.createElement(
      AtelierToastStack,
      null,
      React.createElement(AtelierToast, { tone: 'loading' }, React.createElement('p', null, 'Đang mở phiên…')),
    ),
  );
  assert.doesNotMatch(loadingHtml, /data-toast-duration=/);
  assert.doesNotMatch(loadingHtml, /atelier-toast-progress/);
  assert.match(loadingHtml, /aria-label="Đóng thông báo"/);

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
  assert.match(actionableErrorHtml, /aria-label="Đóng thông báo"/);
});

test('AtelierToast close button dismisses toast from DOM with and without onDismiss callback', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);

  let dismissCount = 0;
  try {
    await act(async () => {
      root.render(
        React.createElement(
          AtelierToastStack,
          null,
          React.createElement(
            AtelierToast,
            {
              tone: 'info',
              onDismiss: () => {
                dismissCount += 1;
              },
            },
            React.createElement('p', null, 'Thông báo có callback.'),
          ),
        ),
      );
    });

    const closeBtn = container.querySelector('[aria-label="Đóng thông báo"]');
    assert.ok(closeBtn, 'close button should render inside AtelierToast');

    await act(async () => {
      closeBtn.click();
    });

    assert.equal(dismissCount, 1);
    assert.equal(container.querySelector('.atelier-toast'), null);

    await act(async () => {
      root.render(
        React.createElement(
          AtelierToastStack,
          null,
          React.createElement(
            AtelierToast,
            { tone: 'success', resetKey: 'no-callback' },
            React.createElement('p', null, 'Thông báo không callback.'),
          ),
        ),
      );
    });

    const closeBtnNoCb = container.querySelector('[aria-label="Đóng thông báo"]');
    assert.ok(closeBtnNoCb);

    await act(async () => {
      closeBtnNoCb.click();
    });

    assert.equal(container.querySelector('.atelier-toast'), null);
  } finally {
    await act(async () => {
      root.unmount();
    });
  }
});
