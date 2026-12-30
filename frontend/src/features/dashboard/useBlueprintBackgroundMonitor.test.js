import assert from 'node:assert/strict';
import { test, beforeEach, afterEach } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const { useBlueprintBackgroundMonitor } = await import('./useBlueprintBackgroundMonitor.js');

function Harness({ sessions, accountKey = 'user-a:1', enabled = true, readArtifacts, pollIntervalMs = 5000, onSessionReady, onSnapshot }) {
  const progressById = useBlueprintBackgroundMonitor({
    sessions,
    accountKey,
    enabled,
    readArtifacts,
    pollIntervalMs,
    onSessionReady,
  });
  onSnapshot?.(progressById);
  return React.createElement('pre', null, JSON.stringify(progressById));
}

beforeEach(() => {
  document.hidden = false;
});

afterEach(() => {
  document.hidden = false;
});

test('polls only visible blueprinted unready sessions, enforces single-flight, pauses on hidden, and notifies once on ready', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });

  const calls = [];
  let resolveSlow;
  let step = 0;

  const readArtifacts = async (id, { signal }) => {
    calls.push({ id, aborted: signal.aborted });
    if (id === 'prep-1') {
      if (step === 0) return { session_id: id, ready: false, canonical_status: 'running', completed_count: 6, total_questions: 20 };
      if (step === 1) {
        return new Promise((resolve) => {
          resolveSlow = () => resolve({ session_id: id, ready: true, canonical_status: 'ready', completed_count: 20, total_questions: 20 });
        });
      }
    }
    if (id === 'prep-fail') {
      return { session_id: id, ready: false, canonical_status: 'failed', completed_count: 2, total_questions: 20 };
    }
    throw new Error('Unexpected poll for non-preparing session');
  };

  const readyEvents = [];
  const snapshots = [];
  const sessions = [
    { id: 'draft-1', status: 'draft' },
    { id: 'ready-1', status: 'blueprinted', source_ready: true },
    { id: 'prep-1', status: 'blueprinted', source_ready: false, title: 'Đề giữa kỳ' },
    { id: 'prep-fail', status: 'blueprinted', source_ready: false, title: 'Đề lỗi' },
  ];

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
  });

  await act(async () => {
    root.render(React.createElement(Harness, {
      sessions,
      readArtifacts,
      pollIntervalMs: 5000,
      onSessionReady: (session) => readyEvents.push(session.id),
      onSnapshot: (snap) => snapshots.push(snap),
    }));
  });

  assert.deepEqual(calls.map((c) => c.id), ['prep-1', 'prep-fail']);
  assert.equal(snapshots.at(-1)['prep-1']?.completed_count, 6);
  assert.equal(snapshots.at(-1)['prep-fail']?.canonical_status, 'failed');

  // Tick 5000ms: prep-fail stopped (failed), only prep-1 polls and stays in-flight
  step = 1;
  await act(async () => t.mock.timers.tick(5000));
  assert.deepEqual(calls.map((c) => c.id), ['prep-1', 'prep-fail', 'prep-1']);

  // Another 5000ms tick while slow request is still in-flight: must NOT duplicate prep-1
  await act(async () => t.mock.timers.tick(5000));
  assert.equal(calls.filter((c) => c.id === 'prep-1').length, 2, 'Single-flight prevents overlapping poll');

  // Hide document before slow finishes, then finish slow
  document.hidden = true;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  await act(async () => t.mock.timers.tick(10000));
  assert.equal(calls.length, 3, 'No polls while tab is hidden');

  // Re-show document when slow request still pending vs resolved:
  await act(async () => {
    resolveSlow();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  document.hidden = false;
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  // Should not crash if already resolved, and ready event wait: notice resolveSlow resolved while document.hidden = true
  // so it wasn't even dropped? Look: signal wasn't aborted on hidden! Only timer stopped!
  // Let's verify ready state + single notification:
  assert.deepEqual(readyEvents, ['prep-1']);
  assert.equal(snapshots.at(-1)['prep-1']?.ready, true);

  // Additional interval ticks and visibility flips must NOT re-poll terminal prep-1
  await act(async () => t.mock.timers.tick(10000));
  assert.equal(calls.length, 3);
});

test('stops polling and resets tracked progress on account switch or disabled monitor', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });

  let pollCount = 0;
  let lastSignal = null;
  let resolvePending;
  const readArtifacts = async (id, { signal }) => {
    pollCount += 1;
    lastSignal = signal;
    return new Promise((resolve) => {
      resolvePending = resolve;
    });
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    resolvePending?.({ ready: false, canonical_status: 'running' });
    await act(async () => root.unmount());
  });

  const sessions = [{ id: 'prep-a', status: 'blueprinted', source_ready: false }];
  await act(async () => {
    root.render(React.createElement(Harness, { sessions, accountKey: 'acct-1:1', readArtifacts }));
  });
  assert.equal(pollCount, 1);
  assert.equal(lastSignal?.aborted, false);

  await act(async () => {
    root.render(React.createElement(Harness, { sessions, accountKey: 'acct-2:2', enabled: false, readArtifacts }));
  });
  assert.equal(lastSignal?.aborted, true);
  assert.equal(container.textContent, '{}');

  await act(async () => t.mock.timers.tick(10000));
  assert.equal(pollCount, 1);
});
