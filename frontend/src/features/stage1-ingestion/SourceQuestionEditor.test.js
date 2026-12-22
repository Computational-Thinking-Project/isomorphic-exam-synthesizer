import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { sourceQuestionOptions } from './sourceQuestionOptions.js';

ensureDomEnvironment();
document.oninput = null;
const { createRoot } = await import('react-dom/client');
const { renderToStaticMarkup } = await import('react-dom/server');
register('../../test-loader.mjs', import.meta.url);
const { default: SourceQuestionEditor } = await import('./SourceQuestionEditor.jsx');
const { default: SourceQuestionPreview } = await import('./SourceQuestionPreview.jsx');
const question = (extra = {}) => ({
  id: 'qa', question_no: 3, raw_content: 'Giải $x+1=2$.',
  options: ['Một', 'Hai', 'Ba', 'Bốn'], correct_key: 'A',
  solution_md: 'PRIVATE_SOLUTION', question_blueprints: { private: true }, ...extra,
});
function mount(props = {}) {
  const container = document.createElement('div');
  const root = createRoot(container);
  let current = { question: question(), ...props };
  return {
    container,
    render: async (next = {}) => { current = { ...current, ...next }; await act(async () => root.render(React.createElement(SourceQuestionEditor, current))); },
    unmount: () => act(async () => root.unmount()),
  };
}
const button = (container, text) => container.querySelectorAll('button').find((el) => el.textContent === text);
const input = (container, name, value) => {
  const field = container.querySelectorAll('textarea').find((el) => el.name === name);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
  field.dispatchEvent({ type: 'input', bubbles: true });
};
const submit = (container) => container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} });

test('adapter preserves array/object option text and source representation', () => {
  const options = [' A\n', '$x$', 'C', 'D'];
  assert.deepEqual(sourceQuestionOptions(options), { A: ' A\n', B: '$x$', C: 'C', D: 'D' });
  assert.deepEqual(options, [' A\n', '$x$', 'C', 'D']);
  assert.deepEqual(sourceQuestionOptions({ A: 'a', B: 'b', C: 'c', D: 'd' }), { A: 'a', B: 'b', C: 'c', D: 'd' });
});

test('editor prefills only five textareas and four key radios; save excludes solution and metadata', async () => {
  const saves = [], dirty = [];
  const app = mount({ onSave: (value) => saves.push(value), onDirtyChange: (value) => dirty.push(value) });
  await app.render();
  assert.equal(app.container.querySelectorAll('textarea').length, 5);
  assert.equal(app.container.querySelectorAll('input').length, 4);
  assert.equal(document.activeElement, app.container.querySelector('textarea'));
  assert.deepEqual(app.container.querySelectorAll('textarea').map((el) => el.value), ['Giải $x+1=2$.', 'Một', 'Hai', 'Ba', 'Bốn']);
  assert(app.container.textContent.includes('không được tự động cập nhật'));
  assert(!app.container.textContent.includes('PRIVATE_SOLUTION'));
  await act(async () => input(app.container, 'raw_content', 'Mới $x^2$'));
  await act(async () => {
    const radio = app.container.querySelectorAll('input')[2];
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(radio), 'checked').set.call(radio, true);
    radio.click();
  });
  await act(async () => submit(app.container));
  assert.deepEqual(saves, [{ raw_content: 'Mới $x^2$', options: { A: 'Một', B: 'Hai', C: 'Ba', D: 'Bốn' }, correct_key: 'C' }]);
  assert.deepEqual(dirty, [false, true]);
  await app.unmount();
});

test('preview button is removed; cancel only calls parent and pristine warning is conditional', async () => {
  let canceled = 0;
  const saves = [];
  const app = mount({ question: question({ solution_md: ' ' }), onCancel: () => canceled++, onSave: (value) => saves.push(value) });
  await app.render();
  assert(!app.container.textContent.includes('không được tự động cập nhật'));
  assert.equal(button(app.container, 'Xem trước'), undefined);
  assert.equal(app.container.querySelectorAll('.math-renderer').length, 0);
  assert(button(app.container, 'Lưu thay đổi'));
  assert(button(app.container, 'Hủy'));
  await act(async () => input(app.container, 'raw_content', 'Unfinished $\\frac{'));
  assert(app.container.querySelector('form'));
  await act(async () => button(app.container, 'Hủy').click());
  assert.equal(canceled, 1);
  assert.deepEqual(saves, []);
  await app.unmount();
});

test('draft survives same-id refresh, busy, field errors and conflict; conflict cannot submit', async () => {
  const saves = [];
  const app = mount({ onSave: (value) => saves.push(value) });
  await app.render();
  await act(async () => input(app.container, 'raw_content', 'Local draft'));
  await app.render({ question: question({ raw_content: 'External refresh' }), saving: true });
  assert(app.container.querySelectorAll('textarea').every((el) => el.getAttribute('disabled') !== null));
  await act(async () => submit(app.container));
  assert.deepEqual(saves, []);
  await app.render({ saving: false, errors: { raw_content: 'Server validation', form: 'Try again' }, conflict: true });
  assert.equal(app.container.querySelector('textarea').value, 'Local draft');
  assert(app.container.textContent.includes('Server validation'));
  assert(app.container.textContent.includes('Try again'));
  await act(async () => submit(app.container));
  assert.deepEqual(saves, []);
  assert.notEqual(button(app.container, 'Lưu thay đổi').getAttribute('disabled'), null);
  await app.unmount();
});

test('local validation blocks empty/long/NUL stem, missing/duplicate options and missing key', async () => {
  for (const invalid of [
    { raw_content: ' ' }, { raw_content: 'x'.repeat(12001) }, { raw_content: 'x\0y' },
    { options: ['', 'b', 'c', 'd'] }, { options: ['é', 'e\u0301', 'c', 'd'] },
    { options: ['a\0', 'b', 'c', 'd'] }, { correct_key: '' },
  ]) {
    const saves = [];
    const app = mount({ question: question(invalid), onSave: (value) => saves.push(value) });
    await app.render();
    await act(async () => submit(app.container));
    assert.deepEqual(saves, []);
    assert(app.container.querySelector('[role="alert"]'));
    await app.unmount();
  }
});

test('read preview retains legacy array values; edit action is opt-in and only one editor renders', () => {
  const questions = [question(), question({ id: 'qb', question_no: 4, raw_content: 'Other question' })];
  const readonly = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions }));
  assert(readonly.includes('Một'));
  assert(!readonly.includes('<button'));
  const edited = renderToStaticMarkup(React.createElement(SourceQuestionPreview, {
    questions, editable: true, editingQuestionId: 'qa',
    renderEditor: (row) => React.createElement(SourceQuestionEditor, { key: row.id, question: row }),
  }));
  assert.equal((edited.match(/<form/g) || []).length, 1);
  assert.equal((edited.match(/Chỉnh sửa câu /g) || []).length, 3);
  assert(edited.includes('Other question'));
  assert.equal((edited.match(/PRIVATE_SOLUTION/g) || []).length, 1, 'only the other read-mode question displays its existing solution');
});

test('edit action delivers target and focus origin without changing persisted rows; disabled blocks action', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const questions = [question()];
  const before = JSON.stringify(questions);
  const edits = [];
  const onEdit = (id, event) => edits.push({ id, origin: event.currentTarget });
  await act(async () => root.render(React.createElement(SourceQuestionPreview, { questions, editable: true, onEdit })));
  const action = button(container, 'Chỉnh sửa');
  await act(async () => action.click());
  assert.deepEqual(edits, [{ id: 'qa', origin: action }]);
  assert.equal(JSON.stringify(questions), before);
  await act(async () => root.render(React.createElement(SourceQuestionPreview, { questions, editable: true, disabled: true, onEdit })));
  await act(async () => button(container, 'Chỉnh sửa').click());
  assert.equal(edits.length, 1);
  await act(async () => root.unmount());
});

test('quick math buttons insert LaTeX snippet into active field and mark draft dirty', async () => {
  const dirty = [];
  const app = mount({ onDirtyChange: (value) => dirty.push(value) });
  await app.render();
  const fracBtn = button(app.container, 'Phân số');
  assert.ok(fracBtn);
  await act(async () => fracBtn.click());
  assert.equal(app.container.querySelector('textarea').value, 'Giải $x+1=2$.$\\frac{a}{b}$');
  assert.deepEqual(dirty, [false, true]);
  await app.unmount();
});

test('true/false and short-answer editors save the typed answer only', async () => {
  const saved = [];
  const onSave = (value) => saved.push(value);
  const group = mount({ question: question({ correct_key: 'TFFT' }), onSave });
  await group.render();
  assert.equal(group.container.querySelectorAll('input[type="radio"]').length, 8);
  await act(async () => submit(group.container));
  assert.equal(saved[0].correct_key, 'TFFT');
  await group.unmount();
  const short = mount({ question: question({ options: {}, correct_key: '-1.5' }), onSave });
  await short.render();
  assert.equal(short.container.querySelectorAll('textarea').length, 1);
  await act(async () => submit(short.container));
  assert.deepEqual([saved[1].options, saved[1].correct_key], [{}, '-1,5']);
  await short.unmount();
});

test('multi-part preview numbers every part from one and shows typed answers', () => {
  const html = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [
    question({ id: '1' }), question({ id: '2', question_no: 4, correct_key: 'TFFT' }),
    question({ id: '3', question_no: 5, options: {}, correct_key: '-1,5' }),
  ] }));
  for (const text of ['Phần I, câu 1', 'Phần II, câu 1', 'Phần III, câu 1', 'Đáp số: -1,5']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('Chưa xác định đáp án'));
});
