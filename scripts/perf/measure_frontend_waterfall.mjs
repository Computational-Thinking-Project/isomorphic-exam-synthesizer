/**
 * Production-build P0-03 request waterfall and duplicate-fetch measurer.
 *
 * Serves the built `frontend/dist` bundle over local HTTP, intercepts any
 * Supabase Auth network call via Chrome DevTools Protocol (Fetch domain) so
 * zero live cloud requests occur, serves deterministic `/api/*` JSON fixtures
 * with configurable simulated API latency, and records exact API calls,
 * `GET /api/sessions/:id` counts, and navigation-to-ready durations in
 * Microsoft Edge or Google Chrome headless.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const DIST_DIR = path.join(REPO_ROOT, 'frontend', 'dist');

const SESSION_IDS = {
  draft: '10000000-0000-4000-8000-000000000001',
  analyzed: '10000000-0000-4000-8000-000000000002',
  reviewed: '10000000-0000-4000-8000-000000000003',
  approvedExport: '10000000-0000-4000-8000-000000000004',
};

const SOURCE_Q_ID = '20000000-0000-4000-8000-000000000001';
const SOURCE_REV_ID = '30000000-0000-4000-8000-000000000001';
const VERSION_ID = '40000000-0000-4000-8000-000000000001';
const CONFIRMATION_ID = '50000000-0000-4000-8000-000000000001';
const USER_ID = '60000000-0000-4000-8000-000000000099';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
};

function percentile(values, pct) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1),
  );
  return Number(sorted[index].toFixed(2));
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Number(value.toFixed(2));
}

function parseArgs(argv) {
  const args = { runs: 10, apiDelayMs: 25, outJson: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--runs' && argv[i + 1]) {
      args.runs = Number.parseInt(argv[++i], 10);
    } else if (token === '--api-delay-ms' && argv[i + 1]) {
      args.apiDelayMs = Number.parseFloat(argv[++i]);
    } else if (token === '--out-json' && argv[i + 1]) {
      args.outJson = argv[++i];
    }
  }
  return args;
}

function findBrowserExecutable() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

async function readSupabaseProjectRef() {
  const envPath = path.join(REPO_ROOT, '.env');
  if (!existsSync(envPath)) return null;
  const raw = await readFile(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = /^VITE_SUPABASE_URL=(.+)$/.exec(line.trim());
    if (match) {
      try {
        const host = new URL(match[1].trim()).hostname;
        return host.split('.')[0] || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function makeSourceQuestion(sessionId = SESSION_IDS.draft) {
  return {
    id: SOURCE_Q_ID,
    session_id: sessionId,
    question_no: 1,
    raw_content: 'Cho hàm số $y = x^2$. Tìm đạo hàm $y\'$.',
    options: ['$2x$', '$x$', '$x^2$', '$2$'],
    correct_key: 'A',
    solution_md: 'Đạo hàm của $x^2$ là $2x$.',
    has_missing_answer: false,
  };
}

function makeBlueprintSummary(ready = true) {
  return {
    is_ready: ready,
    total_questions: 1,
    questions_with_blueprint: ready ? 1 : 0,
    confirmed_blueprints: ready ? 1 : 0,
    supported_modes: ready
      ? [
          {
            id: 'NUMERICAL',
            label: 'Biến đổi tham số số học',
            description: 'Thay đổi hệ số số học nhưng giữ nguyên cấu trúc.',
            question_count: 1,
            is_available: true,
          },
        ]
      : null,
  };
}

function makeSessionDetail(id, overrideKind = null) {
  const kind = overrideKind
    || (id === SESSION_IDS.draft
      ? 'draft'
      : id === SESSION_IDS.analyzed
        ? 'analyzed'
        : id === SESSION_IDS.reviewed
          ? 'reviewed'
          : 'approved');
  const base = {
    id,
    user_id: USER_ID,
    subject: 'Toán',
    grade: 12,
    created_at: '2026-12-08T00:00:00Z',
    updated_at: '2026-12-08T00:00:00Z',
    source_revision: SOURCE_REV_ID,
    source_questions: [makeSourceQuestion(id)],
    exam_versions: [],
    generation_config: {
      n_versions: 1,
      generation_mode: 'ai_generation',
      shuffle_questions: true,
      shuffle_options: false,
      active_variation_modes: ['NUMERICAL'],
    },
    blueprint_summary: makeBlueprintSummary(true),
    bank_draft: {
      title: `Session ${id.slice(-2)}`,
      metadata: { school: null, exam_name: null, duration_minutes: null, exam_date: null },
      save_action: null,
      new_display_name: null,
      new_tags: [],
      source_bank_item_id: null,
      append_available: false,
    },
  };

  if (kind === 'draft') {
    return {
      ...base,
      title: 'Bộ đề Stage 1 Draft',
      status: 'draft',
      generation_config: null,
      blueprint_summary: makeBlueprintSummary(false),
    };
  }
  if (kind === 'analyzed') {
    return {
      ...base,
      title: 'Bộ đề Stage 2 Analyzed',
      status: 'blueprinted',
      generation_config: null,
    };
  }
  if (kind === 'reviewed') {
    return {
      ...base,
      title: 'Bộ đề Stage 3 Preview Reviewed',
      status: 'reviewed',
      exam_versions: [{ id: VERSION_ID, session_id: id, version_code: '101', is_finalized: true }],
    };
  }
  return {
    ...base,
    title: 'Bộ đề Approved Export',
    status: 'approved',
    approved_at: '2026-12-08T00:00:00Z',
    exam_versions: [{ id: VERSION_ID, session_id: id, version_code: '101', is_finalized: true }],
  };
}

function makePreviewResponse() {
  return {
    session_id: SESSION_IDS.reviewed,
    session_title: 'Bộ đề Stage 3 Preview Reviewed',
    status: 'reviewed',
    is_finalized: true,
    n_versions: 1,
    total_questions: 1,
    versions: [
      {
        id: VERSION_ID,
        version_code: '101',
        is_finalized: true,
        questions: [
          {
            id: '77777777-0000-4000-8000-000000000001',
            source_question_id: SOURCE_Q_ID,
            question_no: 1,
            canonical_question_no: 1,
            content: 'Cho hàm số $y = x^2$. Tìm đạo hàm $y\'$.',
            options: ['$2x$', '$x$', '$x^2$', '$2$'],
            correct_key: 'A',
            solution_md: 'Đạo hàm là $2x$.',
            status: 'approved',
          },
        ],
        answer_keys: { '1': 'A' },
      },
    ],
    matrix: [{ question_no: 1, answers: { '101': 'A' } }],
    title: 'Bộ đề Stage 3 Preview Reviewed',
    metadata: {},
    bank_item_id: null,
    bank_display_name: 'Bộ đề Stage 3 Preview Reviewed',
    save_action: 'create_new',
    version_mapping: [{ version_id: VERSION_ID, public_version_code: '101' }],
    preview_revision: 'rev-preview-01',
  };
}

function makeArtifactStatus(ready = true, sessionId = SESSION_IDS.draft) {
  return {
    session_id: sessionId,
    ready,
    canonical_status: ready ? 'ready' : 'pending',
    total_questions: 1,
    completed_count: ready ? 1 : 0,
    pending_source_question_ids: ready ? [] : [SOURCE_Q_ID],
    production: [
      {
        source_question_id: SOURCE_Q_ID,
        source_revision_id: SOURCE_REV_ID,
        status: ready ? 'ready' : 'pending',
        expires_at: null,
        error_code: null,
      },
    ],
    supported_modes: makeBlueprintSummary(ready).supported_modes,
  };
}

function startLocalServer(apiDelayMs) {
  const logs = [];
  let seq = 0;
  let stage1Confirmed = false;

  const resetTrace = () => {
    logs.length = 0;
    seq = 0;
  };

  const setStage1Confirmed = (flag) => {
    stage1Confirmed = flag;
  };

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (pathname.startsWith('/api/')) {
      const started = performance.now();
      if (apiDelayMs > 0) {
        await new Promise((r) => setTimeout(r, apiDelayMs));
      }

      const sendJson = (status, body) => {
        const ended = performance.now();
        logs.push({
          seq: ++seq,
          method: req.method,
          path: pathname,
          query: reqUrl.search,
          status,
          startMs: Number(started.toFixed(2)),
          endMs: Number(ended.toFixed(2)),
          durationMs: Number((ended - started).toFixed(2)),
        });
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(body));
      };

      if (pathname === '/api/users/me') {
        return sendJson(200, {
          id: USER_ID,
          email: 'perf@example.test',
          name: 'Perf Teacher',
          created_at: '2026-12-08T00:00:00Z',
        });
      }

      if (pathname === '/api/sessions/workspace-list') {
        const sidFilter = reqUrl.searchParams.get('session_id');
        const allItems = [
          {
            id: SESSION_IDS.draft,
            session_id: SESSION_IDS.draft,
            title: 'Bộ đề Stage 1 Draft',
            display_name: 'Bộ đề Stage 1 Draft',
            status: 'draft',
            source_ready: false,
            updated_at: '2026-12-08T00:00:00Z',
            created_at: '2026-12-08T00:00:00Z',
          },
          {
            id: SESSION_IDS.analyzed,
            session_id: SESSION_IDS.analyzed,
            title: 'Bộ đề Stage 2 Analyzed',
            display_name: 'Bộ đề Stage 2 Analyzed',
            status: 'blueprinted',
            source_ready: true,
            updated_at: '2026-12-08T00:00:00Z',
            created_at: '2026-12-08T00:00:00Z',
          },
          {
            id: SESSION_IDS.reviewed,
            session_id: SESSION_IDS.reviewed,
            title: 'Bộ đề Stage 3 Preview Reviewed',
            display_name: 'Bộ đề Stage 3 Preview Reviewed',
            status: 'reviewed',
            source_ready: true,
            updated_at: '2026-12-08T00:00:00Z',
            created_at: '2026-12-08T00:00:00Z',
          },
          {
            id: SESSION_IDS.approvedExport,
            session_id: SESSION_IDS.approvedExport,
            bank_item_id: '70000000-0000-4000-8000-000000000001',
            round_number: 1,
            title: 'Bộ đề Approved Export',
            display_name: 'Bộ đề Approved Export',
            status: 'approved',
            approved_at: '2026-12-08T00:00:00Z',
            source_ready: true,
            updated_at: '2026-12-08T00:00:00Z',
            created_at: '2026-12-08T00:00:00Z',
          },
        ];
        const items = sidFilter
          ? allItems.filter((item) => item.id === sidFilter || item.session_id === sidFilter)
          : allItems;
        return sendJson(200, {
          view: reqUrl.searchParams.get('view') || 'round',
          total: items.length,
          page: 1,
          page_size: 20,
          items,
        });
      }

      const confirmMatch = /^\/api\/sessions\/([^/]+)\/confirm-source$/.exec(pathname);
      if (confirmMatch && req.method === 'POST') {
        stage1Confirmed = true;
        const idempotencyHeader = req.headers['idempotency-key'];
        return sendJson(200, {
          session_id: confirmMatch[1],
          status: 'blueprinted',
          confirmation_id: typeof idempotencyHeader === 'string' ? idempotencyHeader : CONFIRMATION_ID,
          confirmed_at: '2026-12-08T00:00:00Z',
          total_questions: 1,
          total_blueprints: 1,
          canonical_status: 'ready',
          message: 'Đã xác nhận',
        });
      }

      const artifactsMatch = /^\/api\/sessions\/([^/]+)\/source-artifacts$/.exec(pathname);
      if (artifactsMatch && req.method === 'GET') {
        return sendJson(200, makeArtifactStatus(true, artifactsMatch[1]));
      }

      const receiptMatch = /^\/api\/sessions\/([^/]+)\/finalize\/receipt$/.exec(pathname);
      if (receiptMatch && req.method === 'GET') {
        if (receiptMatch[1] === SESSION_IDS.approvedExport) {
          return sendJson(200, {
            session_id: SESSION_IDS.approvedExport,
            status: 'approved',
            approved_at: '2026-12-08T00:00:00Z',
            message: 'Approved',
            bank_item_id: '70000000-0000-4000-8000-000000000001',
            save_action: 'create_new',
            preview_revision: 'rev-preview-01',
            versions: [{ version_id: VERSION_ID, public_version_code: '101' }],
          });
        }
        return sendJson(404, {
          error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND',
          detail: 'Chưa có biên lai phê duyệt.',
        });
      }

      const previewMatch = /^\/api\/sessions\/([^/]+)\/finalize\/preview$/.exec(pathname);
      if (previewMatch && req.method === 'GET') {
        return sendJson(200, makePreviewResponse());
      }

      const exportMatch = /^\/api\/sessions\/([^/]+)\/export$/.exec(pathname);
      if (exportMatch && req.method === 'GET') {
        return sendJson(200, {
          state: 'idle',
          filename: null,
          sha256: null,
          size_bytes: null,
          error_code: null,
        });
      }

      const sessionMatch = /^\/api\/sessions\/([^/]+)$/.exec(pathname);
      if (sessionMatch && req.method === 'GET') {
        const sid = sessionMatch[1];
        if (sid === SESSION_IDS.draft && stage1Confirmed) {
          return sendJson(200, makeSessionDetail(SESSION_IDS.draft, 'analyzed'));
        }
        return sendJson(200, makeSessionDetail(sid));
      }

      return sendJson(404, { detail: `Unhandled mock endpoint: ${req.method} ${pathname}` });
    }

    let filePath = path.join(DIST_DIR, pathname === '/' ? 'index.html' : pathname);
    if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath) || pathname === '/') {
      filePath = path.join(DIST_DIR, 'index.html');
    } else {
      const ext = path.extname(filePath);
      if (!ext) filePath = path.join(DIST_DIR, 'index.html');
    }

    try {
      const content = await readFile(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(() => done())),
        getTrace: () => [...logs],
        resetTrace,
        setStage1Confirmed,
      });
    });
  });
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const val = await fn();
    if (val) return val;
    await delay(50);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

function summarizeRequests(requests) {
  const apiRequests = requests.map((r) => `${r.method} ${r.path}`);
  const sessionGets = requests.filter(
    (r) => r.method === 'GET' && /^\/api\/sessions\/[^/]+$/.test(r.path) && !r.path.endsWith('/workspace-list'),
  );
  const startMs = requests.length ? Math.min(...requests.map((r) => r.startMs)) : 0;
  const endMs = requests.length ? Math.max(...requests.map((r) => r.endMs)) : 0;
  return {
    totalApiCalls: requests.length,
    unexpectedHttpErrors: requests.filter((r) => r.status >= 400
      && !(r.status === 404 && r.path.endsWith('/finalize/receipt'))).length,
    expectedMissingReceipts: requests.filter((r) => r.status === 404
      && r.path.endsWith('/finalize/receipt')).length,
    sessionDetailGetCount: sessionGets.length,
    duplicateSessionDetailGets: Math.max(0, sessionGets.length - 1),
    waterfallSpanMs: Number((endMs - startMs).toFixed(2)),
    sequence: apiRequests,
  };
}

async function runBrowserFlows(runs, apiDelayMs) {
  if (!existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('frontend/dist/index.html missing; run `npm run build` in frontend first.');
  }
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error('Headless Chrome/Edge binary not found on host.');
  }

  const projectRef = await readSupabaseProjectRef();
  const mockServer = await startLocalServer(apiDelayMs);
  const profileDir = await mkdtemp(path.join(os.tmpdir(), 'ies-p0-perf-'));
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      '--disable-background-networking',
      '--disable-component-update',
      '--no-first-run',
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { windowsHide: true, stdio: 'ignore' },
  );

  let ws;
  let evaluate;
  try {
    const port = await until(async () => {
      try {
        const txt = await readFile(path.join(profileDir, 'DevToolsActivePort'), 'utf8');
        return txt.split('\n')[0].trim();
      } catch {
        return null;
      }
    }, 'DevToolsActivePort');

    const target = await (
      await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
    ).json();

    ws = new WebSocket(target.webSocketDebuggerUrl);
    const pending = new Map();
    let msgId = 0;
    const call = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const key = ++msgId;
        pending.set(key, { resolve, reject });
        ws.send(JSON.stringify({ id: key, method, params }));
      });

    ws.addEventListener('message', ({ data }) => {
      const msg = JSON.parse(data);
      if (pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
        return;
      }
      if (msg.method === 'Fetch.requestPaused') {
        const p = msg.params;
        if (p.request.url.includes('supabase.co/auth/v1/user')) {
          const body = Buffer.from(
            JSON.stringify({
              id: USER_ID,
              aud: 'authenticated',
              role: 'authenticated',
              email: 'perf@example.test',
              user_metadata: { name: 'Perf Teacher' },
            }),
          ).toString('base64');
          call('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [{ name: 'content-type', value: 'application/json' }],
            body,
          }).catch(() => {});
        } else if (p.request.url.includes('supabase.co')) {
          const body = Buffer.from(JSON.stringify({ data: null, error: null })).toString('base64');
          call('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [{ name: 'content-type', value: 'application/json' }],
            body,
          }).catch(() => {});
        } else {
          call('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
        }
      }
    });

    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    evaluate = async (expression) => {
      const r = await call('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
      }
      return r.result.value;
    };

    await call('Page.enable');
    await call('Fetch.enable', {
      patterns: [{ urlPattern: '*supabase.co*', requestStage: 'Request' }],
    });

    // Seed synthetic localStorage session for Vite production bundle origin
    await call('Page.navigate', { url: `${mockServer.baseUrl}/login` });
    await until(() => evaluate('document.readyState === "complete"'), 'login page');

    const storageKey = projectRef ? `sb-${projectRef}-auth-token` : 'sb-mock-auth-token';
    const sessionValue = JSON.stringify({
      access_token: 'perf-synthetic-access-token',
      refresh_token: 'perf-synthetic-refresh-token',
      expires_in: 36000,
      expires_at: Math.floor(Date.now() / 1000) + 36000,
      token_type: 'bearer',
      user: {
        id: USER_ID,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'perf@example.test',
        user_metadata: { name: 'Perf Teacher' },
      },
    });
    await evaluate(`localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(sessionValue)})`);

    const flows = {
      dashboard_to_stage1: [],
      dashboard_to_stage2: [],
      stage1_to_stage2: [],
      dashboard_to_stage3_preview: [],
      ext_finalize_to_export: [],
      direct_url_stage2_control: [],
    };

    async function loadDashboard() {
      await call('Page.navigate', { url: `${mockServer.baseUrl}/dashboard` });
      await until(
        () => evaluate(`document.querySelectorAll('.library-folio').length >= 4`),
        'dashboard cards rendered',
      );
    }

    async function clickDashboardCard(titleText) {
      return evaluate(`(() => {
        const cards = [...document.querySelectorAll('.library-folio')];
        const card = cards.find((el) => el.textContent.includes(${JSON.stringify(titleText)}));
        const btn = card?.querySelector('.library-open');
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
    }

    for (let run = 0; run < runs; run += 1) {
      mockServer.setStage1Confirmed(false);
      // Flow 1: Dashboard -> Stage 1
      await loadDashboard();
      mockServer.resetTrace();
      const t1 = performance.now();
      await clickDashboardCard('Bộ đề Stage 1 Draft');
      await until(
        () =>
          evaluate(
            `location.pathname.endsWith('/stage1') && document.body.innerText.includes('Xác nhận đề gốc và tiếp tục')`,
          ),
        'stage1 loaded',
      );
      await delay(apiDelayMs * 2);
      flows.dashboard_to_stage1.push({
        navMs: Number((performance.now() - t1).toFixed(2)),
        ...summarizeRequests(mockServer.getTrace()),
      });

      // Flow 2: Dashboard -> Stage 2
      await loadDashboard();
      mockServer.resetTrace();
      const t2 = performance.now();
      await clickDashboardCard('Bộ đề Stage 2 Analyzed');
      await until(
        () =>
          evaluate(
            `location.pathname.endsWith('/stage2') && !!document.querySelector('button[type="submit"]')`,
          ),
        'stage2 loaded',
      );
      await delay(apiDelayMs * 2);
      flows.dashboard_to_stage2.push({
        navMs: Number((performance.now() - t2).toFixed(2)),
        ...summarizeRequests(mockServer.getTrace()),
      });

      // Flow 3: Stage 1 -> Stage 2 via Confirm Source
      mockServer.setStage1Confirmed(false);
      await call('Page.navigate', { url: `${mockServer.baseUrl}/session/${SESSION_IDS.draft}/stage1` });
      await until(
        () => evaluate(`document.body.innerText.includes('Xác nhận đề gốc và tiếp tục')`),
        'stage1 direct load for confirm',
      );
      mockServer.resetTrace();
      const t3 = performance.now();
      await evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Xác nhận đề gốc và tiếp tục'));
        if (btn) btn.click();
      })()`);
      await until(
        () =>
          evaluate(`(() => {
            if (location.pathname.endsWith('/stage2')) return true;
            const proceed = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tiếp tục cấu hình') && !b.disabled);
            if (proceed) { proceed.click(); return false; }
            return false;
          })()`),
        'stage2 after confirm',
      );
      await until(
        () => evaluate(`!!document.querySelector('button[type="submit"]')`),
        'stage2 submit button after confirm',
      );
      await delay(apiDelayMs * 2);
      flows.stage1_to_stage2.push({
        navMs: Number((performance.now() - t3).toFixed(2)),
        ...summarizeRequests(mockServer.getTrace()),
      });

      // Flow 4: Dashboard -> Stage 3 Preview (ExtFinalizePage + Stage3PreviewPage)
      await loadDashboard();
      mockServer.resetTrace();
      const t4 = performance.now();
      await clickDashboardCard('Bộ đề Stage 3 Preview Reviewed');
      await until(
        () =>
          evaluate(
            `location.pathname.endsWith('/stage3/preview') && document.body.innerText.includes('Mã đề 101')`,
          ),
        'stage3 preview loaded',
      );
      await delay(apiDelayMs * 2);
      flows.dashboard_to_stage3_preview.push({
        navMs: Number((performance.now() - t4).toFixed(2)),
        ...summarizeRequests(mockServer.getTrace()),
      });

      // Flow 5: Approved Finalize -> Export
      await call('Page.navigate', {
        url: `${mockServer.baseUrl}/session/${SESSION_IDS.approvedExport}/stage3/preview`,
      });
      await until(
        () => evaluate(`document.body.innerText.includes('Xuất tài liệu')`),
        'approved receipt loaded',
      );
      mockServer.resetTrace();
      const t5 = performance.now();
      await evaluate(`(() => {
        const link = [...document.querySelectorAll('a')].find((a) => a.textContent.includes('Xuất tài liệu'));
        if (link) link.click();
      })()`);
      await until(
        () =>
          evaluate(
            `location.pathname.endsWith('/export') && document.body.innerText.includes('Bộ đề Approved Export')`,
          ),
        'export page loaded',
      );
      await delay(apiDelayMs * 2);
      flows.ext_finalize_to_export.push({
        navMs: Number((performance.now() - t5).toFixed(2)),
        ...summarizeRequests(mockServer.getTrace()),
      });

      // Control: Direct URL / F5 load on Stage 2
      mockServer.resetTrace();
      const t6 = performance.now();
      await call('Page.navigate', {
        url: `${mockServer.baseUrl}/session/${SESSION_IDS.analyzed}/stage2`,
      });
      await until(
        () =>
          evaluate(
            `location.pathname.endsWith('/stage2') && !!document.querySelector('button[type="submit"]')`,
          ),
        'direct stage2 loaded',
      );
      await delay(apiDelayMs * 2);
      flows.direct_url_stage2_control.push({
        navMs: Number((performance.now() - t6).toFixed(2)),
        ...summarizeRequests(mockServer.getTrace()),
      });
    }

    const summary = {};
    for (const [flowName, samples] of Object.entries(flows)) {
      summary[flowName] = {
        runs: samples.length,
        medianNavMs: median(samples.map((s) => s.navMs)),
        p95NavMs: percentile(samples.map((s) => s.navMs), 95),
        totalApiCalls: samples[0].totalApiCalls,
        totalApiCallsAcrossRuns: samples.reduce((sum, s) => sum + s.totalApiCalls, 0),
        minApiCalls: Math.min(...samples.map((s) => s.totalApiCalls)),
        maxApiCalls: Math.max(...samples.map((s) => s.totalApiCalls)),
        minSessionDetailGetCount: Math.min(...samples.map((s) => s.sessionDetailGetCount)),
        maxSessionDetailGetCount: Math.max(...samples.map((s) => s.sessionDetailGetCount)),
        unexpectedHttpErrors: samples.reduce((sum, s) => sum + s.unexpectedHttpErrors, 0),
        httpErrorRate: samples.reduce((sum, s) => sum + s.unexpectedHttpErrors, 0)
          / Math.max(1, samples.reduce((sum, s) => sum + s.totalApiCalls, 0)),
        expectedMissingReceipts: samples.reduce((sum, s) => sum + s.expectedMissingReceipts, 0),
        sessionDetailGetCount: samples[0].sessionDetailGetCount,
        duplicateSessionDetailGets: samples[0].duplicateSessionDetailGets,
        medianWaterfallSpanMs: median(samples.map((s) => s.waterfallSpanMs)),
        p95WaterfallSpanMs: percentile(samples.map((s) => s.waterfallSpanMs), 95),
        consistentSequencesAcrossRuns: samples.every(
          (s) => JSON.stringify(s.sequence) === JSON.stringify(samples[0].sequence),
        ),
        sampleSequence: samples[0].sequence,
      };
    }

    return {
      mode: 'frontend-production-build-cdp',
      timestampUtc: new Date().toISOString(),
      browser: path.basename(browserPath),
      bundleSource: 'frontend/dist (vite build)',
      simulatedApiDelayMs: apiDelayMs,
      runsPerFlow: runs,
      flows: summary,
    };
  } catch (err) {
    if (evaluate) {
      const snap = await evaluate('({ path: location.pathname, text: document.body.innerText.slice(0, 600) })').catch(() => null);
      console.error('DIAGNOSTIC SNAPSHOT:', JSON.stringify(snap));
    }
    console.error('DIAGNOSTIC TRACE:', JSON.stringify(mockServer.getTrace()));
    throw err;
  } finally {
    ws?.close();
    browser.kill();
    await mockServer.close();
    await rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
}

const args = parseArgs(process.argv.slice(2));
const report = await runBrowserFlows(args.runs, args.apiDelayMs);
const encoded = JSON.stringify(report, null, 2);
if (args.outJson) {
  await writeFile(args.outJson, `${encoded}\n`, 'utf8');
}
console.log(encoded);
