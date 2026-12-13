import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
const { createRoot } = await import('react-dom/client');
register('../../test-loader.mjs', import.meta.url);
const { default: S03QuestionNavigator } = await import('./S03QuestionNavigator.jsx');

function makeQuestions(count) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `q-${idx + 1}`,
    question_no: idx + 1,
    raw_content: `Câu ${idx + 1}`,
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'A',
  }));
}

test('S03QuestionNavigator renders padded 01..40 tiles and invokes onSelectQuestion', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const selected = [];
  const questions = makeQuestions(40);
  const signalsById = {
    'q-2': { missingAnswer: true, hasWarning: true, isEdited: false },
    'q-5': { missingAnswer: false, hasWarning: true, isEdited: false },
    'q-7': { missingAnswer: false, hasWarning: false, isEdited: true },
  };

  try {
    await act(async () => {
      root.render(React.createElement(S03QuestionNavigator, {
        questions,
        activeQuestionId: 'q-3',
        signalsById,
        onSelectQuestion: (id) => selected.push(id),
      }));
    });

    const buttons = [...container.querySelectorAll('button')];
    assert.equal(buttons.length, 40);
    assert.equal(buttons[0].textContent, '01');
    assert.equal(buttons[39].textContent, '40');
    assert.equal(buttons[2].getAttribute('aria-current'), 'true');
    assert.equal(buttons[0].getAttribute('aria-current'), null);
    assert.match(buttons[1].getAttribute('aria-label'), /thiếu đáp án/);
    assert.match(buttons[4].getAttribute('aria-label'), /có cảnh báo/);
    assert.match(buttons[6].getAttribute('aria-label'), /đã chỉnh sửa/);

    await act(async () => buttons[39].click());
    assert.deepEqual(selected, ['q-40']);
  } finally {
    await act(async () => root.unmount());
  }
});
