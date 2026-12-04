import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
document.oninput = null;
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Route, Routes } = await import('react-router-dom');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { api } = await import('../../services/api.js');
const { default: SessionExportPage } = await import('./SessionExportPage.jsx');
const { DEFAULT_EXPORT_CONFIG } = await import('./exportController.js');

function findButtons(root, text) {
  const buttons = [];
  const walk = (node) => {
    if (!node) return;
    if (node.nodeName === 'BUTTON' && node.textContent.includes(text)) {
      buttons.push(node);
    }
    if (Array.isArray(node.childNodes)) {
      node.childNodes.forEach(walk);
    }
  };
  walk(root);
  return buttons;
}

async function mountExportPage(props, initialPath = '/session/s1/export') {
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      React.createElement(
        MemoryRouter,
        { initialEntries: [initialPath] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/session/:sessionId/export',
            element: React.createElement(SessionExportPage, {
              privateExportEnabled: true,
              configuredExportEnabled: true,
              omrExportEnabled: true,
              ...props,
            }),
          }),
          React.createElement(Route, {
            path: '/dashboard',
            element: React.createElement('div', null, 'Dashboard'),
          }),
        ),
      ),
    );
  });
  await act(async () => {
    await Promise.resolve();
  });

  return {
    container,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

beforeEach(() => {
  window.sessionStorage?.clear();
  window.localStorage?.clear();
  useAuthStore.getState().setSession({ user: { id: 'account-a' }, access_token: 'token-a' });
  useAuthStore.getState().setProfile(
    { id: 'account-a', email: 'teacher@example.test' },
    useAuthStore.getState().sessionVersion,
  );
  auth.getSession = async () => ({
    data: { session: useAuthStore.getState().session },
    error: null,
  });
});

test('SessionExportPage hiển thị trạng thái unwired khi chưa truyền Q10 API adapters', async () => {
  const view = await mountExportPage({
    loadSession: async (id) => ({
      id,
      title: 'Đề Đại số 12',
      subject: 'Toán',
      grade: 12,
      status: 'approved',
    }),
    getStatus: null,
    triggerExport: null,
    issueDownloadUrl: null,
  });

  assert.match(view.container.textContent, /Đề Đại số 12/);
  assert.match(view.container.textContent, /chưa được nối vào giao diện/);
  assert.match(view.container.textContent, /Thư viện đề/);
  await view.unmount();
});

test('SessionExportPage chặn phiên chưa approved/exported', async () => {
  const view = await mountExportPage({
    loadSession: async (id) => ({
      id,
      title: 'Đề đang soạn',
      subject: 'Toán',
      grade: 12,
      status: 'reviewed',
    }),
    getStatus: async () => {
      throw new Error('Must not call getStatus');
    },
  });

  assert.match(view.container.textContent, /Phiên chưa ở trạng thái đã duyệt cuối/);
  await view.unmount();
});

test('SessionExportPage khóa Export và OMR khi thiếu feature flags', async () => {
  const view = await mountExportPage({
    privateExportEnabled: undefined,
    configuredExportEnabled: undefined,
    omrExportEnabled: undefined,
    loadSession: async () => ({ id: 's1', status: 'approved' }),
    getStatus: async () => assert.fail('Private Export is disabled'),
  });
  assert.match(view.container.textContent, /Tính năng xuất đề đang tắt/);
  assert.equal(view.container.querySelector('[data-testid="purpose-omr"]'), null);
  await view.unmount();
});

test('SessionExportPage: giao diện mặc định Preview-First chọn mã 101 (hoặc fallback mã đầu tiên), không dropdown mã đề ở màn chính và thu gọn Tùy chỉnh', async () => {
  const viewDefault = await mountExportPage({
    loadSession: async () => ({
      id: 's-rep-101',
      title: 'Đề kiểm tra Giữa kỳ 1',
      school: null,
      subject: '',
      grade: null,
      question_count: 15,
      status: 'approved',
      public_version_codes: ['102', '101', '103'],
    }),
    getStatus: async () => ({ status: 'idle' }),
  });

  await act(async () => {
    await Promise.resolve();
  });

  assert.match(viewDefault.container.textContent, /Xem trước bản PDF đại diện · Mã đề 101/);
  assert.equal(viewDefault.container.querySelector('select'), null, 'Không có dropdown chọn mã đề ở màn mặc định');
  assert.ok(!viewDefault.container.textContent.includes('Chưa ghi'));
  assert.ok(!viewDefault.container.textContent.includes('null'));
  assert.equal(viewDefault.container.querySelector('[data-testid="preset-select-all"]'), null, 'Khối Tùy chỉnh mặc định đóng gọn');
  assert.equal(viewDefault.container.querySelector('[data-testid="download-answer-key-csv"]'), null, 'Tải định dạng khác mặc định đóng gọn');
  await viewDefault.unmount();

  // Fallback sang mã công khai đầu tiên nếu lượt không có mã 101
  const viewFallback = await mountExportPage({
    loadSession: async () => ({
      id: 's-rep-205',
      title: 'Đề kiểm tra Cuối kỳ',
      question_count: 12,
      status: 'approved',
      public_version_codes: ['205', '206'],
    }),
    getStatus: async () => ({ status: 'idle' }),
  });

  await act(async () => {
    await Promise.resolve();
  });

  assert.match(viewFallback.container.textContent, /Xem trước bản PDF đại diện · Mã đề 205/);
  assert.match(viewFallback.container.textContent, /MÃ ĐỀ THI: 205/);
  await viewFallback.unmount();
});

test('SessionExportPage cho phép tạo gói ZIP và tải xuống khi đã nối adapter', async () => {
  let statusCalls = 0;
  let exportCalls = 0;
  let downloadCalls = 0;
  const opened = [];

  const view = await mountExportPage({
    loadSession: async (id) => ({
      id,
      title: 'Đề HK1',
      subject: 'Toán',
      grade: 12,
      status: 'approved',
    }),
    getStatus: async () => {
      statusCalls += 1;
      return { status: 'idle' };
    },
    triggerExport: async (id) => {
      exportCalls += 1;
      return { status: 'ready', filename: `exam_bundle_${id}.zip` };
    },
    issueDownloadUrl: async (id) => {
      downloadCalls += 1;
      return {
        url: `https://storage.example.test/${id}.zip`,
        expires_in: 3600,
        filename: `exam_bundle_${id}.zip`,
      };
    },
    openDownload: (url, filename) => opened.push({ url, filename }),
  });

  assert.equal(statusCalls, 1);
  assert.equal(exportCalls, 0);

  const exportBtn = view.container.querySelector('[data-testid="primary-export-btn"]');
  assert.ok(exportBtn);

  await act(async () => {
    exportBtn.click();
    await Promise.resolve();
  });

  assert.equal(exportCalls, 1);
  assert.match(view.container.textContent, /exam_bundle_s1\.zip/);

  const downloadBtn = findButtons(view.container, 'Tải gói ZIP')[0];
  assert.ok(downloadBtn);

  await act(async () => {
    downloadBtn.click();
    await Promise.resolve();
  });

  assert.equal(downloadCalls, 1);
  assert.deepEqual(opened, [{
    url: 'https://storage.example.test/s1.zip',
    filename: 'exam_bundle_s1.zip',
  }]);

  await view.unmount();
});

test('SessionExportPage chạy trọn luồng qua exportService mặc định với api adapter Q10', async () => {
  const requests = [];
  const opened = [];
  api.defaults.adapter = async (config) => {
    requests.push({ method: config.method, url: config.url, data: config.data });
    if (config.method === 'get' && config.url === '/sessions/s1') {
      return {
        status: 200,
        data: {
          id: 's1',
          user_id: 'account-a',
          title: 'Đề thi thử Q10',
          subject: 'Toán',
          grade: 12,
          status: 'approved',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-15T00:00:00Z',
          source_questions: [],
          exam_versions: [],
        },
        headers: {},
        config,
      };
    }
    if (config.method === 'get' && config.url === '/sessions/s1/export') {
      return { status: 200, data: { state: 'idle' }, headers: {}, config };
    }
    if (config.method === 'post' && config.url === '/sessions/s1/export') {
      return {
        status: 200,
        data: {
          state: 'ready',
          filename: 'exam_bundle_s1.zip',
          sha256: 'hash-q10',
          size_bytes: 5120,
        },
        headers: {},
        config,
      };
    }
    if (config.method === 'post' && config.url === '/sessions/s1/export/download-url') {
      return {
        status: 200,
        data: {
          url: 'https://storage.example.test/exam_bundle_s1.zip?sig=q10',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          expires_in: 3600,
          filename: 'exam_bundle_s1.zip',
        },
        headers: {},
        config,
      };
    }
    if (config.method === 'get' && config.url.startsWith('/sessions/s1/export/files')) {
      return { status: 200, data: { files: [] }, headers: {}, config };
    }
    throw new Error(`Unexpected HTTP call: ${config.method} ${config.url}`);
  };

  const view = await mountExportPage({
    openDownload: (url, filename) => opened.push({ url, filename }),
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });

  const exportBtn = view.container.querySelector('[data-testid="primary-export-btn"]');
  assert.ok(exportBtn);
  await act(async () => {
    exportBtn.click();
    await new Promise((r) => setTimeout(r, 10));
  });

  const downloadBtn = findButtons(view.container, 'Tải gói ZIP')[0];
  assert.ok(downloadBtn);
  await act(async () => {
    downloadBtn.click();
    await new Promise((r) => setTimeout(r, 10));
  });

  assert.deepEqual(
    requests.filter((r) => !r.url.includes('/export/files')).map((r) => `${r.method.toUpperCase()} ${r.url}`),
    [
      'GET /sessions/s1',
      'GET /sessions/s1/export',
      'POST /sessions/s1/export',
      'POST /sessions/s1/export/download-url',
    ],
  );
  // G5 enabled: lần xuất mặc định gửi explicit config với documents để backend dùng pipeline tách tài liệu
  assert.deepEqual(
    JSON.parse(requests.find((r) => r.method === 'post' && r.url === '/sessions/s1/export').data),
    { config: DEFAULT_EXPORT_CONFIG },
  );
  const downloadReq = requests.find((r) => r.method === 'post' && r.url === '/sessions/s1/export/download-url');
  assert.equal(downloadReq.data, undefined);
  assert.deepEqual(opened, [{
    url: 'https://storage.example.test/exam_bundle_s1.zip?sig=q10',
    filename: 'exam_bundle_s1.zip',
  }]);

  await view.unmount();
});

test('SessionExportPage: hiển thị Bước 3/3, link preview URL-encoded, danh sách tài liệu, dung lượng ZIP và không rò rỉ signed URL', async () => {
  const signedUrl = 'https://storage.example.test/signed/exam_bundle_special.zip?token=secret-sig';
  const opened = [];
  const view = await mountExportPage(
    {
      loadSession: async () => ({
        id: 'sess with/1',
        title: 'Đề kiểm tra Đại số 10',
        subject: 'Toán',
        grade: 10,
        status: 'exported',
        question_count: 10,
        public_version_codes: ['101', '102'],
      }),
      getStatus: async () => ({
        status: 'ready',
        filename: 'exam_bundle_special.zip',
        size_bytes: 5120,
      }),
      issueDownloadUrl: async () => ({
        url: signedUrl,
        expires_in: 3600,
        filename: 'exam_bundle_special.zip',
      }),
      openDownload: (url, filename) => opened.push({ url, filename }),
    },
    '/session/sess%20with%2F1/export',
  );

  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });

  const textBeforeDownload = view.container.textContent;
  assert.ok(textBeforeDownload.includes('Bước 3/3 · Xuất đề & In ấn'));
  assert.ok(textBeforeDownload.includes('Đã xuất gói đề'));
  assert.ok(textBeforeDownload.includes('5.0 KB'));
  assert.ok(!textBeforeDownload.includes(signedUrl), 'Không được lộ signed URL trực tiếp trong DOM');

  const previewLink = view.container.querySelector('[data-testid="export-link-preview"]');
  assert.ok(previewLink, 'Phải có link quay lại Stage 3 Preview');
  assert.equal(previewLink.getAttribute('href'), '/session/sess%20with%2F1/stage3/preview');

  const docList = view.container.querySelector('[data-testid="output-documents-list"]');
  assert.ok(docList, 'Phải hiển thị danh sách tài liệu đầu ra tách thí sinh / giáo viên');
  assert.ok(docList.textContent.includes('exam_101.pdf'));
  assert.ok(docList.textContent.includes('answer_key.pdf'));
  assert.ok(docList.textContent.includes('solutions.pdf'));

  assert.ok(findButtons(view.container, 'Tải gói ZIP').length > 0);
  assert.ok(findButtons(view.container, 'Làm mới trạng thái').length > 0);

  const downloadBtn = findButtons(view.container, 'Tải gói ZIP')[0];
  assert.ok(downloadBtn);
  await act(async () => {
    downloadBtn.click();
    await Promise.resolve();
  });

  assert.deepEqual(opened, [{ url: signedUrl, filename: 'exam_bundle_special.zip' }]);
  assert.ok(!view.container.textContent.includes(signedUrl), 'Không được lộ signed URL sau khi tải');

  await view.unmount();
});

test('SessionExportPage: pha failed thực hiện replay F113-02 đúng (không body với ext_default, có body với configured)', async () => {
  const triggered = [];
  const viewExt = await mountExportPage({
    loadSession: async () => ({ id: 's1', title: 'Đề cuối kỳ', subject: 'Toán', grade: 11, status: 'approved' }),
    getStatus: async () => ({
      status: 'failed',
      identity_kind: 'ext_default',
      error_code: 'ERR_EXPORT_BUILD_FAILED',
    }),
    triggerExport: async (id, config) => {
      triggered.push({ id, config });
      return { status: 'ready', filename: 'exam_bundle_retry.zip', size_bytes: 2048 };
    },
  });

  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });

  const retryBtn = findButtons(viewExt.container, 'Thử đóng gói lại')[0];
  assert.ok(retryBtn);
  await act(async () => {
    retryBtn.click();
    await Promise.resolve();
  });
  assert.equal(triggered[0].config, undefined, 'ext_default phải replay không body');
  assert.ok(viewExt.container.textContent.includes('exam_bundle_retry.zip'));
  await viewExt.unmount();

  const savedCfg = { visible_fields: ['title'], answer_sheet: 'written_boxes', formats: ['pdf'] };
  const viewConf = await mountExportPage({
    loadSession: async () => ({ id: 's2', title: 'Đề tùy chỉnh', status: 'approved' }),
    getStatus: async () => ({
      status: 'failed',
      identity_kind: 'configured',
      effective_config: savedCfg,
      error_code: 'ERR_EXPORT_BUILD_FAILED',
    }),
    triggerExport: async (id, config) => {
      triggered.push({ id, config });
      return { status: 'ready', filename: 'exam_bundle_conf.zip', size_bytes: 2048 };
    },
  });

  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
  const retryConfBtn = findButtons(viewConf.container, 'Thử đóng gói lại')[0];
  await act(async () => {
    retryConfBtn.click();
    await Promise.resolve();
  });
  assert.deepEqual(triggered[1].config, savedCfg, 'configured phải replay kèm effectiveConfig');
  await viewConf.unmount();
});

test('SessionExportPage prepares approved documents and lists direct PDF downloads', async () => {
  let starts = 0;
  const calls = [];
  api.defaults.adapter = async (config) => {
    calls.push(config);
    return {
      status: 200,
      statusText: 'OK',
      config,
      headers: {},
      data: { files: [{ filename: 'exam_101.pdf', size_bytes: 100 }] },
    };
  };
  const view = await mountExportPage({
    loadSession: async () => ({ id: 's1', title: 'Đề HK1', status: 'approved' }),
    getStatus: async () => ({ status: 'idle' }),
    triggerExport: async () => {
      starts += 1;
      return { status: 'ready', filename: 'exam_bundle_s1.zip' };
    },
  });
  await act(async () => {
    view.container.querySelector('[data-testid="primary-export-btn"]').click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  assert.equal(starts, 1);
  assert.ok(findButtons(view.container, 'Tải exam_101.pdf').length);
  assert.equal(calls[0].url, '/sessions/s1/export/files');
  assert.equal(calls[0].params.format, 'pdf');
  await view.unmount();
});

test('SessionExportPage shows a recoverable document listing failure', async () => {
  api.defaults.adapter = async () => { throw new Error('offline'); };
  const view = await mountExportPage({
    loadSession: async () => ({ id: 's1', title: 'Đề HK1', status: 'exported' }),
    getStatus: async () => ({ status: 'ready', filename: 'archive.zip' }),
  });
  assert.match(view.container.textContent, /Không tải được danh sách tài liệu/);
  assert.ok(findButtons(view.container, 'Thử lại').length);
  await view.unmount();
});

test('SessionExportPage: mở Tùy chỉnh (G5 enabled), test Chọn tất cả / Bỏ chọn nhanh, khóa documents theo G5 và khung written_boxes động theo số câu (10, 13, 20, 50)', async () => {
  for (const qCount of [10, 13, 20, 50]) {
    let exportedConfig = null;
    const view = await mountExportPage({
      configuredExportEnabled: true,
      loadSession: async () => ({
        id: `s-q${qCount}`,
        title: `Đề ${qCount} câu`,
        school: 'THPT Chuyên',
        subject: 'Toán',
        grade: 12,
        question_count: qCount,
        public_version_codes: ['101', '102'],
        status: 'approved',
      }),
      getStatus: async () => ({ status: 'idle' }),
      triggerExport: async (id, config) => {
        exportedConfig = config;
        return {
          status: 'ready',
          filename: `exam_q${qCount}.zip`,
          identity_kind: 'configured',
          packaging_key: `pkg_q${qCount}`,
          effective_config: config,
        };
      },
    });

    await act(async () => {
      await Promise.resolve();
    });

    // Mở khối Tùy chỉnh
    await act(async () => {
      view.container.querySelector('[data-testid="toggle-custom-panel"]').click();
      await Promise.resolve();
    });

    // Bật bảng ô điền A/B/C/D
    const writtenCb = view.container.querySelector('[data-testid="toggle-written-boxes"]');
    assert.ok(writtenCb);
    const expectedTiers = Math.ceil(qCount / 10);
    assert.ok(view.container.textContent.includes(`${expectedTiers} tầng theo đề ${qCount} câu`));

    await act(async () => {
      writtenCb.click();
      await Promise.resolve();
    });

    const preview = view.container.querySelector('[data-testid="written-boxes-preview"]');
    assert.ok(preview, `Phải hiển thị written-boxes-preview cho đề ${qCount} câu`);
    assert.ok(preview.textContent.includes(String(qCount).padStart(2, '0')));

    if (qCount === 13) {
      // Bấm Bỏ chọn nhanh và Chọn tất cả; F116-01: checkbox documents tạm khóa kèm notice G5
      await act(async () => {
        view.container.querySelector('[data-testid="preset-clear-all"]').click();
        await Promise.resolve();
      });
      const sheet = view.container.querySelector('[data-testid="exam-pdf-sheet"]');
      assert.ok(!sheet.textContent.includes('THPT CHUYÊN'));
      assert.ok(sheet.textContent.includes('MÃ ĐỀ THI: 101'));

      await act(async () => {
        view.container.querySelector('[data-testid="preset-select-all"]').click();
        await Promise.resolve();
      });

      assert.equal(view.container.querySelector('[data-testid="documents-g5-notice"]'), null);
      assert.equal(view.container.querySelector('[data-testid="toggle-doc-answer-key"]').getAttribute('disabled'), null);
      assert.equal(view.container.querySelector('[data-testid="toggle-doc-solutions"]').getAttribute('disabled'), null);

      const docList = view.container.querySelector('[data-testid="output-documents-list"]');
      assert.equal(view.container.querySelector('[data-testid="current-bundle-structure"]'), null);
      assert.equal(view.container.querySelector('[data-testid="current-bundle-print-warning"]'), null);
      assert.equal(view.container.querySelector('[data-testid="planned-g5-structure"]'), null);
      assert.ok(docList.textContent.includes('Đề thi cho học sinh (không kèm đáp án hay lời giải)'));
      assert.ok(docList.textContent.includes('answer_key.pdf'));
      assert.ok(docList.textContent.includes('solutions.pdf'));

      // Bỏ chọn answer_key và solutions -> danh sách đầu ra cập nhật theo đúng config
      await act(async () => {
        view.container.querySelector('[data-testid="toggle-doc-answer-key"]').click();
        await Promise.resolve();
      });
      await act(async () => {
        view.container.querySelector('[data-testid="toggle-doc-solutions"]').click();
        await Promise.resolve();
      });
      const updatedDocList = view.container.querySelector('[data-testid="output-documents-list"]');
      assert.ok(!updatedDocList.textContent.includes('answer_key.pdf'));
      assert.ok(!updatedDocList.textContent.includes('solutions.pdf'));

      await act(async () => {
        view.container.querySelector('[data-testid="primary-export-btn"]').click();
        await Promise.resolve();
      });
      assert.equal(exportedConfig.answer_sheet, 'written_boxes');
      assert.deepEqual(exportedConfig.documents, ['exam']);
    }

    await view.unmount();
  }
});

test('SessionExportPage: chuyển sang chế độ OMR hiện phiếu ext03-omr-a4-v2, ẩn khung thí sinh trên đề và cho phép xuất OMR', async () => {
  let exportedOmrConfig = null;
  const view = await mountExportPage({
    loadSession: async () => ({
      id: 's-omr',
      title: 'Đề Vật Lý 11',
      subject: 'Vật Lý',
      grade: 11,
      question_count: 15,
      public_version_codes: ['101', '102'],
      status: 'approved',
    }),
    getStatus: async () => ({ status: 'idle' }),
    triggerExport: async (_sessionId, config) => {
      exportedOmrConfig = config;
      return { status: 'ready', filename: 'exam_bundle_omr.zip' };
    },
  });

  await act(async () => {
    await Promise.resolve();
  });

  await act(async () => {
    view.container.querySelector('[data-testid="purpose-omr"]').click();
    await Promise.resolve();
  });

  // Hiện phiếu tô OMR độc lập ext03-omr-a4-v2
  const omrSheet = view.container.querySelector('[data-testid="omr-sheet-preview"]');
  assert.ok(omrSheet, 'Phải hiển thị phiếu tô OMR độc lập');
  assert.ok(omrSheet.textContent.includes('ext03-omr-a4-v2'));
  assert.ok(omrSheet.textContent.includes('Số câu: 15'));

  // Danh sách đầu ra có omr_sheet.pdf, nút tải được mở khóa
  assert.ok(view.container.querySelector('[data-testid="output-documents-list"]').textContent.includes('omr_sheet.pdf'));
  assert.equal(view.container.querySelector('[data-testid="omr-lock-notice"]'), null);
  const exportBtn = view.container.querySelector('[data-testid="primary-export-btn"]');
  assert.ok(!exportBtn.disabled && exportBtn.getAttribute('disabled') === null);

  await act(async () => {
    exportBtn.click();
    await Promise.resolve();
  });
  assert.equal(exportedOmrConfig?.answer_sheet, 'omr_bubbles');

  // Chuyển tab sang Đề thi: không in khung thí sinh, có câu nhắc tô vào phiếu
  await act(async () => {
    view.container.querySelector('[data-testid="omr-tab-exam"]').click();
    await Promise.resolve();
  });
  assert.equal(view.container.querySelector('[data-testid="student-box-preview"]'), null);
  assert.ok(view.container.querySelector('[data-testid="exam-pdf-sheet"]').textContent.includes('Thí sinh tô đáp án vào phiếu'));

  await view.unmount();
});

test('SessionExportPage: mở Tải định dạng khác (G5 enabled) hỗ trợ xuất .tex/.md và tải bảng đáp án CSV/JSON khi answerKeyApiEnabled=true (F116-02)', async () => {
  const opened = [];
  const answerKeyCalls = [];
  const exportedConfigs = [];

  const view = await mountExportPage({
    configuredExportEnabled: true,
    answerKeyApiEnabled: true,
    loadSession: async () => ({
      id: 's1',
      title: 'Đề Hóa 12',
      subject: 'Hóa',
      grade: 12,
      question_count: 15,
      versions: [
        { version_id: 'ver-101', public_version_code: '101' },
        { version_id: 'ver-102', public_version_code: '102' },
      ],
      status: 'approved',
    }),
    getStatus: async () => ({ status: 'idle' }),
    triggerExport: async (id, config) => {
      exportedConfigs.push(config);
      return { status: 'preparing', identity_kind: 'configured' };
    },
    fetchAnswerKey: async (id, opts) => {
      answerKeyCalls.push({ id, ...opts });
      if (opts.format === 'csv') return 'ma_de,cau,dap_an\nDE_GOC,1,A\nDE_GOC,2,C';
      return { target: opts.target, version_id: opts.versionId ?? null, questions: [{ question_no: 1, correct_key: 'A' }] };
    },
    openDownload: (url, filename) => opened.push({ url, filename }),
  });

  await act(async () => {
    await Promise.resolve();
  });

  // Mở ngăn Tải định dạng khác
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-other-formats"]').click();
    await Promise.resolve();
  });

  // Mặc định tải CSV cho Đề gốc (target=original)
  await act(async () => {
    view.container.querySelector('[data-testid="download-answer-key-csv"]').click();
    await Promise.resolve();
  });
  assert.equal(answerKeyCalls[0].target, 'original');
  assert.equal(answerKeyCalls[0].format, 'csv');
  assert.equal(opened[0].filename, 'answer_key_s1_original.csv');

  // Chọn Mã đề 102 (target=version, versionId=ver-102) và tải JSON
  const targetSelect = view.container.querySelector('[data-testid="answer-key-target-select"]');
  assert.ok(targetSelect);
  await act(async () => {
    targetSelect.value = 'version:ver-102';
    const reactPropsKey = Object.keys(targetSelect).find((k) => k.startsWith('__reactProps$'));
    if (reactPropsKey && typeof targetSelect[reactPropsKey]?.onChange === 'function') {
      targetSelect[reactPropsKey].onChange({ target: targetSelect, currentTarget: targetSelect });
    } else {
      targetSelect.dispatchEvent({ type: 'change', bubbles: true });
    }
    await Promise.resolve();
  });

  await act(async () => {
    view.container.querySelector('[data-testid="download-answer-key-json"]').click();
    await Promise.resolve();
  });
  assert.equal(answerKeyCalls[1].target, 'version');
  assert.equal(answerKeyCalls[1].versionId, 'ver-102');
  assert.equal(answerKeyCalls[1].format, 'json');
  assert.equal(opened[1].filename, 'answer_key_s1_v_ver-102.json');

  // Xuất XeLaTeX (.tex) chỉ gửi formats: ['tex']
  await act(async () => {
    view.container.querySelector('[data-testid="export-other-tex"]').click();
    await Promise.resolve();
  });
  assert.deepEqual(exportedConfigs[0], { formats: ['tex'] });

  await view.unmount();
});

test('SessionExportPage lists the OMR PDF from the configured package', async () => {
  const calls = [];
  api.defaults.adapter = async (config) => {
    calls.push(config);
    return {
      status: 200,
      statusText: 'OK',
      config,
      headers: {},
      data: { files: [{ filename: 'omr_sheet.pdf', size_bytes: 100 }] },
    };
  };
  const view = await mountExportPage({
    loadSession: async () => ({
      id: 's1',
      title: 'Đề Sinh 12',
      question_count: 10,
      public_version_codes: ['101'],
      status: 'approved',
    }),
    getStatus: async () => ({
      status: 'ready',
      filename: 'bundle.zip',
      packaging_key: 'pkg_conf_999',
      identity_kind: 'configured',
      effective_config: { ...DEFAULT_EXPORT_CONFIG, answer_sheet: 'omr_bubbles' },
    }),
  });

  await act(async () => {
    await Promise.resolve();
  });

  assert.ok(view.container.textContent.includes('Gói xuất tùy chỉnh'));
  assert.ok(view.container.textContent.includes('pkg_conf_999'));
  assert.equal(findButtons(view.container, 'Tải omr_sheet.pdf').length, 1);
  assert.equal(calls[0].url, '/sessions/s1/export/files');
  assert.deepEqual(calls[0].params, { format: 'pdf', packaging_key: 'pkg_conf_999' });

  await view.unmount();
});

test('SessionExportPage F116-05: snapshot thiếu public_version_code / số câu hoặc chỉ có mã nội bộ không tự fallback', async () => {
  const badCases = [
    { id: 's-no-code', title: 'Thiếu mã', question_count: 15, status: 'approved' },
    { id: 's-no-q', title: 'Thiếu số câu', public_version_codes: ['101'], status: 'approved' },
    { id: 's-bad-obj', title: 'Object lỗi', question_count: 15, versions: [{}], status: 'approved' },
    {
      id: 's-internal-only',
      title: 'Chỉ có mã nội bộ',
      question_count: 15,
      versions: [{ version_id: 'v1', version_code: '101', code: '101' }],
      status: 'approved',
    },
    {
      id: 's-exam-versions-internal',
      title: 'exam_versions thiếu public_version_code',
      question_count: 15,
      exam_versions: [{ id: 'v2', version_code: '102' }],
      status: 'approved',
    },
  ];

  for (const detail of badCases) {
    const view = await mountExportPage({
      loadSession: async () => detail,
      getStatus: async () => ({ status: 'idle' }),
    });
    await act(async () => {
      await Promise.resolve();
    });

    assert.ok(view.container.querySelector('[data-testid="preview-unavailable"]'), `Case ${detail.id} phải hiện preview-unavailable`);
    assert.equal(view.container.querySelector('[data-testid="exam-pdf-sheet"]'), null);
    assert.ok(!view.container.textContent.includes('[object Object]'));
    assert.ok(!view.container.textContent.includes('MÃ ĐỀ THI: 101'));
    assert.ok(!view.container.textContent.includes('MÃ ĐỀ THI: 102'));
    await view.unmount();
  }
});

test('SessionExportPage T20: giữ CSV/JSON đáp án ở trạng thái khóa khi backend answer-key API chưa triển khai, trong khi vẫn mở .tex/.md', async () => {
  let calledAnswerKey = false;
  const view = await mountExportPage({
    configuredExportEnabled: true,
    loadSession: async () => ({
      id: 's-ak-locked',
      title: 'Đề Hóa 12',
      question_count: 10,
      versions: [{ version_id: 'ver-101', public_version_code: '101' }],
      status: 'approved',
    }),
    getStatus: async () => ({ status: 'idle' }),
    fetchAnswerKey: async () => {
      calledAnswerKey = true;
      return '';
    },
  });

  await act(async () => {
    await Promise.resolve();
  });

  await act(async () => {
    view.container.querySelector('[data-testid="toggle-other-formats"]').click();
    await Promise.resolve();
  });

  assert.ok(view.container.querySelector('[data-testid="answer-key-api-lock-notice"]'));
  assert.equal(view.container.querySelector('[data-testid="export-other-tex"]').getAttribute('disabled'), null);
  assert.equal(view.container.querySelector('[data-testid="export-other-md"]').getAttribute('disabled'), null);
  assert.ok(view.container.querySelector('[data-testid="answer-key-target-select"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="download-answer-key-csv"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="download-answer-key-json"]').getAttribute('disabled') !== null);

  view.container.querySelector('[data-testid="download-answer-key-csv"]').click();
  view.container.querySelector('[data-testid="download-answer-key-json"]').click();
  assert.equal(calledAnswerKey, false);
  await view.unmount();
});

test('SessionExportPage F116-04 (chế độ khóa G5): bảng tài liệu phản ánh đúng định dạng TEX hiện hành và tách cấu trúc dự kiến G5', async () => {
  const view = await mountExportPage({
    configuredExportEnabled: false,
    loadSession: async () => ({
      id: 's-tex',
      title: 'Đề XeLaTeX',
      question_count: 15,
      public_version_codes: ['101', '102'],
      status: 'exported',
    }),
    getStatus: async () => ({
      status: 'ready',
      filename: 'exam_tex.zip',
      packaging_key: 'pkg_tex_1',
      identity_kind: 'configured',
      effective_config: { formats: ['tex'] },
    }),
  });

  await act(async () => {
    await Promise.resolve();
  });

  const currentCard = view.container.querySelector('[data-testid="current-bundle-structure"]');
  assert.ok(currentCard.textContent.includes('latex/exam_101.tex'));
  assert.ok(currentCard.textContent.includes('latex/exam_102.tex'));
  assert.ok(!currentCard.textContent.includes('pdf/exam_101.pdf'));
  assert.ok(view.container.querySelector('[data-testid="current-bundle-print-warning"]'));

  const plannedCard = view.container.querySelector('[data-testid="planned-g5-structure"]');
  assert.ok(plannedCard.textContent.includes('Chưa kích hoạt'));
  await view.unmount();
});

test('SessionExportPage F116-10: gói A ready -> tạo gói B thất bại 422 -> retry đúng B và cho phép quay lại kiểm tra A', async () => {
  const configA = DEFAULT_EXPORT_CONFIG;
  const triggerCalls = [];
  let failAttempt = true;

  const view = await mountExportPage({
    configuredExportEnabled: true,
    loadSession: async () => ({
      id: 's-retry',
      title: 'Đề Hóa 12',
      question_count: 15,
      public_version_codes: ['101'],
      status: 'exported',
    }),
    getStatus: async () => ({
      status: 'ready',
      filename: 'bundle_A.zip',
      packaging_key: 'pkg_A',
      identity_kind: 'configured',
      effective_config: configA,
    }),
    triggerExport: async (_id, config) => {
      triggerCalls.push(config);
      if (failAttempt) {
        failAttempt = false;
        throw { response: { status: 422, data: { error_code: 'ERR_EXPORT_BUILD_FAILED' } } };
      }
      return {
        status: 'ready',
        filename: 'bundle_B.zip',
        packaging_key: 'pkg_B',
        identity_kind: 'configured',
        effective_config: config,
      };
    },
  });

  await act(async () => {
    await Promise.resolve();
  });

  // Đổi cấu hình sang B và tạo gói mới -> lỗi 422
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-custom-panel"]').click();
    await Promise.resolve();
  });
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-written-boxes"]').click();
    await Promise.resolve();
  });
  await act(async () => {
    view.container.querySelector('[data-testid="rebuild-draft-export-btn"]').click();
    await Promise.resolve();
  });

  // Hiển thị nút retry (sẽ gửi lại B) và nút quay lại kiểm tra A
  const returnABtn = view.container.querySelector('[data-testid="return-confirmed-package-btn"]');
  assert.ok(returnABtn, 'Phải có nút quay lại kiểm tra gói trước đó');

  const retryBtn = findButtons(view.container, 'Thử đóng gói lại')[0];
  assert.ok(retryBtn);
  await act(async () => {
    retryBtn.click();
    await Promise.resolve();
  });

  assert.equal(triggerCalls.length, 2);
  assert.equal(triggerCalls[1].answer_sheet, 'written_boxes');
  assert.ok(view.container.querySelector('[data-testid="ready-package-card"]').textContent.includes('bundle_B.zip'));
  await view.unmount();
});

test('SessionExportPage F116-04: phân biệt cấu hình nháp (draft) với effective_config của gói đã tạo và cho phép tạo gói mới', async () => {
  const triggerCalls = [];
  const view = await mountExportPage({
    configuredExportEnabled: true,
    loadSession: async () => ({
      id: 's_draft',
      title: 'Đề Toán 12',
      question_count: 15,
      public_version_codes: ['101', '102'],
      status: 'exported',
    }),
    getStatus: async () => ({
      status: 'ready',
      filename: 'exam_old_default.zip',
      packaging_key: 'pkg_old_111',
      identity_kind: 'configured',
      effective_config: DEFAULT_EXPORT_CONFIG,
    }),
    triggerExport: async (id, config) => {
      triggerCalls.push({ id, config });
      return {
        status: 'ready',
        filename: 'exam_new_boxes.zip',
        packaging_key: 'pkg_new_222',
        identity_kind: 'configured',
        effective_config: config,
      };
    },
  });

  await act(async () => {
    await Promise.resolve();
  });

  assert.equal(view.container.querySelector('[data-testid="preview-draft-badge"]'), null);
  assert.equal(view.container.querySelector('[data-testid="draft-differs-banner"]'), null);

  // Chỉnh draft: bật written_boxes
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-custom-panel"]').click();
    await Promise.resolve();
  });
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-written-boxes"]').click();
    await Promise.resolve();
  });

  assert.ok(view.container.querySelector('[data-testid="preview-draft-badge"]'));
  assert.ok(view.container.querySelector('[data-testid="draft-differs-banner"]'));
  const readyCard = view.container.querySelector('[data-testid="ready-package-card"]');
  assert.ok(readyCard.textContent.includes('không kèm ô điền đầu đề'), 'Thẻ gói đã tạo phải giữ mô tả của effectiveConfig cũ');

  // Bấm "Tạo gói mới theo cấu hình đang chọn"
  await act(async () => {
    view.container.querySelector('[data-testid="rebuild-draft-export-btn"]').click();
    await Promise.resolve();
  });

  assert.equal(triggerCalls.length, 1);
  assert.equal(triggerCalls[0].config.answer_sheet, 'written_boxes');
  assert.equal(view.container.querySelector('[data-testid="draft-differs-banner"]'), null);
  assert.ok(view.container.querySelector('[data-testid="ready-package-card"]').textContent.includes('exam_new_boxes.zip'));
  assert.ok(view.container.querySelector('[data-testid="ready-package-card"]').textContent.includes('có bảng ô điền A/B/C/D'));

  await view.unmount();
});

test('SessionExportPage F116-11 (chế độ khóa G5 khi truyền configuredExportEnabled=false): gửi no-body khi bấm xuất chính và tạm khóa điều khiển G5', async () => {
  const seenConfigs = [];
  const view = await mountExportPage({
    configuredExportEnabled: false,
    loadSession: async () => ({
      id: 's-pre-g5',
      title: 'Đề chuẩn trước G5',
      question_count: 15,
      public_version_codes: ['101', '102'],
      versions: [{ version_id: 'ver-101', public_version_code: '101' }],
      status: 'approved',
    }),
    getStatus: async () => ({ status: 'idle' }),
    triggerExport: async (sessionId, config, options) => {
      seenConfigs.push({ sessionId, config, hasSignal: Boolean(options?.signal) });
      return { status: 'ready', filename: 'exam_bundle_pre_g5.zip' };
    },
  });

  await act(async () => {
    await Promise.resolve();
  });

  // Mở panel Tùy chỉnh: các nút phụ thuộc G5 phải bị khóa kèm thông báo
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-custom-panel"]').click();
    await Promise.resolve();
  });
  assert.ok(view.container.querySelector('[data-testid="g5-config-lock-notice"]'));
  assert.ok(view.container.querySelector('[data-testid="preset-select-all"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="preset-clear-all"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="toggle-field-title"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="toggle-written-boxes"]').getAttribute('disabled') !== null);

  // Mở ngăn Tải định dạng khác: các route G5 (.tex/.md config, /answer-key) phải bị khóa kèm thông báo
  await act(async () => {
    view.container.querySelector('[data-testid="toggle-other-formats"]').click();
    await Promise.resolve();
  });
  assert.ok(view.container.querySelector('[data-testid="g5-other-formats-lock-notice"]'));
  assert.ok(view.container.querySelector('[data-testid="export-other-tex"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="export-other-md"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="download-answer-key-csv"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="download-answer-key-json"]').getAttribute('disabled') !== null);
  assert.ok(view.container.querySelector('[data-testid="answer-key-target-select"]').getAttribute('disabled') !== null);

  // Bấm nút xuất chính: truyền triggerExport(sessionId, undefined, { signal }) (no body)
  await act(async () => {
    view.container.querySelector('[data-testid="primary-export-btn"]').click();
    await Promise.resolve();
  });
  assert.equal(seenConfigs.length, 1);
  assert.equal(seenConfigs[0].config, undefined);
  assert.equal(seenConfigs[0].hasSignal, true);
  assert.ok(view.container.querySelector('[data-testid="ready-package-card"]').textContent.includes('exam_bundle_pre_g5.zip'));

  await view.unmount();
});

test('SessionExportPage giữ link Chấm phiếu (#123) đúng điều kiện gradingEnabled và trạng thái phiên', async () => {
  const approvedView = await mountExportPage(
    {
      gradingEnabled: true,
      loadSession: async (id) => ({
        id,
        title: 'Đề kiểm tra',
        status: 'approved',
      }),
      getStatus: async () => ({ status: 'idle' }),
    },
    '/session/s-grade-1/export',
  );
  const approvedLink = approvedView.container.querySelector('[data-testid="export-link-grading"]');
  assert.ok(approvedLink);
  assert.equal(approvedLink.textContent.trim(), 'Chấm phiếu');
  assert.equal(approvedLink.getAttribute('href'), '/session/s-grade-1/grading');
  await approvedView.unmount();

  const exportedView = await mountExportPage(
    {
      gradingEnabled: true,
      loadSession: async (id) => ({
        id,
        title: 'Đề đã xuất',
        status: 'exported',
      }),
      getStatus: async () => ({ status: 'ready', filename: 'exam.zip' }),
    },
    '/session/s-grade-2/export',
  );
  const exportedLink = exportedView.container.querySelector('[data-testid="export-link-grading"]');
  assert.ok(exportedLink);
  assert.equal(exportedLink.getAttribute('href'), '/session/s-grade-2/grading');
  await exportedView.unmount();

  const disabledView = await mountExportPage({
    gradingEnabled: false,
    loadSession: async (id) => ({
      id,
      title: 'Đề tắt pilot',
      status: 'approved',
    }),
    getStatus: async () => ({ status: 'idle' }),
  });
  assert.equal(disabledView.container.querySelector('[data-testid="export-link-grading"]'), null);
  await disabledView.unmount();

  const draftView = await mountExportPage({
    gradingEnabled: true,
    loadSession: async (id) => ({
      id,
      title: 'Đề nháp',
      status: 'draft',
    }),
    getStatus: async () => ({ status: 'idle' }),
  });
  assert.equal(draftView.container.querySelector('[data-testid="export-link-grading"]'), null);
  await draftView.unmount();
});
