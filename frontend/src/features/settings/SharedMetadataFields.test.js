import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { emptyDraft } from './examMetadata.js';
import { useAuthStore } from '../auth/authStore.js';
import { examBankClient } from '../../services/examBankService.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { default: Fields } = await import('./SharedMetadataFields.jsx');
const { default: Card } = await import('../stage3-preview/Stage3PreviewMetadataCard.jsx');
const input = async (node, value) => act(async () => {
  const props = node[Object.keys(node).find(key => key.startsWith('__reactProps$'))];
  props.onChange({ target: { value } });
});

test('BUG-05: school suggestions deduplicate accents, allow free typing and ignore a previous account response', async () => {
  const original = examBankClient.list;
  const container = document.createElement('div'), root = createRoot(container);
  let finishOld;
  examBankClient.list = async () => {
    if (useAuthStore.getState().user?.id === 'school-a') return new Promise(resolve => { finishOld = resolve; });
    return { items: [{ metadata: { school: 'THPT Nguyễn Riêng' } }, { metadata: { school: 'thpt nguyen rieng' } }], total: 2 };
  };
  function Form() {
    const [draft, setDraft] = useState({ ...emptyDraft(), grade: '12', subject: 'Toán' });
    return React.createElement(Fields, { id: 'shared', draft, onChange: (key, value) => setDraft(prev => ({ ...prev, [key]: value })) });
  }
  try {
    useAuthStore.getState().setUser({ id: 'school-a' });
    await act(async () => root.render(React.createElement(Form)));
    await act(async () => useAuthStore.getState().setUser({ id: 'school-b' }));
    await act(async () => finishOld({ items: [{ metadata: { school: 'PRIVATE SCHOOL A' } }], total: 1 }));
    const school = container.querySelector('[name="school"]');
    await input(school, 'nguyen rieng');
    const suggestions = container.querySelectorAll('[role="option"]');
    assert.equal(suggestions.filter(node => /^THPT (Nguyễn Riêng|nguyen rieng)/i.test(node.textContent)).length, 1);
    assert.doesNotMatch(container.textContent, /PRIVATE SCHOOL A/);
    await input(school, 'Trường mới tự nhập');
    assert.equal(school.value, 'Trường mới tự nhập');
  } finally {
    await act(async () => root.unmount());
    examBankClient.list = original;
    useAuthStore.getState().setChecking();
  }
});

test('BUG-18/17: edit dialog preserves legacy values, cancels without saving and patches only touched metadata', async () => {
  const container = document.createElement('div'), root = createRoot(container), saves = [];
  const metadata = { ...Object.fromEntries(Object.keys(emptyDraft()).map(key => [key, null])),
    school: ' Trường cũ ', subject: 'Vật lý', exam_type: 'Đề cũ tùy chỉnh', grade: 11, academic_year: 'legacy' };
  try {
    await act(async () => root.render(React.createElement(Card, {
      title: ' Tên bộ đề cũ ', metadata, saveAction: 'create_new', bankDisplayName: ' Tên bộ đề cũ ',
      onSave: async (...args) => saves.push(args),
    })));
    assert.doesNotMatch(container.textContent, /Tạo bộ đề mới:/);
    await act(async () => container.querySelector('[data-testid="btn-edit-metadata"]').click());
    assert.ok(container.querySelector('[role="dialog"]'));
    assert.equal(container.querySelector('[name="subject"]').value, 'Vật lý');
    assert.notEqual(container.querySelector('[name="subject"]').getAttribute('disabled'), null);
    assert.ok(container.querySelector('[name="exam_type"]').options.find(option => option.value === 'Đề cũ tùy chỉnh'));
    await input(container.querySelector('#s07-meta-title'), 'Tên chưa lưu');
    await input(container.querySelector('[name="school"]'), 'THPT');
    const school = container.querySelector('[name="school"]');
    let stopped = false;
    await act(async () => school[Object.keys(school).find(key => key.startsWith('__reactProps$'))].onKeyDown({
      key: 'Escape', preventDefault() {}, stopPropagation() { stopped = true; } }));
    assert.equal(stopped, true);
    assert.ok(container.querySelector('[role="dialog"]'), 'Escape consumes the open suggestion list without discarding edits');
    assert.equal(container.querySelector('#s07-meta-title').value, 'Tên chưa lưu');
    await act(async () => container.querySelector('[data-testid="btn-cancel-metadata"]').click());
    assert.equal(saves.length, 0);
    await act(async () => container.querySelector('[data-testid="btn-edit-metadata"]').click());
    assert.equal(container.querySelector('#s07-meta-title').value, ' Tên bộ đề cũ ');
    await input(container.querySelector('[name="school"]'), 'Trường mới');
    await act(async () => container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, preventDefault() {} }));
    assert.deepEqual(saves, [[{ school: 'Trường mới' }, undefined]]);
    assert.equal(metadata.subject, 'Vật lý');
    assert.equal(metadata.exam_type, 'Đề cũ tùy chỉnh');
    await act(async () => container.querySelector('[data-testid="btn-edit-metadata"]').click());
    await input(container.querySelector('#s07-meta-title'), 'Tên mới');
    await act(async () => container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, preventDefault() {} }));
    assert.deepEqual(saves[1], [{}, 'Tên mới']);
  } finally { await act(async () => root.unmount()); }
});
