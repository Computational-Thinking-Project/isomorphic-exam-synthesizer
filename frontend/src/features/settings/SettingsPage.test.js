import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuthStore } from '../auth/authStore.js';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { readDefaultNumVersions, writeDefaultNumVersions } from './defaultVersionsPreference.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { default: SettingsPage } = await import('./SettingsPage.jsx');
const { default: ProtectedRoute } = await import('../auth/ProtectedRoute.jsx');

async function renderSettings(t, auth, profileState, metadataClient = {
  load: async () => { throw new Error('Settings unavailable'); },
  save: async () => { throw new Error('Must not save metadata'); },
}) {
  const originalAuth = useAuthStore.getState();
  useAuthStore.setState(auth);
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    useAuthStore.setState(originalAuth);
  });
  await act(async () => root.render(
    React.createElement(MemoryRouter, {
      initialEntries: ['/settings'],
      future: { v7_startTransition: true, v7_relativeSplatPath: true },
    }, React.createElement(Routes, null,
      React.createElement(Route, {
        path: '/login',
        element: React.createElement('p', null, 'Đăng nhập'),
      }),
      React.createElement(Route, { element: React.createElement(ProtectedRoute, { profileState }) },
        React.createElement(Route, { path: '/settings', element: React.createElement(SettingsPage, { metadataClient }) }),
      ),
    )),
  ));
  return container;
}

test('Settings keeps edits local until save and shows failures without discarding them', async (t) => {
  const store = new Map();
  let storageBlocked = true;
  window.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem(key, value) {
      if (storageBlocked) throw new Error('Storage denied');
      store.set(key, value);
    },
  };
  t.after(() => { delete window.localStorage; });
  const container = await renderSettings(t, {
    status: 'authenticated',
    user: { id: 'teacher-a', name: 'Giáo viên Toán', email: 'sample@example.com', created_at: '2026-11-16T20:00:00Z' },
    session: { user: { id: 'teacher-a', user_metadata: { avatar_url: 'https://lh3.googleusercontent.com.evil.example/photo' } } },
  });
  const radios = () => container.querySelectorAll('input[type="radio"]');
  const submit = () => container.querySelector('#settings-local-versions').dispatchEvent({
    type: 'submit', bubbles: true, cancelable: true, preventDefault() {},
  });

  assert.equal(radios().length, 4);
  assert.equal(radios()[1].checked, true);
  assert.match(container.textContent, /17\/11\/2026/);
  assert.match(container.textContent, /GT/);
  assert.equal(container.querySelectorAll('img').length, 0); // Untrusted avatar uses initials.

  const choice = radios()[2];
  const propsKey = Object.keys(choice).find((key) => key.startsWith('__reactProps$'));
  await act(async () => choice[propsKey].onChange());
  assert.equal(radios()[2].checked, true);
  assert.equal(readDefaultNumVersions('teacher-a'), null);

  await act(async () => submit());
  assert.match(container.textContent, /Chưa lưu được/);
  assert.equal(radios()[2].checked, true);
  assert.equal(readDefaultNumVersions('teacher-a'), null);

  storageBlocked = false;
  await act(async () => submit());
  assert.match(container.textContent, /Đã lưu cài đặt/);
  assert.equal(readDefaultNumVersions('teacher-a'), 3);

  writeDefaultNumVersions('teacher-b', 4);
  await act(async () => useAuthStore.setState({
    user: { id: 'teacher-b', email: 'other@example.com' },
    session: { user: { id: 'teacher-b', user_metadata: { picture: 'https://lh3.googleusercontent.com/photo' } } },
  }));
  assert.equal(radios()[3].checked, true);
  assert.match(container.textContent, /Chưa có thông tin/);
  const photos = container.querySelectorAll('img');
  assert.equal(photos.length, 1);
  const errorHandler = Object.keys(photos[0]).find((key) => key.startsWith('__reactProps$'));
  await act(async () => photos[0][errorHandler].onError());
  assert.equal(container.querySelectorAll('img').length, 0);
});

test('guest and a profile awaiting verification cannot reach Settings', async (t) => {
  const container = await renderSettings(t, {
    status: 'profile_pending', user: null,
  }, { error: 'Chưa thể tải hồ sơ.', retry() {} });
  assert.match(container.textContent, /Chưa thể tải hồ sơ/);
  assert.match(container.textContent, /Thử lại tải hồ sơ/);
  assert.doesNotMatch(container.textContent, /Tùy chọn sinh đề/);

  await act(async () => useAuthStore.setState({ status: 'unauthenticated' }));
  assert.equal(container.textContent, 'Đăng nhập');
});

test('legacy duration warns locally while unrelated edits and explicit clear remain usable', async (t) => {
  let server = { school: 'Trường A', subject: 'Toán', exam_type: null, grade: 12, semester: null, academic_year: null, exam_date: null, duration_minutes: 9007199254740992 };
  const sent = [];
  const container = await renderSettings(t, { status: 'authenticated', user: { id: 'legacy-teacher' }, session: null }, undefined, {
    load: async () => server,
    save: async (patch) => { sent.push(patch); server = { ...server, ...patch }; return server; },
  });
  const duration = container.querySelector('#metadata-duration_minutes');
  assert.equal(duration.value, '');
  assert.equal(duration.getAttribute('aria-describedby'), 'metadata-duration-legacy');
  assert.match(container.querySelector('#metadata-duration-legacy').textContent, /giá trị trên server được giữ/);
  const submit = () => act(async () => container.querySelector('#settings-exam-metadata').dispatchEvent({ type: 'submit', bubbles: true, preventDefault() {} }));
  const school = container.querySelector('#metadata-school');
  const props = Object.keys(school).find((key) => key.startsWith('__reactProps$'));
  await act(async () => school[props].onChange({ target: { value: 'Trường B' } }));
  await submit(); assert.deepEqual(sent[0], { school: 'Trường B' });
  await act(async () => container.querySelectorAll('button').find((node) => node.textContent === 'Xóa thời lượng cũ khi lưu').click());
  await submit(); assert.deepEqual(sent[1], { duration_minutes: null });
  assert.equal(container.querySelector('#metadata-duration-legacy'), null);
});

test('metadata form wires edits to sparse PATCH and stays separate from local preference', async (t) => {
  const baseline = { school: 'Trường A', subject: 'Toán', exam_type: null, grade: 12, semester: null, academic_year: null, exam_date: '2026-12-01', duration_minutes: 45 };
  let sent;
  const container = await renderSettings(t, { status: 'authenticated', user: { id: 'metadata-teacher' }, session: null }, undefined, {
    load: async () => baseline,
    save: async (patch) => { sent = patch; return { ...baseline, ...patch }; },
  });
  const field = container.querySelector('#metadata-school');
  assert.match(container.querySelector('#metadata-exam_date-hint').textContent, /01\/12\/2026 \(ngày\/tháng\/năm\)/);
  assert.equal(container.querySelector('#metadata-exam_date').getAttribute('aria-describedby'), 'metadata-exam_date-hint');
  const propsKey = Object.keys(field).find((key) => key.startsWith('__reactProps$'));
  await act(async () => field[propsKey].onChange({ target: { value: '' } }));
  await act(async () => container.querySelector('#settings-exam-metadata').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} }));
  assert.deepEqual(sent, { school: null });
  assert.match(container.textContent, /Đã lưu thông tin đề mặc định trên tài khoản/);
  assert.equal(container.querySelector('#metadata-school').value, '');
  assert.equal(container.querySelectorAll('input[type="radio"]').length, 4);
});

test('Settings allows combining Cuối kỳ with Học kỳ 2 without semester conflict error', async (t) => {
  const baseline = { school: null, subject: 'Toán', exam_type: null, grade: 12, semester: null, academic_year: null, exam_date: null, duration_minutes: null };
  let sent;
  const container = await renderSettings(t, { status: 'authenticated', user: { id: 'sem-free-teacher' }, session: null }, undefined, {
    load: async () => baseline,
    save: async (patch) => { sent = patch; return { ...baseline, ...patch }; },
  });

  const semester = container.querySelector('#metadata-semester');
  const semesterProps = Object.keys(semester).find((key) => key.startsWith('__reactProps$'));
  await act(async () => semester[semesterProps].onChange({ target: { value: '2' } }));

  const examType = container.querySelector('#metadata-exam_type');
  const examTypeProps = Object.keys(examType).find((key) => key.startsWith('__reactProps$'));
  await act(async () => examType[examTypeProps].onChange({ target: { value: 'Cuối kỳ' } }));

  await act(async () => container.querySelector('#settings-exam-metadata').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} }));
  assert.deepEqual(sent, { exam_type: 'Cuối kỳ', semester: 2 });
  assert.match(container.textContent, /Đã lưu thông tin đề mặc định trên tài khoản/);
});

test('Settings uses Vietnamese labels and explains browser-local scope for default output format', async (t) => {
  const container = await renderSettings(t, {
    status: 'authenticated',
    user: { id: 'teacher-vi', name: 'Giáo viên', email: 'vi@example.com' },
    session: null,
  });

  assert.match(container.textContent, /Định dạng xuất mặc định/);
  assert.match(container.textContent, /Có thể đổi tự do khi xuất đề/);
  assert.match(container.textContent, /Đặt sẵn định dạng ban đầu khi tải tệp lẻ ở bước Xuất bộ đề \(PDF, LaTeX hoặc Markdown\)\. Tùy chọn này được lưu riêng trên trình duyệt hiện tại, khác với Phần 1 lưu theo tài khoản\./);
  assert.doesNotMatch(container.textContent, /Định dạng Export mặc định/);
  assert.doesNotMatch(container.textContent, /Có thể đổi tự do khi Export/);
});
