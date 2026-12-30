import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { DOMElement, ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
document.oninput = null;

const { createRoot } = await import('react-dom/client');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);

const { api } = await import('../../services/api.js');
const { default: CreateSessionModal } = await import('./CreateSessionModal.jsx');

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('CreateSessionModal (F02 & F03)', () => {
  let postCalls = [];
  let accountKey;

  beforeEach(() => {
    postCalls = [];
    useAuthStore.getState().setSession({
      user: { id: 'account-a' },
      access_token: 'fixture-token-a',
    });
    useAuthStore.getState().setProfile(
      { id: 'account-a', email: 'teacher@example.test' },
      useAuthStore.getState().sessionVersion,
    );
    auth.getSession = async () => ({
      data: { session: useAuthStore.getState().session },
      error: null,
    });
    accountKey = `account-a:${useAuthStore.getState().sessionVersion}`;
  });

  async function mountModal(props = {}) {
    const container = document.createElement('div');
    const root = createRoot(container);

    const defaultProps = {
      isOpen: true,
      onClose: () => {},
      onCreated: () => {},
      onCheckSessions: () => {},
      accountKey,
      ...props,
    };

    await act(async () => {
      root.render(React.createElement(CreateSessionModal, defaultProps));
      await new Promise((r) => setTimeout(r, 70));
    });

    function getElements() {
      const form = container.querySelector('form');
      const input = container.querySelector('input');
      const alert = container.querySelector('[role="alert"]');
      const buttons = container.querySelectorAll('button');
      const submitButton = buttons.find((b) => b.getAttribute('type') === 'submit') || null;
      const checkButton = alert ? alert.querySelector('button') : null;

      return {
        container,
        form,
        input,
        alert,
        alertText: alert ? alert.textContent : '',
        submitButton,
        checkButton,
        isSubmitDisabled: submitButton
          ? (submitButton.getAttribute('disabled') !== null || Boolean(submitButton.disabled))
          : false,
      };
    }

    async function changeTitle(value) {
      const { input } = getElements();
      assert.ok(input, 'Cần input để nhập tiêu đề');
      await act(async () => {
        const protoSetter = Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set;
        protoSetter.call(input, value);
        input.dispatchEvent({
          type: 'input',
          bubbles: true,
        });
        await new Promise((r) => setTimeout(r, 20));
      });
    }

    async function submitForm() {
      const { form } = getElements();
      assert.ok(form, 'Cần form để submit');
      await act(async () => {
        form.dispatchEvent({
          type: 'submit',
          bubbles: true,
          preventDefault: () => {},
        });
        await new Promise((r) => setTimeout(r, 50));
      });
    }

    async function unmount() {
      await act(async () => {
        root.unmount();
      });
    }

    async function updateProps(nextProps) {
      await act(async () => {
        root.render(React.createElement(CreateSessionModal, { ...defaultProps, ...nextProps }));
        await new Promise((r) => setTimeout(r, 20));
      });
    }

    return {
      container,
      root,
      getElements,
      changeTitle,
      submitForm,
      unmount,
      updateProps,
    };
  }

  it('Shared metadata: all grades are available and selecting grade 1 sends Mathematics metadata', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      postCalls.push(config);
      return { status: 201, data: {
        id: 'grade-one', user_id: 'account-a', title: 'Toán lớp 1', subject: 'Toán', grade: 1,
        status: 'draft', created_at: '2026-11-17T00:00:00Z', updated_at: '2026-11-17T00:00:00Z',
      }, headers: {}, config };
    };
    const modal = await mountModal();
    try {
      const grade = modal.container.querySelector('select');
      assert.equal(grade.options.length, 12);
      assert.equal(grade.options.find((option) => option.value === '12').selected, true);
      assert.equal(modal.container.querySelector('[name="subject"]'), null);
      assert.deepEqual(grade.options.map(option => option.textContent), Array.from({ length: 12 }, (_, i) => `Khối ${i + 1}`));
      await modal.changeTitle('Toán lớp 1');
      await act(async () => {
        Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(grade, '1');
        grade.dispatchEvent({ type: 'change', bubbles: true });
      });
      await modal.submitForm();
      assert.equal(postCalls.length, 1);
      assert.deepEqual(JSON.parse(postCalls[0].data), { title: 'Toán lớp 1', subject: 'Toán', grade: 1 });
    } finally {
      await modal.unmount();
    }
  });

  it('F02: HTTP 500 hiển thị nút "Kiểm tra danh sách bộ đề" và disable nút tạo', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      postCalls.push(config);
      const err = new Error('Internal Server Error');
      err.response = { status: 500, data: { detail: 'Database error' } };
      throw err;
    };

    let checkCalled = false;
    const modal = await mountModal({
      onCheckSessions: () => { checkCalled = true; },
    });

    await modal.changeTitle('Đề thi học kỳ 1');
    await modal.submitForm();

    const elements = modal.getElements();
    assert.equal(postCalls.length, 1, 'Đã gửi 1 POST request');
    assert.ok(elements.alert, 'Phải có alert hiển thị lỗi');
    assert.ok(elements.checkButton, 'Phải có nút kiểm tra danh sách phiên');
    assert.match(elements.checkButton.textContent, /Kiểm tra danh sách bộ đề/);
    assert.equal(elements.isSubmitDisabled, true, 'Nút submit phải bị vô hiệu hóa khi createUncertain');

    // Thử click submit thêm lần nữa -> không có POST thứ hai
    await modal.submitForm();
    assert.equal(postCalls.length, 1, 'Không gửi POST lần thứ hai khi trạng thái là uncertain');

    // Click nút kiểm tra danh sách phiên
    await act(async () => {
      elements.checkButton.dispatchEvent({
        type: 'click',
        bubbles: true,
      });
      await new Promise((r) => setTimeout(r, 10));
    });

    assert.equal(checkCalled, true, 'Callback onCheckSessions phải được gọi khi click');
    await modal.unmount();
  });

  it('F02: Remount modal với key mới sau khi refresh cho phép submit lại bình thường', async () => {
    let callCount = 0;
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      callCount++;
      postCalls.push(config);
      if (callCount === 1) {
        const err = new Error('Gateway Timeout');
        err.response = { status: 504, data: {} };
        throw err;
      }
      return {
        status: 201,
        data: {
          id: 'session-retry-ok',
          user_id: 'account-a',
          title: 'Đề thi đã tạo lại',
          subject: 'Toán',
          grade: 12,
          status: 'draft',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        headers: {},
        config,
      };
    };

    let createdId = null;
    const modal1 = await mountModal({
      onCreated: (id) => { createdId = id; },
    });

    await modal1.changeTitle('Đề thi thử lần 1');
    await modal1.submitForm();

    assert.equal(modal1.getElements().isSubmitDisabled, true, 'Modal 1 bị lock do 504');
    await modal1.unmount();

    // Giả lập Dashboard remount modal mới với key mới
    const modal2 = await mountModal({
      onCreated: (id) => { createdId = id; },
    });

    await modal2.changeTitle('Đề thi đã tạo lại');
    await modal2.submitForm();

    assert.equal(callCount, 2, 'Modal 2 gửi request tạo thành công');
    assert.equal(createdId, 'session-retry-ok', 'Nhận đúng ID phiên đã tạo');
    await modal2.unmount();
  });

  it('F03: Request pending rồi unmount -> signal bị abort và callback onCreated không được gọi', async () => {
    const deferred = createDeferred();
    let abortedSignal = false;

    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      postCalls.push(config);
      if (config.signal) {
        if (config.signal.aborted) {
          abortedSignal = true;
        } else {
          config.signal.addEventListener('abort', () => {
            abortedSignal = true;
          });
        }
      }
      return deferred.promise;
    };

    let createdCalled = false;
    const modal = await mountModal({
      onCreated: () => { createdCalled = true; },
    });

    await modal.changeTitle('Đề thi đang tạo');

    // Kích hoạt submit để request bắt đầu gửi đi và pending
    const { form } = modal.getElements();
    await act(async () => {
      form.dispatchEvent({
        type: 'submit',
        bubbles: true,
        preventDefault: () => {},
      });
      // Đợi một chút để axios request interceptor và adapter được gọi
      await new Promise((r) => setTimeout(r, 20));
    });

    assert.equal(postCalls.length, 1, 'Request tạo phiên phải đang được gửi đi');

    // Unmount modal ngay khi request đang pending
    await modal.unmount();

    assert.ok(
      abortedSignal || postCalls[0]?.signal?.aborted,
      'Signal phải nhận được tín hiệu abort khi modal unmount',
    );

    // Sau khi unmount, backend mới phản hồi trả về
    await act(async () => {
      deferred.resolve({
        status: 201,
        data: {
          id: 'session-late',
          user_id: 'account-a',
          title: 'Đề thi muộn',
          subject: 'Toán',
          grade: 12,
          status: 'draft',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        headers: {},
        config: postCalls[0],
      });
      await new Promise((r) => setTimeout(r, 20));
    });

    assert.equal(createdCalled, false, 'onCreated tuyệt đối không được gọi khi component đã unmount');
  });

  it('Tạo phiên thành công bình thường -> onCreated nhận đúng session ID', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      postCalls.push(config);
      return {
        status: 201,
        data: {
          id: 'session-success-789',
          user_id: 'account-a',
          title: 'Đề Toán 12 Chuẩn',
          subject: 'Toán',
          grade: 12,
          status: 'draft',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        headers: {},
        config,
      };
    };

    let createdId = null;
    const modal = await mountModal({
      onCreated: (id) => { createdId = id; },
    });

    await modal.changeTitle('Đề Toán 12 Chuẩn');
    await modal.submitForm();

    assert.equal(postCalls.length, 1);
    assert.equal(createdId, 'session-success-789', 'onCreated nhận đúng ID phiên mới');
    await modal.unmount();
  });

  it('Tự động tải cấu hình mặc định từ /users/me/settings và điền sẵn các trường metadata', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            school: 'Trường Nguyễn Du',
            subject: 'Đại số',
            exam_type: 'Kiểm tra giữa kỳ I',
            grade: 11,
            semester: 1,
            academic_year: '2026-2027',
            exam_date: '2026-11-20',
            duration_minutes: 60,
          },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    const modal = await mountModal();
    try {
      const inputs = modal.container.querySelectorAll('input');
      const selects = modal.container.querySelectorAll('select');
      const gradeSelect = selects[0];
      const semesterSelect = modal.container.querySelector('[name="semester"]');

      assert.equal(gradeSelect.options.find((o) => o.value === '11')?.selected, true);
      assert.equal(semesterSelect.options.find((o) => o.value === '1')?.selected, true);
      assert.equal(modal.container.querySelector('[name="subject"]'), null);
      assert.ok(inputs.some((el) => el.value === 'Trường Nguyễn Du'));
      assert.equal(modal.container.querySelector('[name="exam_type"]').options.find(o => o.value === 'Giữa kỳ')?.selected, true);
      assert.ok(inputs.some((el) => el.value === '2026-2027'));
      assert.ok(inputs.some((el) => el.value === '2026-11-20'));
      assert.ok(inputs.some((el) => el.value === '60'));
      assert.match(modal.container.textContent, /Đã điền sẵn thông tin từ Cài đặt tài khoản/);
    } finally {
      await modal.unmount();
    }
  });

  it('Nút "Khôi phục mặc định" nạp lại cấu hình settings và giữ nguyên tên bộ đề', async () => {
    let settingsLoadCount = 0;
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        settingsLoadCount += 1;
        return {
          status: 200,
          headers: {},
          config,
          data: settingsLoadCount === 1
            ? {
                school: null,
                subject: null,
                exam_type: null,
                grade: null,
                semester: null,
                academic_year: null,
                exam_date: null,
                duration_minutes: null,
              }
            : {
                school: 'Trường Lê Quý Đôn',
                subject: 'Toán Đại số',
                exam_type: 'Cuối kỳ II',
                grade: 10,
                semester: 2,
                academic_year: '2026-2027',
                exam_date: '2027-05-10',
                duration_minutes: 90,
              },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    const modal = await mountModal();
    try {
      await modal.changeTitle('Đề ôn tập chương 1');
      const schoolInput = modal.container.querySelectorAll('input').find((el) =>
        (el.getAttribute('placeholder') || '').includes('Lê Quý Đôn'),
      );
      await act(async () => {
        Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(schoolInput, 'Trường tạm');
        schoolInput.dispatchEvent({ type: 'input', bubbles: true });
      });

      const applyBtn = modal.container.querySelectorAll('button').find((el) =>
        el.textContent.includes('Khôi phục mặc định'),
      );
      assert.ok(applyBtn);
      await act(async () => {
        applyBtn.dispatchEvent({ type: 'click', bubbles: true });
        await new Promise((r) => setTimeout(r, 40));
      });

      assert.equal(settingsLoadCount, 2);
      assert.equal(modal.getElements().input.value, 'Đề ôn tập chương 1');
      assert.equal(schoolInput.value, 'Trường Lê Quý Đôn');
      assert.equal(modal.container.querySelectorAll('select')[0].options.find((o) => o.selected)?.value, '10');
      assert.match(modal.container.textContent, /Đã áp dụng cấu hình mặc định từ Cài đặt tài khoản/);
    } finally {
      await modal.unmount();
    }
  });

  it('Submit kèm metadata, thẻ phân loại và lưu mặc định sẽ gọi đủ POST /sessions, PATCH metadata và PATCH /users/me/settings', async () => {
    const requests = [];
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      requests.push({
        method: config.method,
        url: config.url,
        data: config.data ? JSON.parse(config.data) : null,
      });
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            school: null,
            subject: null,
            exam_type: null,
            grade: null,
            semester: null,
            academic_year: null,
            exam_date: null,
            duration_minutes: null,
          },
        };
      }
      if (config.url === '/sessions' && config.method === 'post') {
        return {
          status: 201,
          headers: {},
          config,
          data: {
            id: 'session-full-01',
            user_id: 'account-a',
            title: 'Đề Đại số giữa kỳ',
            subject: 'Toán',
            grade: 12,
            status: 'draft',
            created_at: '2026-11-17T00:00:00Z',
            updated_at: '2026-11-17T00:00:00Z',
          },
        };
      }
      if (config.url === '/sessions/session-full-01/metadata' && config.method === 'patch') {
        return {
          status: 200,
          headers: {},
          config,
          data: { title: 'Đề Đại số giữa kỳ', metadata: {}, new_tags: ['Đại số', 'Giữa kỳ'] },
        };
      }
      if (config.url === '/users/me/settings' && config.method === 'patch') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            school: 'Trường Trần Phú',
            subject: 'Toán',
            exam_type: 'Giữa kỳ I',
            grade: 12,
            semester: 1,
            academic_year: '2026-2027',
            exam_date: null,
            duration_minutes: 45,
          },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    let createdId = null;
    const modal = await mountModal({ onCreated: (id) => { createdId = id; } });
    try {
      await modal.changeTitle('Đề Đại số giữa kỳ');

      const inputs = modal.container.querySelectorAll('input');
      const setter = Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set;
      const setInput = async (predicate, val) => {
        const el = inputs.find(predicate);
        assert.ok(el);
        await act(async () => {
          setter.call(el, val);
          el.dispatchEvent({ type: 'input', bubbles: true });
        });
      };

      await setInput((el) => (el.getAttribute('placeholder') || '').includes('Lê Quý Đôn'), 'Trường Trần Phú');
      await act(async () => {
        const select = modal.container.querySelector('[name="exam_type"]');
        setter.call(select, 'Giữa kỳ'); select.dispatchEvent({ type: 'change', bubbles: true });
      });
      await setInput((el) => el.getAttribute('placeholder') === '2026-2027', '2026-2027');
      await setInput((el) => el.getAttribute('name') === 'duration_minutes', '45');
      const addTagBtn = modal.container.querySelectorAll('button').find((el) => el.textContent === 'Thêm thẻ');
      assert.notEqual(addTagBtn.getAttribute('disabled'), null);
      await setInput((el) => (el.getAttribute('placeholder') || '').includes('Enter'), 'Đại số');
      assert.equal(addTagBtn.getAttribute('disabled'), null);
      await act(async () => {
        addTagBtn.dispatchEvent({ type: 'click', bubbles: true });
      });
      assert.notEqual(addTagBtn.getAttribute('disabled'), null);
      await setInput((el) => (el.getAttribute('placeholder') || '').includes('Enter'), 'Giữa kỳ');
      await act(async () => {
        addTagBtn.dispatchEvent({ type: 'click', bubbles: true });
      });

      const semesterSelect = modal.container.querySelector('[name="semester"]');
      await act(async () => {
        setter.call(semesterSelect, '1');
        semesterSelect.dispatchEvent({ type: 'change', bubbles: true });
      });

      const saveCheckbox = modal.container.querySelector('input[type="checkbox"]');
      await act(async () => {
        saveCheckbox.click();
      });

      await modal.submitForm();

      assert.equal(createdId, 'session-full-01');
      const postReq = requests.find((r) => r.method === 'post' && r.url === '/sessions');
      const patchMetaReq = requests.find((r) => r.method === 'patch' && r.url === '/sessions/session-full-01/metadata');
      const patchSettingsReq = requests.find((r) => r.method === 'patch' && r.url === '/users/me/settings');

      assert.ok(postReq);
      assert.deepEqual(postReq.data, { title: 'Đề Đại số giữa kỳ', subject: 'Toán', grade: 12 });
      assert.ok(patchMetaReq);
      assert.deepEqual(patchMetaReq.data, {
        title: 'Đề Đại số giữa kỳ',
        metadata: {
          school: 'Trường Trần Phú',
          subject: 'Toán',
          exam_type: 'Giữa kỳ',
          grade: 12,
          semester: 1,
          academic_year: '2026-2027',
          exam_date: null,
          duration_minutes: 45,
        },
        new_tags: ['Đại số', 'Giữa kỳ'],
      });
      assert.ok(patchSettingsReq);
      assert.equal(patchSettingsReq.data.school, 'Trường Trần Phú');
    } finally {
      await modal.unmount();
    }
  });

  it('Năm học sai định dạng (2026-2028) sẽ báo lỗi ngay tại trường và chặn submit', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      postCalls.push(config);
      return { status: 201, data: {}, headers: {}, config };
    };

    const modal = await mountModal();
    try {
      const print = modal.container.querySelector('.create-disclosure');
      assert.equal(print.getAttribute('aria-expanded'), 'false');
      await modal.changeTitle('Đề thử validation');
      const yearInput = modal.container.querySelectorAll('input').find((el) => el.getAttribute('placeholder') === '2026-2027');
      await act(async () => {
        Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(yearInput, '2026-2028');
        yearInput.dispatchEvent({ type: 'input', bubbles: true });
      });

      await modal.submitForm();
      assert.equal(postCalls.length, 0, 'Không được gửi POST /sessions khi validation lỗi');
      assert.equal(print.getAttribute('aria-expanded'), 'true');
      assert.match(modal.container.textContent, /Nhập hai năm liên tiếp/);
    } finally {
      await modal.unmount();
    }
  });

  it('Nếu PATCH /sessions/{id}/metadata lỗi sau khi tạo, vẫn hoàn tất onCreated và báo warning qua onWarning', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return { status: 404, data: {}, headers: {}, config };
      }
      if (config.url === '/sessions' && config.method === 'post') {
        return {
          status: 201,
          headers: {},
          config,
          data: {
            id: 'session-partial-warn',
            user_id: 'account-a',
            title: 'Đề tạo thành công nhưng lỗi patch',
            subject: 'Toán',
            grade: 12,
            status: 'draft',
            created_at: '2026-11-17T00:00:00Z',
            updated_at: '2026-11-17T00:00:00Z',
          },
        };
      }
      if (config.url === '/sessions/session-partial-warn/metadata' && config.method === 'patch') {
        const err = new Error('Server Error');
        err.response = { status: 500, data: {} };
        throw err;
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    let createdId = null;
    let warningMessage = '';
    const modal = await mountModal({
      onCreated: (id) => { createdId = id; },
      onWarning: (msg) => { warningMessage = msg; },
    });
    try {
      await modal.changeTitle('Đề tạo thành công nhưng lỗi patch');
      const schoolInput = modal.container.querySelectorAll('input').find((el) =>
        (el.getAttribute('placeholder') || '').includes('Lê Quý Đôn'),
      );
      await act(async () => {
        Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(schoolInput, 'Trường A');
        schoolInput.dispatchEvent({ type: 'input', bubbles: true });
      });

      await modal.submitForm();
      assert.equal(createdId, 'session-partial-warn');
      assert.match(warningMessage, /Đã tạo bộ đề nhưng chưa lưu được/);
    } finally {
      await modal.unmount();
    }
  });

  it('Loại bài kiểm tra dùng danh sách không đánh số học kỳ, chuẩn hóa dữ liệu cũ và cho phép Cuối kỳ + Học kỳ 2', async () => {
    const requests = [];
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      requests.push({
        method: config.method,
        url: config.url,
        data: config.data ? JSON.parse(config.data) : null,
      });
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            school: 'THPT Gia Định',
            subject: 'Toán',
            exam_type: 'Cuối học kỳ I',
            grade: 12,
            semester: 1,
            academic_year: '2026-2027',
            exam_date: null,
            duration_minutes: 90,
          },
        };
      }
      if (config.url === '/sessions' && config.method === 'post') {
        return {
          status: 201,
          headers: {},
          config,
          data: {
            id: 'session-unindexed-type',
            user_id: 'account-a',
            title: 'Đề cuối kỳ HK2',
            subject: 'Toán',
            grade: 12,
            status: 'draft',
            created_at: '2026-11-17T00:00:00Z',
            updated_at: '2026-11-17T00:00:00Z',
          },
        };
      }
      if (config.url === '/sessions/session-unindexed-type/metadata' && config.method === 'patch') {
        return { status: 200, headers: {}, config, data: {} };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    const modal = await mountModal();
    try {
      const datalist = modal.container.querySelector('[name="exam_type"]');
      assert.ok(datalist);
      const datalistOptions = Array.from(datalist.querySelectorAll('option')).map(
        (opt) => opt.getAttribute('value') ?? opt.value,
      );
      assert.equal(datalistOptions.includes('Giữa kỳ'), true);
      assert.equal(datalistOptions.includes('Cuối kỳ'), true);
      assert.equal(datalistOptions.some((val) => /\b(I|II)\b/.test(val)), false);

      const examTypeInput = modal.container.querySelector('[name="exam_type"]');
      assert.ok(examTypeInput);
      assert.equal(examTypeInput.options.find(o => o.value === 'Cuối kỳ')?.selected, true);

      await modal.changeTitle('Đề cuối kỳ HK2');
      const semesterSelect = modal.container.querySelector('[name="semester"]');
      await act(async () => {
        Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(semesterSelect, '2');
        semesterSelect.dispatchEvent({ type: 'change', bubbles: true });
      });

      await modal.submitForm();
      const patchMeta = requests.find((req) => req.url === '/sessions/session-unindexed-type/metadata');
      assert.ok(patchMeta);
      assert.equal(patchMeta.data.metadata.exam_type, 'Cuối kỳ');
      assert.equal(patchMeta.data.metadata.semester, 2);
    } finally {
      await modal.unmount();
    }
  });

  it('Tài khoản chưa có mặc định hiển thị callout dẫn tới Cài đặt tài khoản, summary Chưa có mặc định và làm nổi bật checkbox khi nhập lần đầu', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            school: null,
            subject: null,
            exam_type: null,
            grade: null,
            semester: null,
            academic_year: null,
            exam_date: null,
            duration_minutes: null,
          },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    let closeCount = 0;
    const modal = await mountModal({ onClose: () => { closeCount += 1; } });
    try {
      const printDisclosure = modal.container.querySelector('.create-disclosure');
      assert.equal(printDisclosure.getAttribute('aria-expanded'), 'false');
      assert.match(printDisclosure.textContent, /Chưa có mặc định/);

      const callout = modal.container.querySelector('[data-testid="create-modal-defaults-callout"]');
      assert.ok(callout, 'Phải hiển thị callout khi tài khoản chưa có thông tin in mặc định');
      assert.match(callout.textContent, /Chưa có thông tin in mặc định/);

      const settingsLink = callout.querySelector('a[href="/settings"]');
      assert.ok(settingsLink, 'Callout phải có liên kết tới /settings');
      assert.match(settingsLink.textContent, /Cài đặt tài khoản/);

      await act(async () => {
        printDisclosure.dispatchEvent({ type: 'click', bubbles: true });
      });
      assert.equal(printDisclosure.getAttribute('aria-expanded'), 'true');

      const saveRowBefore = modal.container.querySelector('.create-modal-checkbox-row');
      const saveCheckbox = saveRowBefore.querySelector('input[type="checkbox"]');
      assert.equal(saveCheckbox.checked, false);
      assert.equal(saveRowBefore.getAttribute('data-highlighted'), null);

      const schoolInput = modal.container.querySelectorAll('input').find((el) =>
        (el.getAttribute('placeholder') || '').includes('Lê Quý Đôn'),
      );
      await act(async () => {
        Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(schoolInput, 'THPT Nguyễn Du');
        schoolInput.dispatchEvent({ type: 'input', bubbles: true });
      });

      const saveRowAfter = modal.container.querySelector('.create-modal-checkbox-row');
      assert.equal(saveRowAfter.getAttribute('data-highlighted'), 'true');
      assert.equal(saveCheckbox.checked, false);
      assert.match(saveRowAfter.textContent, /Chọn để lưu cho các lần tạo đề sau/);

      await act(async () => {
        settingsLink.dispatchEvent({ type: 'click', bubbles: true, preventDefault() {} });
      });
      assert.equal(closeCount, 1);
    } finally {
      await modal.unmount();
    }
  });

  it('Tài khoản đã có mặc định giữ nguyên thông báo đã điền sẵn và không hiện callout chưa có mặc định', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url === '/exam-bank') return { status: 200, data: { page: 1, page_size: 100, total: 0, items: [] }, headers: {}, config };
      if (config.url === '/users/me/settings' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            school: 'THPT Lê Hồng Phong',
            subject: 'Toán',
            exam_type: 'Giữa kỳ',
            grade: 12,
            semester: 1,
            academic_year: '2026-2027',
            exam_date: null,
            duration_minutes: 90,
          },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    const modal = await mountModal();
    try {
      assert.equal(modal.container.querySelector('[data-testid="create-modal-defaults-callout"]'), null);
      const printDisclosure = modal.container.querySelector('.create-disclosure');
      assert.match(printDisclosure.textContent, /Đã có thông tin/);
      assert.match(modal.container.textContent, /Đã điền sẵn thông tin từ Cài đặt tài khoản\./);
    } finally {
      await modal.unmount();
    }
  });
});
