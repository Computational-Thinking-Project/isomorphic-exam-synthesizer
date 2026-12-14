import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { attachS04TestRoot } from '../../test-support/s04DialogHarness.js';

ensureDomEnvironment();

register('../../test-loader.mjs', import.meta.url);
const { default: Stage2ConfigCard } = await import('./Stage2ConfigCard.jsx');
const { normalizeVersions, configSummary } = await import('./s04ConfigModel.js');

const sampleSession = {
  id: 'test-session-001',
  title: 'De_on_tap_Dai_so.docx',
  subject: 'Toán',
  grade: 10,
  status: 'blueprinted',
  source_questions: [
    { id: 'q1', question_no: 1, question_text: 'Câu 1' },
    { id: 'q2', question_no: 2, question_text: 'Câu 2' },
    { id: 'q3', question_no: 3, question_text: 'Câu 3' },
    { id: 'q4', question_no: 4, question_text: 'Câu 4' },
    { id: 'q5', question_no: 5, question_text: 'Câu 5' },
  ],
  blueprint_summary: {
    is_ready: true,
    total_questions: 5,
    supported_modes: [
      {
        id: 'parameter_variation',
        label: 'Thay đổi số liệu / tham số',
        question_count: 5,
        is_available: true,
      },
    ],
  },
};

function renderCard(props) {
  const container = document.createElement('div');
  const detach = attachS04TestRoot(container);
  const root = createRoot(container);

  return {
    container,
    async render(nextProps = props) {
      await act(async () => {
        root.render(React.createElement(Stage2ConfigCard, nextProps));
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
        detach();
      });
    },
  };
}

function getRadios(container) {
  return Array.from(container.querySelectorAll('input')).filter(
    (input) =>
      (input.type || input.getAttribute?.('type')) === 'radio' &&
      (input.name || input.getAttribute?.('name')) === 's04-versions'
  );
}

function getRadioByValue(container, value) {
  return getRadios(container).find(
    (input) => String(input.value ?? input.getAttribute?.('value')) === String(value)
  );
}

function getCheckedRadio(container) {
  return getRadios(container).find((input) => Boolean(input.checked));
}

test('Stage2ConfigCard hiển thị đúng Stepper S04 4 bước đồng bộ Stage1, header Xem đề gốc, #config-heading và badge đơn giản', async () => {
  const harness = renderCard({ session: sampleSession });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Xem đề gốc'), 'Phải có nút Xem đề gốc');
  assert.ok(text.includes('Nhập đề gốc'), 'Phải có bước 01 Nhập đề gốc');
  assert.ok(text.includes('02'), 'Phải có số 02 ở bước Cấu hình và sinh đề');
  assert.ok(text.includes('Cấu hình và sinh đề'), 'Phải có bước 02 Cấu hình và sinh đề');
  assert.ok(text.includes('03'), 'Phải có số 03 ở bước Kiểm duyệt');
  assert.ok(text.includes('Kiểm duyệt'), 'Phải có bước 03 Kiểm duyệt');
  assert.equal(text.includes('Duyệt & xuất PDF'), false);
  assert.equal(text.includes('câu đã xác nhận'), false);

  const stepperItems = [...harness.container.querySelectorAll('.exam-flow-step')];
  assert.equal(stepperItems.length, 4);
  assert.equal(stepperItems[0].getAttribute('aria-current'), null);
  assert.equal(stepperItems[1].getAttribute('aria-current'), 'step');
  assert.equal(stepperItems[2].getAttribute('aria-current'), null);
  assert.equal(stepperItems[3].getAttribute('aria-current'), null);
  assert.ok(stepperItems[0].querySelector('.exam-flow-check'));
  assert.equal(stepperItems[1].querySelector('.exam-flow-pill-num')?.textContent, '02');

  const sourcePill = harness.container.querySelector('.s04-source-pill');
  assert.ok(sourcePill);
  assert.equal(sourcePill.querySelector('.s04-source-count'), null);
  const sourceName = sourcePill.querySelector('.s04-source-name');
  assert.equal(sourceName.textContent.trim(), 'De_on_tap_Dai_so.docx');
  assert.equal(sourceName.getAttribute('title'), 'De_on_tap_Dai_so.docx');

  assert.ok(text.includes('5 câu gốc'), 'Workload bar vẫn hiển thị đúng 5 câu gốc');

  const heading = harness.container.querySelector('#config-heading');
  assert.ok(heading, 'Phải có #config-heading');
  assert.equal(heading.textContent.trim(), 'Cấu hình mã đề');
  assert.equal(text.includes('\u00b7'), false, 'UI S04 tuyệt đối không dùng ký tự U+00B7');

  await harness.unmount();
});

test('Stage2ConfigCard hỗ trợ Home/End, cập nhật workload và không hiện ghi chú khi chọn 4 mã', async () => {
  const harness = renderCard({ session: sampleSession });
  await harness.render();

  const radios = getRadios(harness.container);
  assert.equal(radios.length, 4, 'Phải có đúng 4 radio cards 1..4');
  assert.equal(getCheckedRadio(harness.container)?.value, '2', 'Mặc định ban đầu là 2 mã đề');

  const tile = harness.container.querySelector('.s04-range');
  assert.ok(tile, 'Hiện dải mã đã chọn');
  assert.ok(tile.textContent.includes('02'));
  assert.ok(tile.textContent.includes('Mã 101 – 102'));

  const workload = harness.container.querySelector('.s04-workload');
  assert.ok(workload, 'Phải có tổng số câu');
  assert.ok(workload.textContent.includes('2 mã đề, mỗi mã 5 câu'));
  assert.ok(workload.textContent.includes('10 biến thể'));
  assert.equal(/giây|ETA/i.test(workload.textContent), false, 'Không hiển thị ETA giây giả');

  // Chọn 4 bằng click + Home/End keyboard jump
  await act(async () => {
    getRadioByValue(harness.container, 4).click();
  });
  assert.equal(getCheckedRadio(harness.container)?.value, '4');
  assert.doesNotMatch(harness.container.textContent, /Đã chọn mức tối đa/);
  assert.ok(workload.textContent.includes('20 biến thể'));
  assert.ok(tile.textContent.includes('04'));
  assert.ok(tile.textContent.includes('Mã 101 – 104'));

  const quickSelect = harness.container.querySelector('.s04-quick-select');
  await act(async () => {
    quickSelect.dispatchEvent({ type: 'keydown', key: 'Home', bubbles: true, preventDefault() {} });
  });
  assert.equal(getCheckedRadio(harness.container)?.value, '1', 'Phím Home phải nhảy về 1 mã đề');

  await act(async () => {
    quickSelect.dispatchEvent({ type: 'keydown', key: 'End', bubbles: true, preventDefault() {} });
  });
  assert.equal(getCheckedRadio(harness.container)?.value, '4', 'Phím End phải nhảy về 4 mã đề');

  await harness.unmount();
});

test('Stage2ConfigCard hiển thị đúng 1 checkbox shuffle_questions (mặc định OFF), không có shuffle_options hay variation mode selector', async () => {
  const harness = renderCard({ session: sampleSession });
  await harness.render();

  const shuffleQuestionsCheckbox = harness.container.querySelector('[data-testid="s04-shuffle-questions"]');
  assert.ok(shuffleQuestionsCheckbox, 'Phải có tùy chọn xáo trộn thứ tự câu hỏi tại S04');
  assert.equal(shuffleQuestionsCheckbox.checked, false, 'Mặc định tắt xáo trộn câu hỏi');
  assert.equal(harness.container.querySelector('#shuffle-options-checkbox'), null);
  assert.equal(
    Array.from(harness.container.querySelectorAll('input')).filter(
      (i) => (i.type || i.getAttribute?.('type')) === 'checkbox'
    ).length,
    1
  );
  assert.equal(harness.container.querySelectorAll('[id^="mode-badge-"]').length, 0);

  await harness.unmount();
});

test('Stage2ConfigCard gửi đúng payload chuẩn: n_versions, active_variation_modes: [], ordering_preferences', async () => {
  let submittedPayload = null;
  const harness = renderCard({
    session: sampleSession,
    onSubmit: async (payload) => {
      submittedPayload = payload;
    },
  });
  await harness.render();

  await act(async () => {
    getRadioByValue(harness.container, 3).click();
  });

  const form = harness.container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });

  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  assert.ok(confirmBtn, 'Phải mở modal xác nhận và có nút Bắt đầu sinh đề');
  await act(async () => {
    confirmBtn.click();
  });

  assert.ok(submittedPayload, 'Form phải submit thành công sau khi xác nhận');
  assert.equal(submittedPayload.n_versions, 3);
  assert.deepEqual(submittedPayload.active_variation_modes, [], 'Gửi mảng rỗng active_variation_modes');
  assert.deepEqual(submittedPayload.ordering_preferences, {
    shuffle_questions: false,
    shuffle_options: false,
  });

  await harness.unmount();
});

test('Stage2ConfigCard hiển thị thông báo chỉ đọc khi phiên cũ có shuffle_options = true và bảo toàn trong payload', async () => {
  let submittedPayload = null;
  const harness = renderCard({
    session: sampleSession,
    initialConfig: {
      n_versions: 2,
      ordering_preferences: {
        shuffle_questions: true,
        shuffle_options: true,
      },
    },
    onSubmit: async (payload) => {
      submittedPayload = payload;
    },
  });
  await harness.render();

  const readonlyNotice = Array.from(harness.container.querySelectorAll('.s04-notice')).find((el) =>
    String(el.className || el.getAttribute?.('class') || '').includes('is-readonly')
  );
  assert.ok(readonlyNotice, 'Phải có thông báo chỉ đọc khi phiên cũ bật shuffle_options');
  assert.equal(harness.container.querySelector('#shuffle-options-checkbox'), null);
  assert.equal(harness.container.querySelector('[data-testid="s04-shuffle-questions"]').checked, true);

  const form = harness.container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });

  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  assert.ok(confirmBtn, 'Phải mở modal xác nhận');
  await act(async () => {
    confirmBtn.click();
  });

  assert.ok(submittedPayload);
  assert.equal(submittedPayload.ordering_preferences.shuffle_questions, true);
  assert.equal(submittedPayload.ordering_preferences.shuffle_options, true);

  await harness.unmount();
});

test('s04ConfigModel chuẩn hóa khoảng [1, 4] và Stage2ConfigCard hỗ trợ fallback initialNumVersions từ Cài đặt cá nhân', async () => {
  assert.equal(normalizeVersions(undefined), 2);
  assert.equal(normalizeVersions(0), 1);
  assert.equal(normalizeVersions(9), 4);
  assert.deepEqual(configSummary(3, 5), {
    n: 3,
    questions: 5,
    codes: [101, 102, 103],
    total: 15,
    range: 'Mã 101 – 103',
  });

  const harness = renderCard({
    session: sampleSession,
    initialNumVersions: 4,
  });
  await harness.render();

  assert.equal(getCheckedRadio(harness.container)?.value, '4', 'Ưu tiên lấy initialNumVersions = 4');

  await harness.unmount();
});

test('Stage2ConfigCard cho phép chỉnh nháp nhưng khóa submit khi Blueprint chưa sẵn sàng', async () => {
  let returned = false;
  const sessionUnready = {
    ...sampleSession,
    blueprint_summary: {
      is_ready: false,
      total_questions: 5,
    },
  };

  const harness = renderCard({
    session: sessionUnready,
    onReturnToStage1: () => {
      returned = true;
    },
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Đang phân tích đề'));

  const fieldset = harness.container.querySelector('fieldset');
  assert.ok(fieldset && fieldset.getAttribute('disabled') === null);
  const shuffleQuestionsCheckbox = harness.container.querySelector('[data-testid="s04-shuffle-questions"]');
  assert.ok(shuffleQuestionsCheckbox && shuffleQuestionsCheckbox.getAttribute('disabled') === null);

  const submitBtn = harness.container.querySelector('button[type="submit"]');
  assert.equal(submitBtn.getAttribute('disabled') !== null, true);

  const returnBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Xem đề gốc')
  );
  assert.ok(returnBtn, 'Phải có nút Xem đề gốc');
  assert.equal(returnBtn.getAttribute('disabled'), null);
  await act(async () => {
    returnBtn.click();
  });
  assert.equal(returned, true);

  await harness.unmount();
});

test('F108-06: Mở modal gọi onOpenConfirmModal, bấm Quay lại hoặc Escape/backdrop đóng modal mà không submit', async () => {
  let submitted = false;
  let settleCalls = 0;
  const harness = renderCard({
    session: sampleSession,
    onOpenConfirmModal: () => {
      settleCalls++;
    },
    onSubmit: async () => {
      submitted = true;
    },
  });
  await harness.render();

  const form = harness.container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });

  assert.equal(settleCalls, 1, 'Phải gọi onOpenConfirmModal để settle motion trước khi mở modal');
  const modal = document.body.querySelector('.flow-modal');
  assert.ok(modal, 'Modal xác nhận phải xuất hiện');
  assert.equal(submitted, false, 'Chưa được gọi onSubmit khi chưa xác nhận trong modal');

  const cancelBtn = Array.from(modal.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Quay lại')
  );
  assert.ok(cancelBtn, 'Phải có nút Quay lại');
  await act(async () => {
    cancelBtn.click();
  });

  assert.equal(document.body.querySelector('.flow-modal'), null, 'Modal phải đóng sau khi bấm Quay lại');
  assert.equal(submitted, false, 'onSubmit tuyệt đối không được gọi');

  // Mở lại rồi nhấn Escape
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });
  assert.ok(document.body.querySelector('.flow-modal'));
  await act(async () => {
    document.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {} });
  });
  assert.equal(document.body.querySelector('.flow-modal'), null, 'Nhấn Escape phải đóng modal');
  assert.equal(submitted, false);

  await harness.unmount();
});

test('F108-06: Bấm submit/confirm chống double-submit và hiển thị lỗi khi onSubmit reject', async () => {
  let submitCount = 0;
  const harness = renderCard({
    session: sampleSession,
    isSubmitting: false,
    onSubmit: async () => {
      submitCount++;
      throw new Error('Máy chủ tạm bận');
    },
  });
  await harness.render();

  const form = harness.container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });

  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  assert.ok(confirmBtn, 'Phải có nút Bắt đầu sinh đề trong modal');

  await act(async () => {
    confirmBtn.click();
    confirmBtn.click();
  });
  assert.equal(submitCount, 1, 'Chống double-submit: chỉ gọi onSubmit đúng 1 lần');
  assert.equal(document.body.querySelector('.flow-modal'), null, 'Modal đóng lại khi submit để lộ lỗi');
  assert.ok(harness.container.querySelector('[role="alert"]')?.textContent.includes('Máy chủ tạm bận'));

  await harness.render({
    session: sampleSession,
    isSubmitting: true,
    onSubmit: async () => {
      submitCount++;
    },
  });

  const mainSubmitBtn = harness.container.querySelector('button[type="submit"]');
  assert.equal(mainSubmitBtn.getAttribute('disabled') !== null, true, 'Nút submit chính bị khóa khi đang submit');

  await harness.unmount();
});

async function submitCard(harness, versions) {
  const radio = getRadioByValue(harness.container, versions);
  assert.ok(radio, `Phải tìm thấy lựa chọn ${versions} mã đề`);
  await act(async () => {
    radio.click();
  });
  const form = harness.container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });
  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  assert.ok(confirmBtn, 'Phải mở modal xác nhận');
  await act(async () => {
    confirmBtn.click();
  });
}

test('Bội Anh F128-03: portal makes the real root inert and restores focus and scroll on close/unmount', async () => {
  const harness = renderCard({ session: sampleSession });
  try {
    await harness.render();
    const trigger = harness.container.querySelector('button[type="submit"]');
    trigger.focus();
    document.body.style.overflow = 'auto';
    const open = () => act(async () => harness.container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true }));
    await open();
    let modal = document.body.querySelector('.flow-modal');
    assert.ok(modal);
    assert.equal(harness.container.contains(modal), false);
    assert.equal(harness.container.inert, true);
    assert.equal(document.body.style.overflow, 'hidden');
    const [cancel, confirm] = modal.querySelectorAll('button');
    assert.equal(document.activeElement, cancel);
    await act(async () => document.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: true, preventDefault() {} }));
    assert.equal(document.activeElement, confirm);
    await act(async () => document.dispatchEvent({ type: 'keydown', key: 'Tab', preventDefault() {} }));
    assert.equal(document.activeElement, cancel);
    await act(async () => document.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {} }));
    assert.equal(document.body.querySelector('.flow-modal'), null);
    assert.equal(harness.container.inert, false);
    assert.equal(document.body.style.overflow, 'auto');
    assert.equal(document.activeElement, trigger);
    await open();
    modal = document.body.querySelector('.flow-modal');
    await act(async () => modal.parentElement.click());
    assert.equal(document.body.querySelector('.flow-modal'), null);
    await open();
  } finally { await harness.unmount(); }
  assert.equal(document.body.querySelector('.flow-modal'), null);
  assert.equal(harness.container.inert, false);
  assert.equal(document.body.style.overflow, 'auto');
});

for (const generationMode of ['ai_generation', 'shuffle_only']) {
  for (const n of [1, 4]) {
    test(`PR128 copy: ${generationMode}, N=${n} names workload without redundant replacement warning`, async () => {
      const harness = renderCard({ session: { ...sampleSession, status: 'generated' },
        initialConfig: { generation_mode: generationMode, n_versions: n } });
      try {
        await harness.render();
        assert.equal(harness.container.querySelector('.s04-back'), null);
        assert.equal(harness.container.querySelector('.s04-footer').querySelectorAll('button').length, 1);
        const workload = harness.container.querySelector('.s04-workload').textContent;
        if (generationMode === 'shuffle_only') {
          assert.match(workload, /câu trong các bản sao/);
          assert.doesNotMatch(workload, /biến thể|sinh tự động/);
          assert.match(harness.container.querySelector('#generation-mode-hint').textContent, /chỉ đổi thứ tự câu hỏi/);
        } else assert.match(workload, /biến thể/);
        await act(async () => harness.container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true }));
        const modal = document.body.querySelector('.flow-modal');
        assert.doesNotMatch(modal.textContent, /Tạo lượt mới sẽ thay bản nháp/);
        if (generationMode === 'shuffle_only') {
          assert.match(modal.querySelector('.button-primary').textContent, /Tạo bản sao/);
          assert.doesNotMatch(modal.textContent, /sinh đề|câu biến thể/);
        }
      } finally { await harness.unmount(); }
    });
  }
}

function modeRadio(harness, mode) {
  return harness.container.querySelector(`[data-generation-mode=${mode}]`);
}

function chooseMode(harness, mode) {
  // The shared DOM harness only toggles checkboxes on click; drive the radio the same way.
  const radio = modeRadio(harness, mode);
  const propsKey = Object.keys(radio).find((key) => key.startsWith('__reactProps'));
  radio[propsKey].onChange({ target: radio, currentTarget: radio });
}

test('EXT-02: mặc định Sinh đề tương tự và gửi generation_mode ai_generation', async () => {
  let submittedPayload = null;
  const harness = renderCard({ session: sampleSession, onSubmit: async (payload) => { submittedPayload = payload; } });
  await harness.render();
  assert.match(harness.container.textContent, /Sinh đề tương tự/);
  assert.match(harness.container.textContent, /Chỉ xáo trộn/);
  assert.equal(modeRadio(harness, 'ai_generation').checked, true);
  await submitCard(harness, 2);
  assert.equal(submittedPayload.generation_mode, 'ai_generation');
  assert.deepEqual(submittedPayload.active_variation_modes, []);
  await harness.unmount();
});

test('BUG-10: Chỉ xáo trộn forces question shuffle in payload and hides ordering controls', async () => {
  let submittedPayload = null;
  const harness = renderCard({ session: sampleSession, onSubmit: async (payload) => { submittedPayload = payload; } });
  await harness.render();
  assert.equal(harness.container.querySelector('[data-identical-versions-warning]'), null);
  await act(async () => {
    chooseMode(harness, 'shuffle_only');
  });
  assert.equal(modeRadio(harness, 'shuffle_only').checked, true);
  assert.equal(harness.container.querySelector('[data-identical-versions-warning]'), null);
  assert.equal(harness.container.querySelector('[data-testid="s04-shuffle-questions"]'), null);
  assert.match(harness.container.textContent, /Giữ nguyên nội dung/);
  await submitCard(harness, 3);
  assert.equal(submittedPayload.generation_mode, 'shuffle_only');
  assert.equal(submittedPayload.ordering_preferences.shuffle_questions, true);
  assert.deepEqual(submittedPayload.active_variation_modes, [], 'Không suy chế độ từ mảng biến thể');
  await harness.unmount();
});

test('EXT-02: không cảnh báo khi N=1 hoặc đã bật xáo trộn, và khôi phục chế độ đã lưu', async () => {
  const single = renderCard({ session: sampleSession, initialConfig: { n_versions: 1, generation_mode: 'shuffle_only' } });
  await single.render();
  assert.equal(modeRadio(single, 'shuffle_only').checked, true, 'Phải khôi phục chế độ đã lưu');
  assert.equal(single.container.querySelector('[data-identical-versions-warning]'), null);
  await single.unmount();

  const shuffled = renderCard({
    session: sampleSession,
    initialConfig: {
      n_versions: 3,
      generation_mode: 'shuffle_only',
      ordering_preferences: { shuffle_questions: true, shuffle_options: false },
    },
  });
  await shuffled.render();
  assert.equal(shuffled.container.querySelector('[data-identical-versions-warning]'), null);
  await shuffled.unmount();

  let toggleSubmitted = null;
  const toggled = renderCard({
    session: sampleSession,
    onSubmit: async (payload) => { toggleSubmitted = payload; },
  });
  await toggled.render();
  await act(async () => {
    chooseMode(toggled, 'shuffle_only');
  });
  assert.equal(toggled.container.querySelector('[data-testid="s04-shuffle-questions"]'), null);
  await act(async () => chooseMode(toggled, 'ai_generation'));
  assert.equal(toggled.container.querySelector('[data-testid="s04-shuffle-questions"]').checked, false);
  await act(async () => chooseMode(toggled, 'shuffle_only'));
  await act(async () => {
    toggled.container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
  });
  const modal = document.body.querySelector('.flow-modal');
  assert.match(modal.textContent, /Xáo trộn giữa các mã đề/);
  await act(async () => {
    modal.querySelector('.button-primary').click();
  });
  assert.deepEqual(toggleSubmitted.ordering_preferences, {
    shuffle_questions: true,
    shuffle_options: false,
  });
  await toggled.unmount();

  const unknown = renderCard({ session: sampleSession, initialConfig: { n_versions: 2, generation_mode: 'bogus' } });
  await unknown.render();
  assert.equal(modeRadio(unknown, 'ai_generation').checked, true, 'Giá trị lạ quay về ai_generation');
  await unknown.unmount();
});


test('C1: nút Xem đề gốc (.s04-header-back) gọi callback khi cho phép và khóa khi đang submit hoặc thiếu handler', async () => {
  let backCalls = 0;
  const enabled = renderCard({
    session: sampleSession,
    onReturnToStage1: () => {
      backCalls += 1;
    },
  });
  await enabled.render();
  const enabledBtn = enabled.container.querySelector('.s04-header-back');
  assert.ok(enabledBtn, 'Phải có nút .s04-header-back');
  assert.equal(enabledBtn.getAttribute('disabled'), null);
  await act(async () => {
    enabledBtn.click();
  });
  assert.equal(backCalls, 1);
  await enabled.unmount();

  let submittingCalls = 0;
  const submitting = renderCard({
    session: sampleSession,
    isSubmitting: true,
    onReturnToStage1: () => {
      submittingCalls += 1;
    },
  });
  await submitting.render();
  const submittingBtn = submitting.container.querySelector('.s04-header-back');
  assert.ok(submittingBtn);
  assert.notEqual(submittingBtn.getAttribute('disabled'), null);
  await act(async () => {
    submittingBtn.click();
  });
  assert.equal(submittingCalls, 0);
  await submitting.unmount();

  const missingHandler = renderCard({ session: sampleSession });
  await missingHandler.render();
  const missingBtn = missingHandler.container.querySelector('.s04-header-back');
  assert.ok(missingBtn);
  assert.notEqual(missingBtn.getAttribute('disabled'), null);
  await missingHandler.unmount();
});

test('S04FolioDeskPreview hiển thị cùng .s04-tray, hiện đúng mã và cập nhật theo số mã + chế độ', async () => {
  const activeSheetCount = (root) => Array.from(root.querySelectorAll('.s04-folio-sheet'))
    .filter((el) => (el.attributes?.class || '').split(/\s+/).includes('is-active'))
    .length;

  const harness = renderCard({
    session: sampleSession,
    initialNumVersions: 2,
  });
  await harness.render();

  const desk = harness.container.querySelector('.s04-desk-preview');
  const tray = harness.container.querySelector('.s04-tray');
  assert.ok(desk, 'Phải render .s04-desk-preview bên cạnh .s04-tray');
  assert.ok(tray, 'Phải render .s04-tray');
  assert.match(desk.textContent, /Mã 101.*Mã 102/);
  assert.doesNotMatch(desk.textContent, /Mã 103/);
  assert.equal(desk.querySelector('.s04-handoff-stamp'), null, 'Không hiển thị con dấu khi ở trạng thái nghỉ');
  assert.equal(desk.getAttribute('data-folio-versions'), '2');
  assert.equal(desk.getAttribute('data-folio-mode'), 'ai_generation');
  assert.equal(activeSheetCount(desk), 2);

  const radio4 = Array.from(harness.container.querySelectorAll('input[name="s04-versions"]'))
    .find((input) => input.value === '4');
  assert.ok(radio4);
  await act(async () => {
    radio4.click();
  });
  assert.equal(desk.getAttribute('data-folio-versions'), '4');
  assert.equal(activeSheetCount(desk), 4);

  await act(async () => {
    chooseMode(harness, 'shuffle_only');
  });
  assert.equal(desk.getAttribute('data-folio-mode'), 'shuffle_only');
  assert.match(desk.textContent, /Mã 104/);

  const radio1 = Array.from(harness.container.querySelectorAll('input[name="s04-versions"]'))
    .find((input) => input.value === '1');
  await act(async () => {
    radio1.click();
  });
  assert.equal(desk.getAttribute('data-folio-versions'), '1');
  assert.equal(activeSheetCount(desk), 1);

  await harness.render({
    session: sampleSession,
    initialNumVersions: 3,
    handoffStamping: true,
  });
  assert.ok(desk.querySelector('.s04-handoff-stamp'), 'Phải mount con dấu khi handoffStamping=true');
  assert.equal(desk.querySelectorAll('.s04-sheet-approved-seal').length, 4);
  assert.doesNotMatch(desk.textContent, /Mã 102/);

  await harness.unmount();
});

test('S04 phân tách chọn chế độ bằng dấu kiểm và chỉ mở CTA chính khi Blueprint sẵn sàng', async () => {
  const waitingSession = {
    ...sampleSession,
    blueprint_summary: { is_ready: false, total_questions: 5 },
  };
  const harness = renderCard({
    session: waitingSession,
    preparation: {
      canonicalStatus: 'running',
      canonicalProgress: { completed: 2, total: 5 },
    },
  });
  await harness.render();

  const modeOptions = Array.from(harness.container.querySelectorAll('.s04-mode-option'));
  assert.equal(modeOptions.length, 2);
  for (const option of modeOptions) {
    const checkBadge = option.querySelector('.s04-mode-check');
    assert.ok(checkBadge, 'Mỗi lựa chọn chế độ phải có .s04-mode-check hỗ trợ nhận biết không chỉ bằng màu');
    assert.equal(checkBadge.getAttribute('aria-hidden'), 'true');
  }

  const prep = harness.container.querySelector('.s04-preparation');
  const submitBtn = harness.container.querySelector('.s04-primary');
  assert.equal(prep.getAttribute('data-state'), 'waiting');
  assert.notEqual(submitBtn.getAttribute('disabled'), null);
  assert.equal(submitBtn.getAttribute('aria-describedby'), 's04-wait-hint');

  await harness.render({
    session: sampleSession,
    preparation: {
      canonicalStatus: 'ready',
      canonicalProgress: { completed: 5, total: 5 },
    },
  });

  assert.equal(prep.getAttribute('data-state'), 'ready');
  assert.equal(submitBtn.getAttribute('disabled'), null);

  await harness.unmount();
});
