import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();

register('../../test-loader.mjs', import.meta.url);
const { default: ShuffleOnlyConfirmRetry, hasAllCopies, shouldOfferConfirmRetry } = await import(
  './ShuffleOnlyConfirmRetry.jsx'
);
const { stage3PreviewPath, stage3Path } = await import('../../sessionPaths.js');
const { adaptReviewSnapshot } = await import('../../services/stage3Service.js');
const { default: Stage3ReviewPage } = await import('./Stage3ReviewPage.jsx');

const SESSION_ID = 'sess-shuffle-1';

function session(overrides = {}) {
  const sources = [{ id: 's1' }, { id: 's2' }];
  const versions = [1, 2].map((index) => ({
    version_index: index,
    questions: sources.map((source) => ({ id: `${source.id}-${index}` })),
  }));
  return {
    session_id: SESSION_ID,
    status: 'generated',
    session_status: 'generated',
    generation_mode: 'shuffle_only',
    config: { n_versions: 2 },
    source_questions: sources,
    exam_versions: versions,
    ...overrides,
  };
}

function render(props) {
  const container = document.createElement('div');
  const root = createRoot(container);
  let location = stage3Path(SESSION_ID);

  function Capture() {
    location = useLocation().pathname;
    return null;
  }

  const element = (extra = {}) =>
    React.createElement(
      MemoryRouter,
      { initialEntries: [stage3Path(SESSION_ID)] },
      React.createElement(Capture),
      React.createElement(
        Routes,
        null,
        React.createElement(Route, {
          path: '*',
          element: React.createElement(ShuffleOnlyConfirmRetry, { sessionId: SESSION_ID, ...props, ...extra }),
        }),
      ),
    );

  return {
    container,
    location: () => location,
    async render(extra) {
      await act(async () => {
        root.render(element(extra));
      });
    },
    async unmount() {
      await act(async () => root.unmount());
    },
  };
}

const button = (container) => container.querySelector('[data-shuffle-only-confirm]');

test('hasAllCopies requires a copy of every source in every version', () => {
  assert.equal(hasAllCopies(session()), true);
  const missing = session();
  missing.exam_versions[1].questions.pop();
  assert.equal(hasAllCopies(missing), false);
  assert.equal(hasAllCopies(session({ config: { n_versions: 3 } })), false);
  assert.equal(hasAllCopies(session({ source_questions: [] })), false);
});

test('shouldOfferConfirmRetry only for generated shuffle-only sessions with all copies', () => {
  assert.equal(shouldOfferConfirmRetry(session(), 'shuffle_only'), true);
  assert.equal(shouldOfferConfirmRetry(session(), 'ai_generation'), false);
  assert.equal(shouldOfferConfirmRetry(session(), null), false);
  assert.equal(shouldOfferConfirmRetry(session({ status: 'reviewed', session_status: 'reviewed' }), 'shuffle_only'), false);
  assert.equal(shouldOfferConfirmRetry(session({ status: 'partial_generated', session_status: 'partial_generated' }), 'shuffle_only'), false);
});

test('button is shown with the notice for a generated shuffle-only session', async () => {
  const harness = render({ session: session(), confirmFn: async () => ({}) });
  await harness.render();
  assert.ok(button(harness.container));
  assert.match(harness.container.textContent, /Đã tạo đủ bản sao\. Phiên chưa hoàn tất xác nhận\./);
  assert.match(harness.container.textContent, /Thử xác nhận lại/);
  await harness.unmount();
});

test('button is hidden for AI mode, reviewed status or missing copies', async () => {
  const missing = session();
  missing.exam_versions[0].questions.pop();
  for (const value of [
    session({ generation_mode: 'ai_generation' }),
    session({ status: 'reviewed', session_status: 'reviewed' }),
    missing,
  ]) {
    const harness = render({ session: value, confirmFn: async () => ({}) });
    await harness.render();
    assert.equal(button(harness.container), null);
    await harness.unmount();
  }
});

test('without generation_mode in the snapshot the saved Stage 2 config decides', async () => {
  for (const [mode, visible] of [['shuffle_only', true], ['ai_generation', false]]) {
    const calls = [];
    const harness = render({
      session: session({ generation_mode: undefined }),
      confirmFn: async () => ({}),
      loadDetail: async (id) => {
        calls.push(id);
        return { generation_config: { generation_mode: mode } };
      },
    });
    await harness.render();
    await act(async () => {});
    assert.deepEqual(calls, [SESSION_ID]);
    assert.equal(Boolean(button(harness.container)), visible);
    await harness.unmount();
  }
});

test('success re-reads the session and opens the next step', async () => {
  const confirmCalls = [];
  const reloads = [];
  const harness = render({
    session: session(),
    confirmFn: async (id) => {
      confirmCalls.push(id);
      return { success: true, session_status: 'reviewed', progress: { ready: true } };
    },
    onConfirmed: async (result) => reloads.push(result.session_status),
  });
  await harness.render();
  await act(async () => button(harness.container).click());
  assert.deepEqual(confirmCalls, [SESSION_ID]);
  assert.deepEqual(reloads, ['reviewed']);
  assert.equal(harness.location(), stage3PreviewPath(SESSION_ID));
  await harness.unmount();
});

test('failure shows the backend reason, re-enables the button and blocks double submit', async () => {
  let release;
  let calls = 0;
  const harness = render({
    session: session(),
    confirmFn: () => {
      calls += 1;
      return new Promise((_, reject) => {
        release = () => reject({
          response: {
            status: 409,
            data: { detail: { code: 'ERR_SHUFFLE_ONLY_NOT_READY', message: 'The copies are not complete or do not match the source.' } },
          },
        });
      });
    },
  });
  await harness.render();
  await act(async () => button(harness.container).click());
  assert.notEqual(button(harness.container).getAttribute('disabled'), null, 'Disabled while in flight');
  await act(async () => button(harness.container).click());
  assert.equal(calls, 1, 'No double submit');
  await act(async () => release());
  assert.match(
    harness.container.querySelector('[data-shuffle-only-confirm-error]').textContent,
    /do not match the source/,
  );
  assert.equal(button(harness.container).getAttribute('disabled'), null);
  assert.equal(harness.location(), stage3Path(SESSION_ID));
  await harness.unmount();
});

/** Review snapshot in the backend shape (versions[].slots[].candidate), before adaptation. */
function rawSnapshot(extra = {}) {
  const sources = [1, 2].map((number) => ({
    source_question_id: `source-${number}`, question_no: number, content: `Câu ${number}`,
    options: ['1', '2', '3', '4'], correct_key: 'A',
  }));
  return {
    session_id: SESSION_ID,
    session_status: 'generated',
    read_only: false,
    sources,
    versions: [1, 2].map((version) => ({
      version_index: version,
      version_code: String(100 + version),
      slots: sources.map((source) => ({
        source_question_id: source.source_question_id,
        question_no: source.question_no,
        candidate: { candidate_id: `c-${version}-${source.question_no}`, status: 'pending_review',
          content: source.content, options: source.options, correct_key: 'A' },
      })),
    })),
    ...extra,
  };
}

test('F03: snapshot generation_mode survives the adapter, so a failing detail API cannot hide the button', async () => {
  const calls = [];
  const adapted = adaptReviewSnapshot(rawSnapshot({ generation_mode: 'shuffle_only' }));
  assert.equal(adapted.generation_mode, 'shuffle_only');
  const harness = render({
    session: adapted,
    confirmFn: async () => ({}),
    loadDetail: async (id) => {
      calls.push(id);
      throw new Error('detail API down');
    },
  });
  await harness.render();
  await act(async () => {});
  assert.ok(button(harness.container), 'Button must be visible from the snapshot mode');
  assert.deepEqual(calls, [], 'Detail API is not needed when the snapshot has the mode');
  await harness.unmount();
});

test('F03: without the snapshot field the detail API decides, and its failure keeps the button hidden', async () => {
  for (const [detailResult, visible] of [
    [async () => ({ generation_config: { generation_mode: 'shuffle_only' } }), true],
    [async () => { throw new Error('detail API down'); }, false],
  ]) {
    const calls = [];
    const harness = render({
      session: adaptReviewSnapshot(rawSnapshot()),
      confirmFn: async () => ({}),
      loadDetail: async (id) => {
        calls.push(id);
        return detailResult();
      },
    });
    await harness.render();
    await act(async () => {});
    assert.deepEqual(calls, [SESSION_ID]);
    assert.equal(Boolean(button(harness.container)), visible);
    await harness.unmount();
  }
});

function pendingConfirm() {
  const calls = [];
  let release;
  const confirmFn = (id) => {
    calls.push(id);
    return new Promise((resolve) => {
      release = () => resolve({ success: true, session_status: 'reviewed', progress: { ready: true } });
    });
  };
  return { calls, confirmFn, release: () => release() };
}

test('F06: a late response for session A does not leave session B', async () => {
  const OTHER = 'sess-shuffle-2';
  const pending = pendingConfirm();
  const reloads = [];
  const harness = render({
    session: session(),
    confirmFn: pending.confirmFn,
    onConfirmed: async (result) => reloads.push(result.session_status),
  });
  await harness.render();
  await act(async () => button(harness.container).click());
  assert.deepEqual(pending.calls, [SESSION_ID]);
  // The owner moves to session B (same page component, new session) before A answers.
  await harness.render({ sessionId: OTHER, session: session({ session_id: OTHER }) });
  assert.equal(button(harness.container).getAttribute('disabled'), null, 'B is not blocked by A');
  await act(async () => pending.release());
  assert.equal(harness.location(), stage3Path(SESSION_ID), 'No navigation to the Preview of A');
  assert.deepEqual(reloads, [], 'A result is not applied to B');
  assert.equal(harness.container.querySelector('[data-shuffle-only-confirm-error]'), null);
  await harness.unmount();
});

test('F06: a late response after leaving the Review page does not navigate', async () => {
  const pending = pendingConfirm();
  const harness = render({ session: session(), confirmFn: pending.confirmFn });
  await harness.render();
  await act(async () => button(harness.container).click());
  await harness.unmount();
  await act(async () => pending.release());
  assert.equal(harness.location(), stage3Path(SESSION_ID));
});

test('F06: a late response while still on session A keeps the success flow', async () => {
  const pending = pendingConfirm();
  const reloads = [];
  const harness = render({
    session: session(),
    confirmFn: pending.confirmFn,
    onConfirmed: async (result) => reloads.push(result.session_status),
  });
  await harness.render();
  await act(async () => button(harness.container).click());
  await harness.render();  // re-render for the same session while waiting
  await act(async () => pending.release());
  assert.deepEqual(reloads, ['reviewed']);
  assert.equal(harness.location(), stage3PreviewPath(SESSION_ID));
  await harness.unmount();
});

/** Review page with the real reload flow (Stage3ReviewPage), for F07. */
function renderReviewPage(startId, props) {
  const container = document.createElement('div');
  const root = createRoot(container);
  let navigateFn = null;
  let location = stage3Path(startId);
  function Capture() {
    navigateFn = useNavigate();
    location = useLocation().pathname;
    return null;
  }
  return {
    container,
    location: () => location,
    async render() {
      await act(async () => {
        root.render(React.createElement(
          MemoryRouter, { initialEntries: [stage3Path(startId)] },
          React.createElement(Capture),
          React.createElement(Routes, null,
            React.createElement(Route, { path: '/session/:sessionId/stage3', element: React.createElement(Stage3ReviewPage, props) }),
            React.createElement(Route, { path: '/session/:sessionId/stage3/preview', element: React.createElement('div', null, 'Preview') }),
          ),
        ));
      });
    },
    async go(id) {
      await act(async () => navigateFn(stage3Path(id)));
    },
    async unmount() {
      await act(async () => root.unmount());
    },
  };
}

function reviewedSnapshot(id) {
  const raw = rawSnapshot({ session_id: id, generation_mode: 'shuffle_only', session_status: 'reviewed',
    progress: { ready: true } });
  raw.versions.forEach((version) => version.slots.forEach((slot) => { slot.candidate.status = 'approved'; }));
  return raw;
}

/** loadSession: generated until confirmed; the reload after confirmation waits for release(). */
function slowReload() {
  const confirmed = new Set();
  let releaseReload = () => {};
  const loadSession = (id) => {
    if (!confirmed.has(id)) return Promise.resolve(rawSnapshot({ session_id: id, generation_mode: 'shuffle_only' }));
    return new Promise((resolve) => { releaseReload = () => resolve(reviewedSnapshot(id)); });
  };
  return { confirmed, loadSession, release: () => releaseReload() };
}

const OTHER_ID = 'sess-shuffle-2';

test('F07: slow reload on the same session still opens Preview after a successful confirm', async () => {
  const reload = slowReload();
  const harness = renderReviewPage(SESSION_ID, {
    loadSession: reload.loadSession,
    loadSessionDetail: async () => ({}),
    confirmShuffleOnlyFn: async (id) => {
      reload.confirmed.add(id);
      return { success: true, session_status: 'reviewed', progress: { ready: true } };
    },
  });
  await harness.render();
  await act(async () => {});
  await act(async () => button(harness.container).click());
  // The reload is pending: Review shows its loading state and the retry button is gone.
  assert.equal(button(harness.container), null);
  assert.equal(harness.location(), stage3Path(SESSION_ID));
  await act(async () => reload.release());
  await act(async () => {});
  assert.equal(harness.location(), stage3PreviewPath(SESSION_ID));
  await harness.unmount();
});

for (const path of [[OTHER_ID], [OTHER_ID, SESSION_ID]]) {
  test(`F07: a late confirm response is ignored after ${['A', ...path.map((id) => (id === SESSION_ID ? 'A' : 'B'))].join(' -> ')}`, async () => {
    let releaseConfirm = () => {};
    const harness = renderReviewPage(SESSION_ID, {
      loadSession: async (id) => rawSnapshot({ session_id: id, generation_mode: 'shuffle_only' }),
      loadSessionDetail: async () => ({}),
      confirmShuffleOnlyFn: () => new Promise((resolve) => {
        releaseConfirm = () => resolve({ success: true, session_status: 'reviewed', progress: { ready: true } });
      }),
    });
    await harness.render();
    await act(async () => {});
    await act(async () => button(harness.container).click());
    for (const id of path) {
      await harness.go(id);
      await act(async () => {});
    }
    await act(async () => releaseConfirm());
    await act(async () => {});
    assert.equal(harness.location(), stage3Path(path[path.length - 1]));
    await harness.unmount();
  });
}
