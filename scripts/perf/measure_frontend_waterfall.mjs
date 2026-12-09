/**
 * Production-build P0-03 & P1 animation/waterfall benchmark harness.
 *
 * Serves the built `frontend/dist` bundle over local HTTP, intercepts any
 * Supabase Auth network call via Chrome DevTools Protocol (Fetch domain) so
 * zero live cloud requests occur, serves deterministic `/api/*` JSON + SSE
 * fixtures with configurable simulated API latency, and records exact API
 * calls, navigation/animation checkpoints, CDP Tracing metrics, Blink
 * Performance counters, and rAF frame intervals in headless Edge/Chrome.
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const DIST_DIR = path.join(REPO_ROOT, 'frontend', 'dist');

const TIMEOUTS = Object.freeze({
  cdpCommandMs: 5000,
  initMs: 20000,
  readinessMs: 15000,
  flowMs: 60000,
  batchMs: 15 * 60 * 1000,
  cleanupMs: 10000,
});

const SESSION_IDS = {
  draft: '10000000-0000-4000-8000-000000000001',
  analyzed: '10000000-0000-4000-8000-000000000002',
  reviewed: '10000000-0000-4000-8000-000000000003',
  approvedExport: '10000000-0000-4000-8000-000000000004',
  p1Stage2: '10000000-0000-4000-8000-000000000005',
};

const SOURCE_Q_ID = '20000000-0000-4000-8000-000000000001';
const SOURCE_REV_ID = '30000000-0000-4000-8000-000000000001';
const VERSION_ID = '40000000-0000-4000-8000-000000000001';
const CONFIRMATION_ID = '50000000-0000-4000-8000-000000000001';
const JOB_SNAPSHOT_ID = '55000000-0000-4000-8000-000000000001';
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

function mean(values) {
  if (!values.length) return null;
  return Number((values.reduce((s, v) => s + v, 0) / values.length).toFixed(2));
}

function summarizeSeries(values) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!clean.length) return null;
  return {
    n: clean.length,
    min: Number(Math.min(...clean).toFixed(2)),
    median: median(clean),
    mean: mean(clean),
    p95: percentile(clean, 95),
    max: Number(Math.max(...clean).toFixed(2)),
  };
}

function parseArgs(argv) {
  const args = {
    suite: 'p0',
    runs: null,
    warmup: 1,
    apiDelayMs: 25,
    genDoneDelayMs: 300,
    versions: 3,
    questions: 4,
    viewportWidth: 1440,
    viewportHeight: 900,
    dpr: 1,
    reducedMotion: false,
    keyboard: false,
    includeControls: false,
    trace: true,
    diagnostics: false,
    outJson: '',
    distDir: DIST_DIR,
    compareDistDir: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--suite' && argv[i + 1]) {
      args.suite = argv[++i];
    } else if (token === '--runs' && argv[i + 1]) {
      args.runs = Number.parseInt(argv[++i], 10);
    } else if (token === '--warmup' && argv[i + 1]) {
      args.warmup = Number.parseInt(argv[++i], 10);
    } else if (token === '--api-delay-ms' && argv[i + 1]) {
      args.apiDelayMs = Number.parseFloat(argv[++i]);
    } else if (token === '--gen-done-delay-ms' && argv[i + 1]) {
      args.genDoneDelayMs = Number.parseFloat(argv[++i]);
    } else if (token === '--versions' && argv[i + 1]) {
      args.versions = Number.parseInt(argv[++i], 10);
    } else if (token === '--questions' && argv[i + 1]) {
      args.questions = Number.parseInt(argv[++i], 10);
    } else if (token === '--viewport' && argv[i + 1]) {
      const [w, h] = argv[++i].split('x').map((n) => Number.parseInt(n, 10));
      if (w > 0 && h > 0) {
        args.viewportWidth = w;
        args.viewportHeight = h;
      }
    } else if (token === '--dpr' && argv[i + 1]) {
      args.dpr = Number.parseFloat(argv[++i]);
    } else if (token === '--reduced-motion') {
      args.reducedMotion = true;
    } else if (token === '--keyboard') {
      args.keyboard = true;
    } else if (token === '--include-controls') {
      args.includeControls = true;
    } else if (token === '--no-trace') {
      args.trace = false;
    } else if (token === '--diagnostics') {
      args.diagnostics = true;
    } else if (token === '--dist-dir' && argv[i + 1]) {
      args.distDir = path.resolve(argv[++i]);
    } else if (token === '--compare-dist-dir' && argv[i + 1]) {
      args.compareDistDir = path.resolve(argv[++i]);
    } else if (token === '--out-json' && argv[i + 1]) {
      args.outJson = argv[++i];
    }
  }
  if (args.runs === null) {
    args.runs = args.suite === 'p1' ? 5 : 10;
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

function makeSourceQuestion(sessionId = SESSION_IDS.draft, index = 1) {
  const qUuid = `20000000-0000-4000-8000-0000000000${String(index).padStart(2, '0')}`;
  return {
    id: index === 1 ? SOURCE_Q_ID : qUuid,
    source_question_id: index === 1 ? SOURCE_Q_ID : qUuid,
    source_revision_id: SOURCE_REV_ID,
    session_id: sessionId,
    question_no: index,
    raw_content: `Cho hàm số $y = x^{${index + 1}} + ${index}x$. Tìm đạo hàm $y'(x)$ tại $x = ${index}$.`,
    options: [
      `$${index + 1}x^{${index}} + ${index}$`,
      `$${index}x^{${index}}$`,
      `$x^{${index + 1}}$`,
      `$${index + 2}$`,
    ],
    correct_key: 'A',
    solution_md: `Áp dụng công thức $(x^n)' = n x^{n-1}$, ta được $y' = ${index + 1}x^{${index}} + ${index}$.`,
    has_missing_answer: false,
    variation_modes: ['NUMERICAL'],
  };
}

function makeBlueprintSummary(ready = true, totalQuestions = 1) {
  return {
    is_ready: ready,
    total_questions: totalQuestions,
    questions_with_blueprint: ready ? totalQuestions : 0,
    confirmed_blueprints: ready ? totalQuestions : 0,
    supported_modes: ready
      ? [
          {
            id: 'NUMERICAL',
            label: 'Biến đổi tham số số học',
            description: 'Thay đổi hệ số số học nhưng giữ nguyên cấu trúc.',
            question_count: totalQuestions,
            is_available: true,
          },
        ]
      : null,
  };
}

function makeSessionDetail(id, overrideKind = null, { p1QuestionCount = 4 } = {}) {
  const kind = overrideKind
    || (id === SESSION_IDS.draft
      ? 'draft'
      : id === SESSION_IDS.analyzed || id === SESSION_IDS.p1Stage2
        ? 'analyzed'
        : id === SESSION_IDS.reviewed
          ? 'reviewed'
          : 'approved');
  const qCount = id === SESSION_IDS.p1Stage2 ? p1QuestionCount : 1;
  const sourceQuestions = Array.from({ length: qCount }, (_, idx) => makeSourceQuestion(id, idx + 1));
  const base = {
    id,
    user_id: USER_ID,
    subject: 'Toán',
    grade: 12,
    created_at: '2026-12-08T00:00:00Z',
    updated_at: '2026-12-08T00:00:00Z',
    source_revision: SOURCE_REV_ID,
    source_questions: sourceQuestions,
    exam_versions: [],
    generation_config: {
      n_versions: 1,
      generation_mode: 'ai_generation',
      shuffle_questions: true,
      shuffle_options: false,
      active_variation_modes: ['NUMERICAL'],
    },
    blueprint_summary: makeBlueprintSummary(true, qCount),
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
      blueprint_summary: makeBlueprintSummary(false, 1),
    };
  }
  if (kind === 'analyzed') {
    return {
      ...base,
      title: id === SESSION_IDS.p1Stage2 ? 'Bộ đề P1 Animation Benchmark' : 'Bộ đề Stage 2 Analyzed',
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
    supported_modes: makeBlueprintSummary(ready, 1).supported_modes,
  };
}

function makeReviewSnapshot(sessionId, numVersions = 3, numQuestions = 4) {
  const sources = Array.from({ length: numQuestions }, (_, qIdx) => {
    const qNo = qIdx + 1;
    const sq = makeSourceQuestion(sessionId, qNo);
    return {
      source_question_id: sq.source_question_id,
      question_no: qNo,
      source_revision_id: SOURCE_REV_ID,
      content: sq.raw_content,
      options: sq.options,
      correct_key: sq.correct_key,
      solution_md: sq.solution_md,
    };
  });

  const versions = Array.from({ length: numVersions }, (_, vIdx) => {
    const versionIndex = vIdx + 1;
    const versionCode = String(100 + versionIndex);
    const versionId = `40000000-0000-4000-8000-00000000000${versionIndex}`;
    const slots = sources.map((src, qIdx) => {
      const candId = `80000000-0000-4000-8000-00000000${String(versionIndex).padStart(2, '0')}${String(qIdx + 1).padStart(2, '0')}`;
      return {
        source_question_id: src.source_question_id,
        question_no: src.question_no,
        result_kind: 'AI_RESULT',
        candidate: {
          candidate_id: candId,
          status: 'pending_review',
          content: `Cho hàm số $y = ${versionIndex + 1}x^{${src.question_no + 1}} + ${versionIndex + src.question_no}x$. Tìm đạo hàm $y'(x)$ tại $x = ${src.question_no}$.`,
          options: [
            `$${(versionIndex + 1) * (src.question_no + 1)}x^{${src.question_no}} + ${versionIndex + src.question_no}$`,
            `$${versionIndex + 1}x^{${src.question_no}}$`,
            `$x^{${src.question_no + 1}}$`,
            `$${versionIndex + src.question_no + 2}$`,
          ],
          correct_key: 'A',
          solution_md: `Biến thể mã ${versionCode}: đạo hàm là $${(versionIndex + 1) * (src.question_no + 1)}x^{${src.question_no}} + ${versionIndex + src.question_no}$.`,
          has_warning: false,
          validation_report: { passed: true },
          validation_source: 'version_question',
          origin: 'ai_generated',
          is_reverted: false,
          updated_at: '2026-12-08T00:05:00Z',
        },
      };
    });
    return {
      version_index: versionIndex,
      version_code: versionCode,
      version_id: versionId,
      slots,
    };
  });

  const totalSlots = numVersions * numQuestions;
  return {
    session_id: sessionId,
    session_status: 'generated',
    read_only: false,
    generation_mode: 'ai_generation',
    confirmation_id: CONFIRMATION_ID,
    job_snapshot_id: JOB_SNAPSHOT_ID,
    confirmed_source_hash: 'a'.repeat(64),
    freshness_token: `fresh-${sessionId}-${numVersions}-${numQuestions}`,
    progress: {
      expected_slots: totalSlots,
      current_slots: totalSlots,
      approved_slots: 0,
      missing_slots: 0,
      ready: false,
    },
    sources,
    versions,
  };
}

function startLocalServer(
  apiDelayMs,
  { genDoneDelayMs = 300, p1Questions = 4, p1Versions = 3, distDir = DIST_DIR } = {},
) {
  const logs = [];
  let seq = 0;
  let stage1Confirmed = false;
  const activeSseConnections = new Set();
  const activeTimers = new Set();
  let p1State = {
    status: 'blueprinted',
    nVersions: p1Versions,
    nQuestions: p1Questions,
    generationMode: 'ai_generation',
    completedCount: 0,
    generationStartedAt: 0,
    runSeq: 0,
  };

  const resetTrace = () => {
    logs.length = 0;
    seq = 0;
  };

  const setStage1Confirmed = (flag) => {
    stage1Confirmed = flag;
  };

  const resetP1Session = ({ nVersions = p1Versions, nQuestions = p1Questions } = {}) => {
    for (const timer of activeTimers) clearTimeout(timer);
    activeTimers.clear();
    for (const sseRes of activeSseConnections) {
      try {
        sseRes.end();
      } catch {
        // Ignore already-closed SSE responses
      }
    }
    activeSseConnections.clear();
    p1State = {
      status: 'blueprinted',
      nVersions,
      nQuestions,
      generationMode: 'ai_generation',
      completedCount: 0,
      generationStartedAt: 0,
      runSeq: p1State.runSeq + 1,
    };
  };

  const readRequestBody = (req) =>
    new Promise((resolve) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        try {
          resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null);
        } catch {
          resolve(null);
        }
      });
      req.on('error', () => resolve(null));
    });

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (pathname.startsWith('/api/')) {
      const started = performance.now();

      const eventsMatch = /^\/api\/sessions\/([^/]+)\/events$/.exec(pathname);
      if (eventsMatch && req.method === 'GET') {
        const sid = eventsMatch[1];
        const total = p1State.nVersions * p1State.nQuestions;
        const logIdx = logs.length;
        logs.push({
          seq: ++seq,
          method: req.method,
          path: pathname,
          query: reqUrl.search,
          status: 200,
          startMs: Number(started.toFixed(2)),
          endMs: Number(started.toFixed(2)),
          durationMs: 0,
        });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
        });
        activeSseConnections.add(res);

        const thisRun = p1State.runSeq;
        const half = Math.max(1, Math.floor(total / 2));
        const progressDelay = Math.max(40, Math.floor(genDoneDelayMs / 3));
        const doneDelay = Math.max(80, genDoneDelayMs);

        const tProg = setTimeout(() => {
          activeTimers.delete(tProg);
          if (p1State.runSeq !== thisRun || res.writableEnded) return;
          p1State.completedCount = half;
          const payload = JSON.stringify({
            event_id: 1,
            percent_complete: Math.round((half / total) * 100),
            completed_count: half,
            total_count: total,
            message: 'Đang tạo các câu biến thể...',
          });
          res.write(`id: 1\nevent: progress\ndata: ${payload}\n\n`);
        }, progressDelay);
        activeTimers.add(tProg);

        const tDone = setTimeout(() => {
          activeTimers.delete(tDone);
          if (p1State.runSeq !== thisRun || res.writableEnded) return;
          p1State.completedCount = total;
          p1State.status = 'generated';
          const payload = JSON.stringify({
            event_id: 2,
            session_status: 'generated',
            status: 'generated',
            percent_complete: 100,
            completed_count: total,
            total_count: total,
            stream_epoch: `epoch-${thisRun}`,
            message: 'Hoàn tất quá trình sinh các mã đề!',
          });
          res.write(`id: 2\nevent: done\ndata: ${payload}\n\n`);
          const ended = performance.now();
          if (logs[logIdx]) {
            logs[logIdx].endMs = Number(ended.toFixed(2));
            logs[logIdx].durationMs = Number((ended - started).toFixed(2));
          }
        }, doneDelay);
        activeTimers.add(tDone);

        req.on('close', () => {
          clearTimeout(tProg);
          clearTimeout(tDone);
          activeTimers.delete(tProg);
          activeTimers.delete(tDone);
          activeSseConnections.delete(res);
        });
        return;
      }

      const bodyData = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readRequestBody(req) : null;
      if (apiDelayMs > 0) {
        await new Promise((r) => setTimeout(r, apiDelayMs));
      }

      const sendJson = (status, body, extraHeaders = {}) => {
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
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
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

      const configMatch = /^\/api\/sessions\/([^/]+)\/config$/.exec(pathname);
      if (configMatch && req.method === 'POST') {
        if (bodyData?.n_versions) p1State.nVersions = Number(bodyData.n_versions);
        if (bodyData?.generation_mode) p1State.generationMode = bodyData.generation_mode;
        p1State.status = 'configured';
        return sendJson(200, {
          session_id: configMatch[1],
          status: 'configured',
          n_versions: p1State.nVersions,
          generation_mode: p1State.generationMode,
        });
      }

      const generateMatch = /^\/api\/sessions\/([^/]+)\/generate$/.exec(pathname);
      if (generateMatch && req.method === 'POST') {
        p1State.status = 'generating';
        p1State.completedCount = 0;
        p1State.generationStartedAt = performance.now();
        return sendJson(202, {
          session_id: generateMatch[1],
          status: 'generating',
          lazy: false,
        });
      }

      const ticketMatch = /^\/api\/sessions\/([^/]+)\/events\/ticket$/.exec(pathname);
      if (ticketMatch && req.method === 'POST') {
        return sendJson(200, {
          ticket: `mock-ticket-${p1State.runSeq}`,
          expires_at: '2026-12-31T23:59:59Z',
        }, { 'Cache-Control': 'no-store' });
      }

      const genSnapMatch = /^\/api\/sessions\/([^/]+)\/generation-snapshot$/.exec(pathname);
      if (genSnapMatch && req.method === 'GET') {
        const total = p1State.nVersions * p1State.nQuestions;
        const qStatuses = {};
        for (let v = 1; v <= p1State.nVersions; v += 1) {
          for (let q = 1; q <= p1State.nQuestions; q += 1) {
            if (p1State.status === 'generated') {
              qStatuses[`${v}-${q}`] = { status: 'done', message: 'Đã lưu câu hỏi.' };
            }
          }
        }
        return sendJson(200, {
          session_id: genSnapMatch[1],
          session_status: p1State.status,
          status: p1State.status,
          snapshot_id: JOB_SNAPSHOT_ID,
          generation_error_code: null,
          progress: {
            completed_count: p1State.status === 'generated' ? total : p1State.completedCount,
            total_count: total,
            percent_complete: p1State.status === 'generated' ? 100 : Math.round((p1State.completedCount / total) * 100),
            message: p1State.status === 'generated' ? 'Hoàn tất.' : 'Tiến trình sinh đề.',
          },
          question_statuses: qStatuses,
          stream_epoch: `epoch-${p1State.runSeq}`,
          resume_after_event_id: p1State.status === 'generated' ? 2 : 0,
        }, { 'Cache-Control': 'no-store' });
      }

      const reviewSnapMatch = /^\/api\/sessions\/([^/]+)\/review\/snapshot$/.exec(pathname);
      if (reviewSnapMatch && req.method === 'GET') {
        const sid = reviewSnapMatch[1];
        const snap = makeReviewSnapshot(sid, p1State.nVersions, p1State.nQuestions);
        return sendJson(200, snap, { 'Cache-Control': 'no-store' });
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
        if (sid === SESSION_IDS.p1Stage2) {
          const detail = makeSessionDetail(sid, p1State.status === 'blueprinted' ? 'analyzed' : p1State.status, {
            p1QuestionCount: p1State.nQuestions,
          });
          detail.status = p1State.status;
          if (p1State.status !== 'blueprinted') {
            detail.generation_config = {
              n_versions: p1State.nVersions,
              generation_mode: p1State.generationMode,
              shuffle_questions: true,
              shuffle_options: false,
              active_variation_modes: ['NUMERICAL'],
            };
          }
          return sendJson(200, detail, { 'Cache-Control': 'private, no-store' });
        }
        return sendJson(200, makeSessionDetail(sid));
      }

      return sendJson(404, { detail: `Unhandled mock endpoint: ${req.method} ${pathname}` });
    }

    const resolvedDist = path.resolve(distDir);
    let filePath = path.join(resolvedDist, pathname === '/' ? 'index.html' : pathname);
    if (!filePath.startsWith(resolvedDist) || !existsSync(filePath) || pathname === '/') {
      filePath = path.join(resolvedDist, 'index.html');
    } else {
      const ext = path.extname(filePath);
      if (!ext) filePath = path.join(resolvedDist, 'index.html');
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
        close: () =>
          new Promise((done) => {
            for (const timer of activeTimers) clearTimeout(timer);
            activeTimers.clear();
            for (const sseRes of activeSseConnections) {
              try {
                sseRes.end();
              } catch {
                // Ignore closed streams
              }
            }
            activeSseConnections.clear();
            const timer = setTimeout(() => {
              server.closeAllConnections?.();
              done();
            }, 3000);
            server.closeAllConnections?.();
            server.close(() => {
              clearTimeout(timer);
              done();
            });
          }),
        getTrace: () => [...logs],
        resetTrace,
        setStage1Confirmed,
        resetP1Session,
        getP1State: () => ({ ...p1State }),
      });
    });
  });
}

const delay = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason || new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

function withTimeout(promise, ms, label, abortController = null, signal = null) {
  if (signal?.aborted) {
    return Promise.reject(signal.reason || new Error(`Aborted in: ${label}`));
  }
  let timer;
  let onAbort;
  const timeoutPromise = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason || new Error(`Aborted in: ${label}`));
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      const err = new Error(`Timeout (${ms}ms) in: ${label}`);
      if (abortController && !abortController.signal.aborted) {
        abortController.abort(err);
      }
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
  });
}

async function until(fn, label, timeoutMs = TIMEOUTS.readinessMs, signal = null) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (signal?.aborted) {
      throw signal.reason || new Error(`Aborted waiting for: ${label}`);
    }
    const remaining = Math.max(1, deadline - Date.now());
    const val = await withTimeout(Promise.resolve().then(fn), remaining, `${label} [eval]`, null, signal);
    if (val) return val;
    const sleepMs = Math.min(50, Math.max(1, deadline - Date.now()));
    await delay(sleepMs, signal);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

function killSpawnedBrowser(browser) {
  if (!browser || browser.exitCode !== null || browser.signalCode !== null) return;
  const pid = browser.pid;
  try {
    browser.kill('SIGKILL');
  } catch {
    // Ignore
  }
  if (process.platform === 'win32' && pid) {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        timeout: 3000,
      });
    } catch {
      // Process already exited
    }
  }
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

function createP1ProbeScript(enableDiagnostics) {
  return `(() => {
    const state = {
      marks: {},
      events: [],
      requests: [],
      longTasks: [],
      raf: { active: null, s05Intervals: [], s06Intervals: [], lastTs: null },
      counters: {
        s05: { getBoundingClientRect: 0, devicePixelRatioReads: 0, canvasDimReads: 0, canvasDimWrites: 0, frames: 0 },
        s06: { offsetWidthReads: 0, offsetHeightReads: 0, geometryReads: 0, styleWrites: 0, datasetWrites: 0, frames: 0 },
      },
      diagWindow: null,
      handoff: { started: 0, completed: 0, cancelled: 0, consumed: 0, expiredOrRejected: 0, fallbackFetch: 0 },
    };
    window.__p1Probe = state;

    const mark = (name, extra = null) => {
      const t = Number(performance.now().toFixed(3));
      if (state.marks[name] === undefined) state.marks[name] = t;
      try { performance.mark('p1:' + name); } catch {}
      state.events.push({ name, t, ...(extra ? { extra } : {}) });
      return t;
    };
    state.mark = mark;

    // Long task observer
    try {
      const ltObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          state.longTasks.push({
            name: entry.name,
            startTime: Number(entry.startTime.toFixed(2)),
            duration: Number(entry.duration.toFixed(2)),
          });
        }
      });
      ltObs.observe({ entryTypes: ['longtask'] });
    } catch {}

    // Track SPA navigation (pushState / replaceState)
    for (const fnName of ['pushState', 'replaceState']) {
      const orig = history[fnName];
      history[fnName] = function wrappedHistory(...args) {
        const res = orig.apply(this, args);
        const url = String(args[2] ?? location.pathname);
        if (/\\/stage3$/.test(url)) {
          mark('navigationToStage3', { method: fnName, url });
        } else if (/\\/stage2$/.test(url)) {
          mark('navigationToStage2', { method: fnName, url });
        } else if (/\\/stage1$/.test(url)) {
          mark('navigationToStage1', { method: fnName, url });
        }
        return res;
      };
    }

    // Track XHR requests on the exact same monotonic page clock
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    const origAbort = XMLHttpRequest.prototype.abort;
    XMLHttpRequest.prototype.open = function wrappedOpen(method, url, ...rest) {
      this.__p1Meta = { method: String(method || 'GET').toUpperCase(), url: String(url || '') };
      return origOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.abort = function wrappedAbort(...rest) {
      if (this.__p1Req) {
        this.__p1Req.aborted = true;
        this.__p1Req.endMs = Number(performance.now().toFixed(3));
        if (this.__p1Req.url.includes('/review/snapshot')) {
          mark('snapshotReqAborted');
        }
      }
      return origAbort.apply(this, rest);
    };
    XMLHttpRequest.prototype.send = function wrappedSend(...rest) {
      const meta = this.__p1Meta;
      if (meta && meta.url.includes('/api/')) {
        const reqInfo = {
          method: meta.method,
          url: meta.url,
          startMs: Number(performance.now().toFixed(3)),
          endMs: null,
          status: null,
          aborted: false,
        };
        this.__p1Req = reqInfo;
        state.requests.push(reqInfo);
        if (meta.url.includes('/review/snapshot')) {
          mark('snapshotReqStart');
        }
        this.addEventListener('loadend', () => {
          reqInfo.endMs = Number(performance.now().toFixed(3));
          reqInfo.status = this.status;
          if (meta.url.includes('/review/snapshot') && !reqInfo.aborted) {
            mark('snapshotReqEnd', { status: this.status });
          }
          if (meta.url.includes('/generation-snapshot') && this.status === 200) {
            try {
              const parsed = JSON.parse(this.responseText || '{}');
              const st = parsed.session_status || parsed.status;
              if (st === 'generated') mark('authoritativeGenReady');
            } catch {}
          }
        }, { once: true });
      }
      return origSend.apply(this, rest);
    };

    // Dedicated rAF interval sampler (used only when --no-trace is passed; when tracing is active,
    // Chromium's own BeginMainThreadFrame / FireAnimationFrame trace events give zero-overhead frame intervals)
    let rafToken = 0;
    const sampleRaf = (ts) => {
      if (!state.raf.active) return;
      if (state.raf.lastTs !== null) {
        const dt = Number((ts - state.raf.lastTs).toFixed(3));
        if (state.raf.active === 's05') state.raf.s05Intervals.push(dt);
        else if (state.raf.active === 's06') state.raf.s06Intervals.push(dt);
      }
      state.raf.lastTs = ts;
      rafToken = requestAnimationFrame(sampleRaf);
    };
    state.startWindow = (bucket, useRafFallback = false) => {
      mark(bucket + 'WindowStart');
      if (useRafFallback) {
        state.raf.active = bucket;
        state.raf.lastTs = null;
        if (rafToken) cancelAnimationFrame(rafToken);
        rafToken = requestAnimationFrame(sampleRaf);
      }
    };
    state.stopWindow = (bucket) => {
      if (state.raf.active === bucket) {
        state.raf.active = null;
        if (rafToken) cancelAnimationFrame(rafToken);
        rafToken = 0;
      }
      mark(bucket + 'WindowEnd');
    };

    const checkInteractiveControl = (el) => {
      if (!el) return { ready: false, reason: 'missing' };
      const style = getComputedStyle(el);
      if (el.disabled || el.closest('[inert]') || style.visibility === 'hidden' || Number(style.opacity) < 0.99) {
        return { ready: false, reason: 'disabled-or-hidden' };
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return { ready: false, reason: 'zero-rect' };
      }
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      if (!hit || (hit !== el && !el.contains(hit))) {
        return { ready: false, reason: 'occluded', hitTag: hit?.tagName || null };
      }
      const prevActive = document.activeElement;
      el.focus({ preventScroll: true });
      const focused = document.activeElement === el;
      if (focused && prevActive && prevActive !== el && prevActive !== document.body && typeof prevActive.focus === 'function') {
        prevActive.focus({ preventScroll: true });
      }
      return { ready: focused, reason: focused ? 'ok' : 'focus-failed' };
    };

    const checkCheckpoints = () => {
      const s05Screen = document.querySelector('[data-s05-screen]');
      if (s05Screen) {
        mark('s05Mounted');
        if (s05Screen.getAttribute('data-s05-ready') === 'true') mark('s05ReadyAttr');
        if (s05Screen.getAttribute('data-s05-leaving') === 'true') mark('s05ExitStart');
      }

      const reviewRoot = document.querySelector('[data-review-phase]');
      if (reviewRoot) {
        const phase = reviewRoot.getAttribute('data-review-phase');
        const scene = reviewRoot.querySelector('[data-review-scene]');
        if (scene) mark('destinationContentVisible');
        if (phase === 'chrome') mark('s06ChromeStart');
        if (phase === 'scene') {
          if (state.marks.s06SceneStart === undefined) {
            state.diagWindow = 's06';
          }
          mark('s06SceneStart');
          if (!state.marks.reviewChromeReady) {
            const navBtn = reviewRoot.querySelector('[data-review-nav-q="1"]');
            if (checkInteractiveControl(navBtn).ready) {
              mark('reviewChromeReady');
            }
          }
        }
        const paper = reviewRoot.querySelector('[data-review-paper-content]');
        if (paper && !paper.hasAttribute('inert') && paper.getAttribute('aria-hidden') !== 'true') {
          if (Number(getComputedStyle(paper).opacity) >= 0.99) {
            mark('sourcePaperReadable');
          }
        }
        const mirror = reviewRoot.querySelector('[data-review-mirror-content]');
        if (mirror && !mirror.hasAttribute('inert') && mirror.getAttribute('aria-hidden') !== 'true') {
          const ms = getComputedStyle(mirror);
          if (Number(ms.opacity) >= 0.99 && (ms.maskImage === 'none' || !ms.maskImage)) {
            mark('mirrorPaperReadable');
            if (!state.marks.reviewActionReady) {
              const approveBtn = reviewRoot.querySelector('[data-review-inline-approve]');
              if (checkInteractiveControl(approveBtn).ready) {
                mark('reviewActionReady');
              }
            }
          }
        }
        if (phase === 'complete') {
          if (state.diagWindow === 's06') state.diagWindow = null;
          if (!state.marks.reviewChromeReady) {
            const navBtn = reviewRoot.querySelector('[data-review-nav-q="1"]');
            if (checkInteractiveControl(navBtn).ready) mark('reviewChromeReady');
          }
          if (!state.marks.reviewActionReady) {
            const approveBtn = reviewRoot.querySelector('[data-review-inline-approve]');
            if (checkInteractiveControl(approveBtn).ready) mark('reviewActionReady');
          }
          mark('sceneComplete');
        }
      }
    };

    const obs = new MutationObserver(() => checkCheckpoints());
    const startObserving = () => {
      if (document.documentElement) {
        obs.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-s05-ready', 'data-s05-leaving', 'data-review-phase', 'inert', 'aria-hidden'],
        });
      }
    };
    if (document.documentElement) startObserving();
    else document.addEventListener('DOMContentLoaded', startObserving, { once: true });

    if (${enableDiagnostics ? 'true' : 'false'}) {
      const origRect = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function wrappedRect(...a) {
        if (state.diagWindow === 's05' && this.classList?.contains('s05-artwork')) {
          state.counters.s05.getBoundingClientRect += 1;
        } else if (state.diagWindow === 's06') {
          state.counters.s06.geometryReads += 1;
        }
        return origRect.apply(this, a);
      };
      const origOffsetW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
      if (origOffsetW?.get) {
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
          configurable: true,
          get() {
            if (state.diagWindow === 's06') {
              state.counters.s06.offsetWidthReads += 1;
              state.counters.s06.geometryReads += 1;
            }
            return origOffsetW.get.call(this);
          },
        });
      }
      const origOffsetH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
      if (origOffsetH?.get) {
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
          configurable: true,
          get() {
            if (state.diagWindow === 's06') {
              state.counters.s06.offsetHeightReads += 1;
              state.counters.s06.geometryReads += 1;
            }
            return origOffsetH.get.call(this);
          },
        });
      }
      const origSetProp = CSSStyleDeclaration.prototype.setProperty;
      CSSStyleDeclaration.prototype.setProperty = function wrappedSetProp(prop, val, prio) {
        if (state.diagWindow === 's06') state.counters.s06.styleWrites += 1;
        return origSetProp.call(this, prop, val, prio);
      };
      const origRemProp = CSSStyleDeclaration.prototype.removeProperty;
      CSSStyleDeclaration.prototype.removeProperty = function wrappedRemProp(prop) {
        if (state.diagWindow === 's06') state.counters.s06.styleWrites += 1;
        return origRemProp.call(this, prop);
      };
      for (const prop of ['opacity', 'transform', 'maskImage', 'webkitMaskImage', 'background']) {
        const desc = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, prop);
        if (desc?.set) {
          Object.defineProperty(CSSStyleDeclaration.prototype, prop, {
            configurable: true,
            get: desc.get,
            set(v) {
              if (state.diagWindow === 's06') state.counters.s06.styleWrites += 1;
              return desc.set.call(this, v);
            },
          });
        }
      }
      const dprDesc = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
      if (dprDesc?.get) {
        Object.defineProperty(window, 'devicePixelRatio', {
          configurable: true,
          get() {
            if (state.diagWindow === 's05') state.counters.s05.devicePixelRatioReads += 1;
            return dprDesc.get.call(window);
          },
        });
      }
      for (const dim of ['width', 'height']) {
        const desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, dim);
        if (desc?.get && desc?.set) {
          Object.defineProperty(HTMLCanvasElement.prototype, dim, {
            configurable: true,
            get() {
              if (state.diagWindow === 's05' && this.classList?.contains('s05-canvas')) {
                state.counters.s05.canvasDimReads += 1;
              }
              return desc.get.call(this);
            },
            set(v) {
              if (state.diagWindow === 's05' && this.classList?.contains('s05-canvas')) {
                state.counters.s05.canvasDimWrites += 1;
              }
              return desc.set.call(this, v);
            },
          });
        }
      }
      const origSetAttr = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function wrappedSetAttr(name, val) {
        if (state.diagWindow === 's06' && name === 'data-review-scene-time') {
          state.counters.s06.datasetWrites += 1;
        }
        return origSetAttr.call(this, name, val);
      };
    }

    state.resetForRun = () => {
      state.marks = {};
      state.events = [];
      state.requests = [];
      state.longTasks = [];
      state.raf = { active: null, s05Intervals: [], s06Intervals: [], lastTs: null };
      state.counters = {
        s05: { getBoundingClientRect: 0, devicePixelRatioReads: 0, canvasDimReads: 0, canvasDimWrites: 0, frames: 0 },
        s06: { offsetWidthReads: 0, offsetHeightReads: 0, geometryReads: 0, styleWrites: 0, datasetWrites: 0, frames: 0 },
      };
      state.diagWindow = null;
      state.handoff = { started: 0, completed: 0, cancelled: 0, consumed: 0, expiredOrRejected: 0, fallbackFetch: 0 };
    };
  })();`;
}

function summarizeIntervals(intervals) {
  if (!intervals?.length) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  return {
    frameCount: intervals.length,
    medianMs: median(intervals),
    meanMs: mean(intervals),
    p95Ms: percentile(intervals, 95),
    p99Ms: percentile(intervals, 99),
    maxMs: Number(sorted.at(-1).toFixed(2)),
    gt20msCount: intervals.filter((v) => v > 20).length,
    gt33msCount: intervals.filter((v) => v > 33.4).length,
    gt50msCount: intervals.filter((v) => v > 50).length,
  };
}

function mergeIntervalsUs(intervals) {
  if (!intervals.length) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curS, curE] = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const [s, e] = sorted[i];
    if (s <= curE) {
      if (e > curE) curE = e;
    } else {
      total += curE - curS;
      curS = s;
      curE = e;
    }
  }
  total += curE - curS;
  return total;
}

function subtractIntervalsUs(baseIntervals, subIntervals) {
  if (!baseIntervals.length) return 0;
  if (!subIntervals.length) return mergeIntervalsUs(baseIntervals);
  const sortedBase = [];
  for (const [s, e] of [...baseIntervals].sort((a, b) => a[0] - b[0])) {
    if (!sortedBase.length || s > sortedBase.at(-1)[1]) sortedBase.push([s, e]);
    else if (e > sortedBase.at(-1)[1]) sortedBase.at(-1)[1] = e;
  }
  const sortedSub = [];
  for (const [s, e] of [...subIntervals].sort((a, b) => a[0] - b[0])) {
    if (!sortedSub.length || s > sortedSub.at(-1)[1]) sortedSub.push([s, e]);
    else if (e > sortedSub.at(-1)[1]) sortedSub.at(-1)[1] = e;
  }

  let total = 0;
  for (const [bs, be] of sortedBase) {
    let cursor = bs;
    for (const [ss, se] of sortedSub) {
      if (se <= cursor) continue;
      if (ss >= be) break;
      if (ss > cursor) total += ss - cursor;
      cursor = Math.max(cursor, Math.min(be, se));
    }
    if (cursor < be) total += be - cursor;
  }
  return total;
}

function analyzeTraceWindow(events, startMarkName, endMarkName) {
  if (!events?.length) return null;
  let targetPid = null;
  let targetTid = null;
  let startTs = null;
  let endTs = null;

  for (const ev of events) {
    if (ev.name === `p1:${startMarkName}` && startTs === null) {
      targetPid = ev.pid;
      targetTid = ev.tid;
      startTs = ev.ts;
    }
    if (ev.name === `p1:${endMarkName}`) {
      endTs = ev.ts;
    }
  }
  if (startTs === null || endTs === null || endTs <= startTs) return null;

  const mainEvents = [];
  const openBegins = new Map();
  for (const ev of events) {
    if (ev.pid !== targetPid || ev.tid !== targetTid) continue;
    if (ev.ph === 'X' && typeof ev.dur === 'number') {
      const s = Math.max(startTs, ev.ts);
      const e = Math.min(endTs, ev.ts + ev.dur);
      if (e > s) mainEvents.push({ name: ev.name, s, e, dur: e - s, args: ev.args });
    } else if (ev.ph === 'B') {
      const stack = openBegins.get(ev.name) || [];
      stack.push({ ts: ev.ts, args: ev.args });
      openBegins.set(ev.name, stack);
    } else if (ev.ph === 'E') {
      const stack = openBegins.get(ev.name);
      if (stack?.length) {
        const b = stack.pop();
        const s = Math.max(startTs, b.ts);
        const e = Math.min(endTs, ev.ts);
        if (e > s) mainEvents.push({ name: ev.name, s, e, dur: e - s, args: b.args || ev.args });
      }
    }
  }

  const styleNames = new Set(['UpdateLayoutTree', 'RecalculateStyles']);
  const layoutNames = new Set(['Layout']);
  const paintNames = new Set(['Paint', 'PrePaint', 'Layerize', 'PaintImage', 'CompositeLayers', 'Commit']);
  const scriptNames = new Set([
    'EvaluateScript', 'FunctionCall', 'v8.callFunction', 'V8.Execute',
    'TimerFire', 'FireAnimationFrame', 'EventDispatch', 'XHRLoad',
    'XHRReadyStateChange', 'MajorGC', 'MinorGC',
  ]);

  const styleIntervals = [];
  const layoutIntervals = [];
  const paintIntervals = [];
  const scriptIntervals = [];
  const rafEvents = [];
  const longTasks = [];

  for (const ev of mainEvents) {
    const iv = [ev.s, ev.e];
    if (styleNames.has(ev.name)) styleIntervals.push(iv);
    if (layoutNames.has(ev.name)) layoutIntervals.push(iv);
    if (paintNames.has(ev.name)) paintIntervals.push(iv);
    if (scriptNames.has(ev.name)) scriptIntervals.push(iv);
    if (ev.name === 'FireAnimationFrame') rafEvents.push(ev);
    if (ev.name === 'RunTask' && ev.dur >= 50000) {
      longTasks.push(Number((ev.dur / 1000).toFixed(2)));
    }
  }

  const nonScriptIntervals = [...styleIntervals, ...layoutIntervals, ...paintIntervals];
  const styleUs = mergeIntervalsUs(styleIntervals);
  const layoutUs = mergeIntervalsUs(layoutIntervals);
  const paintUs = mergeIntervalsUs(paintIntervals);
  const scriptingUs = subtractIntervalsUs(scriptIntervals, nonScriptIntervals);

  const layoutInsideRafCount = layoutIntervals.filter(([ls, le]) =>
    rafEvents.some((r) => ls >= r.s && le <= r.e),
  ).length;
  const styleInsideRafCount = styleIntervals.filter(([ss, se]) =>
    rafEvents.some((r) => ss >= r.s && se <= r.e),
  ).length;

  const rafDursMs = rafEvents.map((r) => Number((r.dur / 1000).toFixed(3)));
  const beginFrameTs = mainEvents
    .filter((ev) => ev.name === 'BeginMainThreadFrame')
    .map((ev) => ev.s)
    .sort((a, b) => a - b);
  const frameSource = beginFrameTs.length >= 2
    ? beginFrameTs
    : rafEvents.map((r) => r.s).sort((a, b) => a - b);
  const frameIntervals = [];
  for (let i = 1; i < frameSource.length; i += 1) {
    const dtMs = (frameSource[i] - frameSource[i - 1]) / 1000;
    if (dtMs > 1) frameIntervals.push(Number(dtMs.toFixed(3)));
  }

  const styleBuckets = { p0_2200: [0, 0, 0], p2200_2700: [0, 0, 0], p2700_4100: [0, 0, 0], p4100_end: [0, 0, 0] };
  for (const ev of mainEvents) {
    if (!styleNames.has(ev.name)) continue;
    const relMs = (ev.s - startTs) / 1000;
    const elems = ev.args?.elementCount ?? 0;
    const key = relMs < 2200 ? 'p0_2200' : relMs < 2700 ? 'p2200_2700' : relMs < 4100 ? 'p2700_4100' : 'p4100_end';
    styleBuckets[key][0] += 1;
    styleBuckets[key][1] += ev.dur / 1000;
    styleBuckets[key][2] += elems;
  }
  const stylePhaseBreakdown = Object.fromEntries(
    Object.entries(styleBuckets).map(([k, [count, ms, elems]]) => [
      k,
      { count, ms: Number(ms.toFixed(2)), avgElems: count ? Math.round(elems / count) : 0 },
    ]),
  );

  return {
    windowDurationMs: Number(((endTs - startTs) / 1000).toFixed(2)),
    scriptingMs: Number((scriptingUs / 1000).toFixed(2)),
    recalcStyleMs: Number((styleUs / 1000).toFixed(2)),
    recalcStyleCount: styleIntervals.length,
    styleInsideRafCount,
    stylePhaseBreakdown,
    layoutMs: Number((layoutUs / 1000).toFixed(2)),
    layoutCount: layoutIntervals.length,
    layoutInsideRafCount,
    paintMs: Number((paintUs / 1000).toFixed(2)),
    paintCount: paintIntervals.length,
    longTaskCount: longTasks.length,
    longTasksMs: longTasks,
    rafCallbackCount: rafEvents.length,
    rafCallbackDurationMedianMs: median(rafDursMs),
    rafCallbackDurationP95Ms: percentile(rafDursMs, 95),
    rafCallbackDurationMaxMs: rafDursMs.length ? Number(Math.max(...rafDursMs).toFixed(3)) : null,
    frameIntervals: summarizeIntervals(frameIntervals),
  };
}

function metricsMap(result) {
  const map = {};
  for (const item of result?.metrics || []) {
    map[item.name] = item.value;
  }
  return map;
}

function metricsDelta(before, after) {
  if (!before || !after) return null;
  const diffSecMs = (k) =>
    before[k] !== undefined && after[k] !== undefined
      ? Number(((after[k] - before[k]) * 1000).toFixed(2))
      : null;
  const diffCount = (k) =>
    before[k] !== undefined && after[k] !== undefined ? Math.round(after[k] - before[k]) : null;
  return {
    scriptDurationMs: diffSecMs('ScriptDuration'),
    recalcStyleDurationMs: diffSecMs('RecalcStyleDuration'),
    layoutDurationMs: diffSecMs('LayoutDuration'),
    taskDurationMs: diffSecMs('TaskDuration'),
    recalcStyleCount: diffCount('RecalcStyleCount'),
    layoutCount: diffCount('LayoutCount'),
  };
}

async function createCdpSession(
  args,
  mockServer,
  batchSignal,
  { enableProbe = false, initScript = '' } = {},
) {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error('Headless Chrome/Edge binary not found on host.');
  }

  const projectRef = await readSupabaseProjectRef();
  const profileDir = await mkdtemp(path.join(os.tmpdir(), 'ies-perf-'));
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      `--window-size=${args.viewportWidth},${args.viewportHeight}`,
      `--force-device-scale-factor=${args.dpr}`,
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
  let tracingActive = false;
  let traceChunks = [];
  let traceCompleteResolver = null;
  const pending = new Map();
  let msgId = 0;

  const call = (method, params = {}, timeoutMs = TIMEOUTS.cdpCommandMs) =>
    new Promise((resolve, reject) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error(`CDP WebSocket is not open for ${method}`));
        return;
      }
      if (batchSignal?.aborted) {
        reject(batchSignal.reason || new Error('Batch aborted'));
        return;
      }
      const key = ++msgId;
      const timer = setTimeout(() => {
        if (pending.has(key)) {
          pending.delete(key);
          reject(new Error(`CDP command timeout (${timeoutMs}ms): ${method}`));
        }
      }, timeoutMs);
      pending.set(key, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      try {
        ws.send(JSON.stringify({ id: key, method, params }));
      } catch (err) {
        clearTimeout(timer);
        pending.delete(key);
        reject(err);
      }
    });

  const rejectAllPending = (reason) => {
    for (const [k, p] of pending.entries()) {
      pending.delete(k);
      p.reject(reason);
    }
  };

  const onBatchAbortPending = () => {
    rejectAllPending(batchSignal?.reason || new Error('Batch aborted'));
  };
  batchSignal?.addEventListener('abort', onBatchAbortPending, { once: true });

  const init = async (initSignal) => {
    const port = await until(async () => {
      try {
        const txt = await readFile(path.join(profileDir, 'DevToolsActivePort'), 'utf8');
        return txt.split('\n')[0].trim();
      } catch {
        return null;
      }
    }, 'DevToolsActivePort', TIMEOUTS.initMs, initSignal);

    const fetchSignal = initSignal
      ? AbortSignal.any([initSignal, AbortSignal.timeout(TIMEOUTS.cdpCommandMs)])
      : AbortSignal.timeout(TIMEOUTS.cdpCommandMs);
    const targetRes = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
      method: 'PUT',
      signal: fetchSignal,
    });
    const target = await targetRes.json();

    ws = new WebSocket(target.webSocketDebuggerUrl);
    ws.addEventListener('close', () => {
      rejectAllPending(new Error('CDP WebSocket closed'));
      if (traceCompleteResolver) {
        traceCompleteResolver();
        traceCompleteResolver = null;
      }
    });
    ws.addEventListener('error', (err) => {
      rejectAllPending(err?.error || new Error('CDP WebSocket error'));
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
      if (msg.method === 'Tracing.dataCollected') {
        if (Array.isArray(msg.params?.value)) {
          traceChunks.push(...msg.params.value);
        }
        return;
      }
      if (msg.method === 'Tracing.tracingComplete') {
        tracingActive = false;
        if (traceCompleteResolver) {
          traceCompleteResolver();
          traceCompleteResolver = null;
        }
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
      if (initSignal?.aborted) {
        reject(initSignal.reason || new Error('Aborted during WebSocket connect'));
        return;
      }
      const onOpen = () => {
        initSignal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onError = (err) => {
        initSignal?.removeEventListener('abort', onAbort);
        reject(err);
      };
      const onAbort = () => {
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
        reject(initSignal.reason || new Error('Aborted during WebSocket connect'));
      };
      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError, { once: true });
      initSignal?.addEventListener('abort', onAbort, { once: true });
    });

    await call('Page.enable');
    await call('Performance.enable');
    await call('Emulation.setDeviceMetricsOverride', {
      width: args.viewportWidth,
      height: args.viewportHeight,
      deviceScaleFactor: args.dpr,
      mobile: false,
    });
    if (args.reducedMotion) {
      await call('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
      });
    }
    if (initScript) {
      await call('Page.addScriptToEvaluateOnNewDocument', {
        source: initScript,
      });
    } else if (enableProbe) {
      await call('Page.addScriptToEvaluateOnNewDocument', {
        source: createP1ProbeScript(args.diagnostics),
      });
    }
    await call('Fetch.enable', {
      patterns: [{ urlPattern: '*supabase.co*', requestStage: 'Request' }],
    });

    await call('Page.navigate', { url: `${mockServer.baseUrl}/login` });
    await until(() => evaluate('document.readyState === "complete"'), 'login page', TIMEOUTS.initMs, initSignal);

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
  };

  const evaluate = async (expression) => {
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

  const cdpPointerClick = async (findCenterExpr, label = 'element') => {
    const pos = await evaluate(`(() => {
      const el = (${findCenterExpr});
      if (!el || el.disabled) return null;
      el.scrollIntoView?.({ block: 'center', inline: 'center' });
      const rect = el.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    if (!pos) throw new Error(`Cannot pointer-click missing/disabled element: ${label}`);
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
    return true;
  };

  const cdpKeyboardActivate = async (findElementExpr, label = 'element') => {
    const info = await evaluate(`(() => {
      const el = (${findElementExpr});
      if (!el || el.disabled) return null;
      el.scrollIntoView?.({ block: 'center', inline: 'center' });
      el.focus();
      return {
        focused: document.activeElement === el,
        tag: el.tagName,
        type: el.getAttribute?.('type') || '',
      };
    })()`);
    if (!info || !info.focused) throw new Error(`Cannot focus element for keyboard activation: ${label}`);
    const isRadioOrCheck = info.tag === 'INPUT' && (info.type === 'radio' || info.type === 'checkbox');
    const key = isRadioOrCheck ? ' ' : 'Enter';
    const code = isRadioOrCheck ? 'Space' : 'Enter';
    const vk = isRadioOrCheck ? 32 : 13;
    const text = isRadioOrCheck ? ' ' : '\r';
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await call('Input.dispatchKeyEvent', { type: 'char', text, unmodifiedText: text, key, code, windowsVirtualKeyCode: vk });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    return true;
  };

  const startTracing = async () => {
    if (tracingActive) return;
    traceChunks = [];
    tracingActive = true;
    await call('Tracing.start', {
      traceConfig: {
        includedCategories: ['devtools.timeline', 'v8.execute', 'blink.user_timing'],
      },
    });
  };

  const stopTracing = async () => {
    if (!tracingActive) return [];
    const donePromise = new Promise((resolve) => {
      traceCompleteResolver = resolve;
    });
    await call('Tracing.end').catch(() => {});
    await withTimeout(donePromise, TIMEOUTS.cdpCommandMs, 'Tracing.tracingComplete').catch(() => {
      tracingActive = false;
      traceCompleteResolver = null;
    });
    const collected = traceChunks;
    traceChunks = [];
    return collected;
  };

  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    batchSignal?.removeEventListener('abort', onBatchAbortPending);
    const doCleanup = async () => {
      if (tracingActive && ws?.readyState === WebSocket.OPEN) {
        await stopTracing().catch(() => {});
      }
      if (ws?.readyState === WebSocket.OPEN) {
        await call('Browser.close', {}, 2000).catch(() => {});
      }
      try {
        ws?.close();
      } catch {
        // Ignore
      }
      rejectAllPending(new Error('Cleanup'));
      await mockServer.close().catch(() => {});

      const waitExit = new Promise((resolve) => {
        if (browser.exitCode !== null || browser.signalCode !== null) {
          resolve();
          return;
        }
        const timer = setTimeout(resolve, 2500);
        browser.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
      await waitExit;
      killSpawnedBrowser(browser);
      await rm(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
    };

    await withTimeout(doCleanup(), TIMEOUTS.cleanupMs, 'graceful resource cleanup').catch(async () => {
      killSpawnedBrowser(browser);
      await rm(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
    });
  };

  const initController = new AbortController();
  const onInitBatchAbort = () => initController.abort(batchSignal?.reason);
  batchSignal?.addEventListener('abort', onInitBatchAbort, { once: true });
  try {
    await withTimeout(
      init(initController.signal),
      TIMEOUTS.initMs,
      'browser/CDP initialization',
      initController,
      batchSignal,
    );
  } catch (err) {
    await cleanup();
    throw err;
  } finally {
    batchSignal?.removeEventListener('abort', onInitBatchAbort);
  }

  return {
    browserPath,
    call,
    evaluate,
    cdpPointerClick,
    cdpKeyboardActivate,
    startTracing,
    stopTracing,
    getMetrics: async () => metricsMap(await call('Performance.getMetrics')),
    cleanup,
  };
}

async function runP0Flows(args) {
  if (!existsSync(path.join(args.distDir, 'index.html'))) {
    throw new Error(`${path.join(args.distDir, 'index.html')} missing; run \`npm run build\` in frontend first.`);
  }
  const batchController = new AbortController();
  const batchTimer = setTimeout(
    () => batchController.abort(new Error(`Batch benchmark exceeded ${TIMEOUTS.batchMs}ms`)),
    TIMEOUTS.batchMs,
  );
  const mockServer = await startLocalServer(args.apiDelayMs, { distDir: args.distDir });
  let session = null;

  try {
    session = await createCdpSession(args, mockServer, batchController.signal, { enableProbe: false });
    const { call, evaluate, cdpPointerClick } = session;

    const flows = {
      dashboard_to_stage1: [],
      dashboard_to_stage2: [],
      stage1_to_stage2: [],
      dashboard_to_stage3_preview: [],
      ext_finalize_to_export: [],
      direct_url_stage2_control: [],
    };

    async function loadDashboard(signal) {
      await call('Page.navigate', { url: `${mockServer.baseUrl}/dashboard` });
      await until(
        () => evaluate(`document.querySelectorAll('.library-folio').length >= 4`),
        'dashboard cards rendered',
        TIMEOUTS.readinessMs,
        signal,
      );
    }

    async function clickDashboardCard(titleText) {
      return cdpPointerClick(
        `[...document.querySelectorAll('.library-folio')].find((el) => el.textContent.includes(${JSON.stringify(titleText)}))?.querySelector('.library-open')`,
        `dashboard card ${titleText}`,
      );
    }

    for (let run = 0; run < args.runs; run += 1) {
      const flowController = new AbortController();
      const flowTimeout = setTimeout(
        () => flowController.abort(new Error(`Flow timeout (${TIMEOUTS.flowMs}ms) on P0 run ${run + 1}`)),
        TIMEOUTS.flowMs,
      );
      const onBatchAbort = () => flowController.abort(batchController.signal.reason);
      batchController.signal.addEventListener('abort', onBatchAbort, { once: true });

      try {
        const sig = flowController.signal;
        mockServer.setStage1Confirmed(false);

        await loadDashboard(sig);
        mockServer.resetTrace();
        const t1 = performance.now();
        await clickDashboardCard('Bộ đề Stage 1 Draft');
        await until(
          () => evaluate(`location.pathname.endsWith('/stage1') && document.body.innerText.includes('Xác nhận đề gốc và tiếp tục')`),
          'stage1 loaded',
          TIMEOUTS.readinessMs,
          sig,
        );
        await delay(args.apiDelayMs * 2, sig);
        flows.dashboard_to_stage1.push({
          navMs: Number((performance.now() - t1).toFixed(2)),
          ...summarizeRequests(mockServer.getTrace()),
        });

        await loadDashboard(sig);
        mockServer.resetTrace();
        const t2 = performance.now();
        await clickDashboardCard('Bộ đề Stage 2 Analyzed');
        await until(
          () => evaluate(`location.pathname.endsWith('/stage2') && !!document.querySelector('button[type="submit"]')`),
          'stage2 loaded',
          TIMEOUTS.readinessMs,
          sig,
        );
        await delay(args.apiDelayMs * 2, sig);
        flows.dashboard_to_stage2.push({
          navMs: Number((performance.now() - t2).toFixed(2)),
          ...summarizeRequests(mockServer.getTrace()),
        });

        mockServer.setStage1Confirmed(false);
        await call('Page.navigate', { url: `${mockServer.baseUrl}/session/${SESSION_IDS.draft}/stage1` });
        await until(
          () => evaluate(`document.body.innerText.includes('Xác nhận đề gốc và tiếp tục')`),
          'stage1 direct load for confirm',
          TIMEOUTS.readinessMs,
          sig,
        );
        mockServer.resetTrace();
        const t3 = performance.now();
        await cdpPointerClick(
          `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Xác nhận đề gốc và tiếp tục'))`,
          'confirm source',
        );
        await until(
          () => evaluate(`!![...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tiếp tục cấu hình') && !b.disabled) || location.pathname.endsWith('/stage2')`),
          'proceed button ready',
          TIMEOUTS.readinessMs,
          sig,
        );
        const alreadyStage2 = await evaluate(`location.pathname.endsWith('/stage2')`);
        if (!alreadyStage2) {
          await cdpPointerClick(
            `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tiếp tục cấu hình') && !b.disabled)`,
            'proceed to stage2',
          );
        }
        await until(
          () => evaluate(`location.pathname.endsWith('/stage2') && !!document.querySelector('button[type="submit"]')`),
          'stage2 submit button after confirm',
          TIMEOUTS.readinessMs,
          sig,
        );
        await delay(args.apiDelayMs * 2, sig);
        flows.stage1_to_stage2.push({
          navMs: Number((performance.now() - t3).toFixed(2)),
          ...summarizeRequests(mockServer.getTrace()),
        });

        await loadDashboard(sig);
        mockServer.resetTrace();
        const t4 = performance.now();
        await clickDashboardCard('Bộ đề Stage 3 Preview Reviewed');
        await until(
          () => evaluate(`location.pathname.endsWith('/stage3/preview') && document.body.innerText.includes('Mã đề 101')`),
          'stage3 preview loaded',
          TIMEOUTS.readinessMs,
          sig,
        );
        await delay(args.apiDelayMs * 2, sig);
        flows.dashboard_to_stage3_preview.push({
          navMs: Number((performance.now() - t4).toFixed(2)),
          ...summarizeRequests(mockServer.getTrace()),
        });

        await call('Page.navigate', {
          url: `${mockServer.baseUrl}/session/${SESSION_IDS.approvedExport}/stage3/preview`,
        });
        await until(
          () => evaluate(`document.body.innerText.includes('Xuất tài liệu')`),
          'approved receipt loaded',
          TIMEOUTS.readinessMs,
          sig,
        );
        mockServer.resetTrace();
        const t5 = performance.now();
        await cdpPointerClick(
          `[...document.querySelectorAll('a')].find((a) => a.textContent.includes('Xuất tài liệu'))`,
          'export link',
        );
        await until(
          () => evaluate(`location.pathname.endsWith('/export') && document.body.innerText.includes('Bộ đề Approved Export')`),
          'export page loaded',
          TIMEOUTS.readinessMs,
          sig,
        );
        await delay(args.apiDelayMs * 2, sig);
        flows.ext_finalize_to_export.push({
          navMs: Number((performance.now() - t5).toFixed(2)),
          ...summarizeRequests(mockServer.getTrace()),
        });

        mockServer.resetTrace();
        const t6 = performance.now();
        await call('Page.navigate', {
          url: `${mockServer.baseUrl}/session/${SESSION_IDS.analyzed}/stage2`,
        });
        await until(
          () => evaluate(`location.pathname.endsWith('/stage2') && !!document.querySelector('button[type="submit"]')`),
          'direct stage2 loaded',
          TIMEOUTS.readinessMs,
          sig,
        );
        await delay(args.apiDelayMs * 2, sig);
        flows.direct_url_stage2_control.push({
          navMs: Number((performance.now() - t6).toFixed(2)),
          ...summarizeRequests(mockServer.getTrace()),
        });
      } finally {
        clearTimeout(flowTimeout);
        batchController.signal.removeEventListener('abort', onBatchAbort);
      }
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
      browser: path.basename(session.browserPath),
      bundleSource: 'frontend/dist (vite build)',
      simulatedApiDelayMs: args.apiDelayMs,
      runsPerFlow: args.runs,
      flows: summary,
    };
  } catch (err) {
    if (session) {
      const snap = await session.evaluate('({ path: location.pathname, text: document.body.innerText.slice(0, 600) })').catch(() => null);
      console.error('DIAGNOSTIC SNAPSHOT:', JSON.stringify(snap));
    }
    console.error('DIAGNOSTIC TRACE:', JSON.stringify(mockServer.getTrace()));
    throw err;
  } finally {
    clearTimeout(batchTimer);
    if (session) await session.cleanup();
    else await mockServer.close().catch(() => {});
  }
}

async function runP1Flows(args) {
  if (!existsSync(path.join(args.distDir, 'index.html'))) {
    throw new Error(`${path.join(args.distDir, 'index.html')} missing; run \`npm run build\` in frontend first.`);
  }
  const batchController = new AbortController();
  const batchTimer = setTimeout(
    () => batchController.abort(new Error(`Batch benchmark exceeded ${TIMEOUTS.batchMs}ms`)),
    TIMEOUTS.batchMs,
  );
  const mockServer = await startLocalServer(args.apiDelayMs, {
    genDoneDelayMs: args.genDoneDelayMs,
    p1Questions: args.questions,
    p1Versions: args.versions,
    distDir: args.distDir,
  });
  let session = null;

  try {
    session = await createCdpSession(args, mockServer, batchController.signal, { enableProbe: true });
    const {
      evaluate,
      call,
      cdpPointerClick,
      cdpKeyboardActivate,
      startTracing,
      stopTracing,
      getMetrics,
    } = session;

    const activate = args.keyboard ? cdpKeyboardActivate : cdpPointerClick;
    const totalIterations = args.warmup + args.runs;
    const measuredRuns = [];

    for (let iter = 0; iter < totalIterations; iter += 1) {
      const isWarmup = iter < args.warmup;
      const flowController = new AbortController();
      const flowTimeout = setTimeout(
        () => flowController.abort(new Error(`Flow timeout (${TIMEOUTS.flowMs}ms) on P1 iter ${iter + 1}`)),
        TIMEOUTS.flowMs,
      );
      const onBatchAbort = () => flowController.abort(batchController.signal.reason);
      batchController.signal.addEventListener('abort', onBatchAbort, { once: true });

      try {
        const sig = flowController.signal;
        mockServer.resetP1Session({ nVersions: args.versions, nQuestions: args.questions });
        mockServer.resetTrace();

        await call('Page.navigate', {
          url: `${mockServer.baseUrl}/session/${SESSION_IDS.p1Stage2}/stage2`,
        });
        await until(
          () => evaluate(`location.pathname.endsWith('/stage2') && !!document.querySelector('button[type="submit"]')`),
          'stage2 config ready',
          TIMEOUTS.readinessMs,
          sig,
        );
        await evaluate(`window.__p1Probe?.resetForRun?.()`);

        // Select configured number of versions (1..4) via real pointer/keyboard input
        await activate(
          args.keyboard
            ? `document.querySelector('input[name="s04-versions"][value="${args.versions}"]')`
            : `document.querySelector('input[name="s04-versions"][value="${args.versions}"]')?.closest('label') || document.querySelector('input[name="s04-versions"][value="${args.versions}"]')`,
          `version radio ${args.versions}`,
        );
        await activate(`document.querySelector('button[type="submit"]')`, 'stage2 submit');
        await until(
          () => evaluate(`!!document.querySelector('.flow-modal .button-primary')`),
          's04 confirm dialog',
          TIMEOUTS.readinessMs,
          sig,
        );
        await activate(`document.querySelector('.flow-modal .button-primary')`, 's04 confirm primary');

        // Wait for S05 screen to mount (or direct Stage 3 arrival in reduced-motion)
        await until(
          () => evaluate(`!!document.querySelector('[data-s05-screen="glass-mirroring"]') || location.pathname.endsWith('/stage3')`),
          's05 mounted',
          TIMEOUTS.readinessMs,
          sig,
        );
        if (!args.reducedMotion) {
          await until(
            () => evaluate(`document.querySelector('[data-s05-screen]')?.getAttribute('data-s05-ready') === 'true'`),
            's05 authoritative generated ready',
            TIMEOUTS.readinessMs,
            sig,
          );
        }

        let s05TraceEvents = [];
        let s05MetricsDelta = null;
        if (!args.reducedMotion) {
          // Wait briefly for steady canvas playback, then profile 4s window of S05 Canvas playback
          await delay(1500, sig);
          const mS05Before = await getMetrics();
          if (args.trace) await startTracing();
          await evaluate(`window.__p1Probe.diagWindow = 's05'; window.__p1Probe.startWindow('s05', ${!args.trace});`);
          await delay(4000, sig);
          await evaluate(`window.__p1Probe.stopWindow('s05'); window.__p1Probe.diagWindow = null;`);
          const mS05After = await getMetrics();
          s05MetricsDelta = metricsDelta(mS05Before, mS05After);
          if (args.trace) s05TraceEvents = await stopTracing();
        }

        // Start S05->S06 transition + S06 arrival scene trace before the 12360ms exit gate
        let s06TraceEvents = [];
        const mS06Before = await getMetrics();
        if (args.trace) await startTracing();
        await evaluate(`window.__p1Probe.startWindow('s06', ${!args.trace});`);

        await until(
          () => evaluate(`document.querySelector('[data-review-phase]')?.getAttribute('data-review-phase') === 'complete'`),
          's06 arrival complete',
          args.reducedMotion ? TIMEOUTS.readinessMs : 20000,
          sig,
        );
        // Allow one trailing frame after completion
        await delay(50, sig);
        await evaluate(`window.__p1Probe.stopWindow('s06'); window.__p1Probe.diagWindow = null;`);
        const mS06After = await getMetrics();
        const s06MetricsDelta = metricsDelta(mS06Before, mS06After);
        if (args.trace) s06TraceEvents = await stopTracing();

        const probeData = await evaluate(`(() => ({
          marks: window.__p1Probe.marks,
          requests: window.__p1Probe.requests,
          longTasks: window.__p1Probe.longTasks,
          s05Intervals: window.__p1Probe.raf.s05Intervals,
          s06Intervals: window.__p1Probe.raf.s06Intervals,
          counters: window.__p1Probe.counters,
          handoff: window.__p1Probe.handoff,
        }))()`);

        const serverTrace = mockServer.getTrace();
        const snapshotServerReqs = serverTrace.filter((r) => r.path.endsWith('/review/snapshot'));
        const snapshotClientReqs = probeData.requests.filter((r) => r.url.includes('/review/snapshot'));
        const m = probeData.marks;

        const sub = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Number((a - b).toFixed(2)) : null);

        const s05TraceSummary = analyzeTraceWindow(s05TraceEvents, 's05WindowStart', 's05WindowEnd');
        const s06SceneTraceSummary = m.s06SceneStart !== undefined
          ? analyzeTraceWindow(s06TraceEvents, 's06SceneStart', 'sceneComplete')
          : null;
        const s06ArrivalTraceSummary = m.s06ChromeStart !== undefined
          ? analyzeTraceWindow(s06TraceEvents, 's06ChromeStart', 'sceneComplete')
          : null;

        const runSample = {
          iteration: iter + 1,
          warmup: isWarmup,
          checkpoints: {
            authoritativeGenReadyMs: m.authoritativeGenReady ?? null,
            s05ExitStartMs: m.s05ExitStart ?? null,
            navigationMs: m.navigationToStage3 ?? null,
            snapshotReqStartMs: m.snapshotReqStart ?? null,
            snapshotReqEndMs: m.snapshotReqEnd ?? null,
            destinationContentVisibleMs: m.destinationContentVisible ?? null,
            s06ChromeStartMs: m.s06ChromeStart ?? null,
            s06SceneStartMs: m.s06SceneStart ?? null,
            reviewChromeReadyMs: m.reviewChromeReady ?? null,
            sourcePaperReadableMs: m.sourcePaperReadable ?? null,
            mirrorPaperReadableMs: m.mirrorPaperReadable ?? null,
            reviewActionReadyMs: m.reviewActionReady ?? null,
            sceneCompleteMs: m.sceneComplete ?? null,
          },
          f01: {
            s05ExitDurationMs: sub(m.navigationToStage3, m.s05ExitStart),
            snapshotReqOffsetFromExitStartMs: sub(m.snapshotReqStart, m.s05ExitStart),
            snapshotReqOffsetFromNavMs: sub(m.snapshotReqStart, m.navigationToStage3),
            snapshotDurationMs: sub(m.snapshotReqEnd, m.snapshotReqStart),
            reviewSnapshotWaitAfterNavMs: sub(m.snapshotReqEnd, m.navigationToStage3),
            navToContentVisibleMs: sub(m.destinationContentVisible, m.navigationToStage3),
            navToChromeReadyMs: sub(m.reviewChromeReady, m.navigationToStage3),
            navToSourceReadableMs: sub(m.sourcePaperReadable, m.navigationToStage3),
            navToMirrorReadableMs: sub(m.mirrorPaperReadable, m.navigationToStage3),
            navToActionReadyMs: sub(m.reviewActionReady, m.navigationToStage3),
            navToSceneCompleteMs: sub(m.sceneComplete, m.navigationToStage3),
            snapshotRequestsStarted: snapshotClientReqs.length,
            snapshotRequestsCompleted: snapshotServerReqs.filter((r) => r.status === 200).length,
            snapshotRequestsAborted: snapshotClientReqs.filter((r) => r.aborted).length,
            unexpectedHttpErrors: serverTrace.filter((r) => r.status >= 400).length,
            handoff: probeData.handoff,
          },
          f02: {
            s06FrameIntervals: s06SceneTraceSummary?.frameIntervals ?? summarizeIntervals(probeData.s06Intervals),
            blinkMetricsDelta: s06MetricsDelta,
            sceneTrace: s06SceneTraceSummary,
            arrivalTrace: s06ArrivalTraceSummary,
            counters: probeData.counters.s06,
            longTasksDuringFlow: probeData.longTasks,
          },
          f03: {
            s05FrameIntervals: s05TraceSummary?.frameIntervals ?? summarizeIntervals(probeData.s05Intervals),
            blinkMetricsDelta: s05MetricsDelta,
            canvasTrace: s05TraceSummary,
            counters: probeData.counters.s05,
          },
        };

        if (!isWarmup) measuredRuns.push(runSample);
      } finally {
        clearTimeout(flowTimeout);
        batchController.signal.removeEventListener('abort', onBatchAbort);
      }
    }

    const aggregate = {
      runs: measuredRuns.length,
      warmupRuns: args.warmup,
      f01: {
        s05ExitDurationMs: summarizeSeries(measuredRuns.map((r) => r.f01.s05ExitDurationMs)),
        snapshotReqOffsetFromExitStartMs: summarizeSeries(measuredRuns.map((r) => r.f01.snapshotReqOffsetFromExitStartMs)),
        snapshotReqOffsetFromNavMs: summarizeSeries(measuredRuns.map((r) => r.f01.snapshotReqOffsetFromNavMs)),
        snapshotDurationMs: summarizeSeries(measuredRuns.map((r) => r.f01.snapshotDurationMs)),
        reviewSnapshotWaitAfterNavMs: summarizeSeries(measuredRuns.map((r) => r.f01.reviewSnapshotWaitAfterNavMs)),
        navToContentVisibleMs: summarizeSeries(measuredRuns.map((r) => r.f01.navToContentVisibleMs)),
        navToChromeReadyMs: summarizeSeries(measuredRuns.map((r) => r.f01.navToChromeReadyMs)),
        navToSourceReadableMs: summarizeSeries(measuredRuns.map((r) => r.f01.navToSourceReadableMs)),
        navToMirrorReadableMs: summarizeSeries(measuredRuns.map((r) => r.f01.navToMirrorReadableMs)),
        navToActionReadyMs: summarizeSeries(measuredRuns.map((r) => r.f01.navToActionReadyMs)),
        navToSceneCompleteMs: summarizeSeries(measuredRuns.map((r) => r.f01.navToSceneCompleteMs)),
        totalSnapshotRequestsStarted: measuredRuns.reduce((s, r) => s + r.f01.snapshotRequestsStarted, 0),
        totalSnapshotRequestsCompleted: measuredRuns.reduce((s, r) => s + r.f01.snapshotRequestsCompleted, 0),
        totalSnapshotRequestsAborted: measuredRuns.reduce((s, r) => s + r.f01.snapshotRequestsAborted, 0),
        unexpectedHttpErrors: measuredRuns.reduce((s, r) => s + r.f01.unexpectedHttpErrors, 0),
      },
      f02: {
        sceneDurationMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.windowDurationMs)),
        sceneScriptingMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.scriptingMs)),
        sceneRecalcStyleMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.recalcStyleMs)),
        sceneRecalcStyleCount: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.recalcStyleCount)),
        sceneStyleInsideRafCount: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.styleInsideRafCount)),
        sceneLayoutMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.layoutMs)),
        sceneLayoutCount: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.layoutCount)),
        sceneLayoutInsideRafCount: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.layoutInsideRafCount)),
        scenePaintMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.paintMs)),
        sceneLongTaskCount: measuredRuns.reduce((s, r) => s + (r.f02.sceneTrace?.longTaskCount || 0), 0),
        sceneRafMedianMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.rafCallbackDurationMedianMs)),
        sceneRafP95Ms: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.rafCallbackDurationP95Ms)),
        sceneRafMaxMs: summarizeSeries(measuredRuns.map((r) => r.f02.sceneTrace?.rafCallbackDurationMaxMs)),
        blinkScriptDurationMs: summarizeSeries(measuredRuns.map((r) => r.f02.blinkMetricsDelta?.scriptDurationMs)),
        blinkRecalcStyleDurationMs: summarizeSeries(measuredRuns.map((r) => r.f02.blinkMetricsDelta?.recalcStyleDurationMs)),
        blinkLayoutDurationMs: summarizeSeries(measuredRuns.map((r) => r.f02.blinkMetricsDelta?.layoutDurationMs)),
        blinkRecalcStyleCount: summarizeSeries(measuredRuns.map((r) => r.f02.blinkMetricsDelta?.recalcStyleCount)),
        blinkLayoutCount: summarizeSeries(measuredRuns.map((r) => r.f02.blinkMetricsDelta?.layoutCount)),
        frameIntervalMedianMs: summarizeSeries(measuredRuns.map((r) => r.f02.s06FrameIntervals?.medianMs)),
        frameIntervalP95Ms: summarizeSeries(measuredRuns.map((r) => r.f02.s06FrameIntervals?.p95Ms)),
        frameIntervalMaxMs: summarizeSeries(measuredRuns.map((r) => r.f02.s06FrameIntervals?.maxMs)),
        frameIntervalsGt20msTotal: measuredRuns.reduce((s, r) => s + (r.f02.s06FrameIntervals?.gt20msCount || 0), 0),
        frameIntervalsGt33msTotal: measuredRuns.reduce((s, r) => s + (r.f02.s06FrameIntervals?.gt33msCount || 0), 0),
        diagGeometryReads: summarizeSeries(measuredRuns.map((r) => r.f02.counters.geometryReads)),
        diagStyleWrites: summarizeSeries(measuredRuns.map((r) => r.f02.counters.styleWrites)),
      },
      f03: {
        windowDurationMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.windowDurationMs)),
        scriptingMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.scriptingMs)),
        recalcStyleMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.recalcStyleMs)),
        layoutMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.layoutMs)),
        layoutInsideRafCount: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.layoutInsideRafCount)),
        paintMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.paintMs)),
        longTaskCount: measuredRuns.reduce((s, r) => s + (r.f03.canvasTrace?.longTaskCount || 0), 0),
        rafCallbackCount: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.rafCallbackCount)),
        rafPerFrameMedianMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.rafCallbackDurationMedianMs)),
        rafPerFrameP95Ms: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.rafCallbackDurationP95Ms)),
        rafPerFrameMaxMs: summarizeSeries(measuredRuns.map((r) => r.f03.canvasTrace?.rafCallbackDurationMaxMs)),
        blinkScriptDurationMs: summarizeSeries(measuredRuns.map((r) => r.f03.blinkMetricsDelta?.scriptDurationMs)),
        blinkRecalcStyleDurationMs: summarizeSeries(measuredRuns.map((r) => r.f03.blinkMetricsDelta?.recalcStyleDurationMs)),
        blinkLayoutDurationMs: summarizeSeries(measuredRuns.map((r) => r.f03.blinkMetricsDelta?.layoutDurationMs)),
        frameIntervalMedianMs: summarizeSeries(measuredRuns.map((r) => r.f03.s05FrameIntervals?.medianMs)),
        frameIntervalP95Ms: summarizeSeries(measuredRuns.map((r) => r.f03.s05FrameIntervals?.p95Ms)),
        frameIntervalMaxMs: summarizeSeries(measuredRuns.map((r) => r.f03.s05FrameIntervals?.maxMs)),
        frameIntervalsGt20msTotal: measuredRuns.reduce((s, r) => s + (r.f03.s05FrameIntervals?.gt20msCount || 0), 0),
        frameIntervalsGt33msTotal: measuredRuns.reduce((s, r) => s + (r.f03.s05FrameIntervals?.gt33msCount || 0), 0),
        diagGetBoundingClientRect: summarizeSeries(measuredRuns.map((r) => r.f03.counters.getBoundingClientRect)),
        diagDevicePixelRatioReads: summarizeSeries(measuredRuns.map((r) => r.f03.counters.devicePixelRatioReads)),
        diagCanvasDimReads: summarizeSeries(measuredRuns.map((r) => r.f03.counters.canvasDimReads)),
      },
    };

    return {
      mode: 'frontend-p1-animation-cdp',
      timestampUtc: new Date().toISOString(),
      browser: path.basename(session.browserPath),
      bundleSource: 'frontend/dist (vite build)',
      viewport: `${args.viewportWidth}x${args.viewportHeight}`,
      dpr: args.dpr,
      reducedMotion: args.reducedMotion,
      inputMode: args.keyboard ? 'keyboard' : 'cdp-pointer',
      diagnosticsEnabled: args.diagnostics,
      tracingEnabled: args.trace,
      simulatedApiDelayMs: args.apiDelayMs,
      genDoneDelayMs: args.genDoneDelayMs,
      versions: args.versions,
      questions: args.questions,
      aggregate,
      runs: measuredRuns,
    };
  } catch (err) {
    if (session) {
      const snap = await session.evaluate('({ path: location.pathname, text: document.body.innerText.slice(0, 600) })').catch(() => null);
      console.error('DIAGNOSTIC SNAPSHOT:', JSON.stringify(snap));
    }
    console.error('DIAGNOSTIC TRACE:', JSON.stringify(mockServer.getTrace()));
    throw err;
  } finally {
    clearTimeout(batchTimer);
    if (session) await session.cleanup();
    else await mockServer.close().catch(() => {});
  }
}

function decodePngRgba(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (buffer[i] !== sig[i]) throw new Error('Invalid PNG signature');
  }
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (pos + 8 <= buffer.length) {
    const len = buffer.readUInt32BE(pos);
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }
  if (!width || !height || bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format: ${width}x${height} depth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const rgba = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const curRow = new Uint8Array(stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (stride + 1);
    const filter = inflated[rowOffset];
    for (let x = 0; x < stride; x += 1) {
      const raw = inflated[rowOffset + 1 + x];
      const left = x >= bpp ? curRow[x - bpp] : 0;
      const up = prevRow[x];
      const upLeft = x >= bpp ? prevRow[x - bpp] : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 0xff;
      else if (filter === 2) val = (raw + up) & 0xff;
      else if (filter === 3) val = (raw + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (raw + paeth(left, up, upLeft)) & 0xff;
      curRow[x] = val;
    }
    prevRow.set(curRow);
    const outBase = y * width * 4;
    if (bpp === 4) {
      rgba.set(curRow, outBase);
    } else {
      for (let x = 0; x < width; x += 1) {
        const si = x * 3;
        const di = outBase + x * 4;
        rgba[di] = curRow[si];
        rgba[di + 1] = curRow[si + 1];
        rgba[di + 2] = curRow[si + 2];
        rgba[di + 3] = 255;
      }
    }
  }
  return { width, height, rgba };
}

function comparePngBuffers(bufA, bufB) {
  const a = decodePngRgba(bufA);
  const b = decodePngRgba(bufB);
  if (a.width !== b.width || a.height !== b.height) {
    return {
      dimensionMismatch: true,
      a: `${a.width}x${a.height}`,
      b: `${b.width}x${b.height}`,
      totalPixels: a.width * a.height,
      exactMatchPct: 0,
      withinTol2Pct: 0,
      diffPixelsGtTol2: a.width * a.height,
      maxChannelDiff: 255,
      rmsDelta: 255,
    };
  }
  const totalPixels = a.width * a.height;
  let exact = 0;
  let withinTol2 = 0;
  let maxChannelDiff = 0;
  let sumSq = 0;
  for (let p = 0; p < totalPixels; p += 1) {
    const idx = p * 4;
    const dr = Math.abs(a.rgba[idx] - b.rgba[idx]);
    const dg = Math.abs(a.rgba[idx + 1] - b.rgba[idx + 1]);
    const db = Math.abs(a.rgba[idx + 2] - b.rgba[idx + 2]);
    const da = Math.abs(a.rgba[idx + 3] - b.rgba[idx + 3]);
    const mx = Math.max(dr, dg, db, da);
    if (mx === 0) exact += 1;
    if (mx <= 2) withinTol2 += 1;
    if (mx > maxChannelDiff) maxChannelDiff = mx;
    sumSq += dr * dr + dg * dg + db * db + da * da;
  }
  const rmsDelta = Math.sqrt(sumSq / (totalPixels * 4));
  return {
    dimensionMismatch: false,
    dimensions: `${a.width}x${a.height}`,
    totalPixels,
    exactMatchPct: Number(((exact / totalPixels) * 100).toFixed(4)),
    withinTol2Pct: Number(((withinTol2 / totalPixels) * 100).toFixed(4)),
    diffPixelsGtTol2: totalPixels - withinTol2,
    maxChannelDiff,
    rmsDelta: Number(rmsDelta.toFixed(4)),
  };
}

function createVisualStepperScript() {
  return `(() => {
    const realNow = performance.now.bind(performance);
    const realRAF = window.requestAnimationFrame.bind(window);
    const realCAF = window.cancelAnimationFrame.bind(window);
    const realAnimate = Element.prototype.animate;

    let useVirtual = false;
    let holdS05Raf = false;
    let armS05Pending = false;
    let holdS06Raf = false;
    let virtualNow = 0;
    let s05Virtual = 0;
    let seq = 200000;
    const s05Cbs = new Map();
    const s06Cbs = new Map();
    const chromeAnims = [];

    window.__p1Visual = {
      chromeAnims,
      armS05OnMount() {
        armS05Pending = true;
        holdS05Raf = false;
      },
      stepS05Delta(deltaMs) {
        if (!holdS05Raf) {
          holdS05Raf = true;
          armS05Pending = false;
          s05Virtual = realNow();
        }
        const target = s05Virtual + deltaMs;
        while (s05Virtual < target) {
          s05Virtual = Math.min(target, s05Virtual + 16);
          const list = [...s05Cbs.values()];
          s05Cbs.clear();
          list.forEach((cb) => cb(s05Virtual));
        }
      },
      releaseS05() {
        armS05Pending = false;
        holdS05Raf = false;
        const list = [...s05Cbs.values()];
        s05Cbs.clear();
        list.forEach((cb) => realRAF(cb));
      },
      pauseAllAnimationsAt(ms) {
        for (const anim of document.getAnimations()) {
          try {
            anim.pause();
            anim.currentTime = ms;
          } catch {}
        }
      },
      armS06() {
        holdS06Raf = true;
        useVirtual = true;
        virtualNow = realNow();
        return virtualNow;
      },
      finishChrome() {
        for (const item of chromeAnims) {
          try { item.anim.finish(); } catch {}
        }
      },
      stepS06To(targetVirtual) {
        virtualNow = targetVirtual;
        const list = [...s06Cbs.values()];
        s06Cbs.clear();
        list.forEach((cb) => cb(virtualNow));
      },
      waitRealFrames(n = 2) {
        return new Promise((resolve) => {
          const tick = (k) => (k <= 0 ? resolve() : realRAF(() => tick(k - 1)));
          tick(n);
        });
      },
    };

    performance.now = () => (useVirtual ? virtualNow : realNow());
    Element.prototype.animate = function patchedAnimate(...args) {
      const anim = realAnimate.apply(this, args);
      if (this.matches?.('[data-review-chrome]')) {
        chromeAnims.push({ group: this.getAttribute('data-review-chrome'), anim });
      }
      return anim;
    };
    window.requestAnimationFrame = (cb) => {
      if (holdS06Raf) {
        const id = ++seq;
        s06Cbs.set(id, cb);
        return id;
      }
      if (armS05Pending && document.querySelector('[data-s05-screen="glass-mirroring"] canvas')) {
        armS05Pending = false;
        holdS05Raf = true;
        s05Virtual = realNow();
      }
      if (holdS05Raf) {
        const id = ++seq;
        s05Cbs.set(id, cb);
        return id;
      }
      return realRAF(cb);
    };
    window.cancelAnimationFrame = (id) => {
      if (s06Cbs.delete(id) || s05Cbs.delete(id)) return;
      realCAF(id);
    };
  })();`;
}

async function captureVisualSetForBuild({ distDir, viewportWidth, viewportHeight, dpr, includeS05Variants = false, apiDelayMs = 25 }) {
  const mockServer = await startLocalServer(apiDelayMs, {
    genDoneDelayMs: 300,
    p1Questions: 4,
    p1Versions: 3,
    distDir,
  });
  const batchController = new AbortController();
  const batchTimer = setTimeout(() => batchController.abort(new Error('Visual capture batch timeout')), 10 * 60 * 1000);
  let session = null;
  const runArgs = {
    viewportWidth,
    viewportHeight,
    dpr,
    reducedMotion: false,
    apiDelayMs,
  };
  try {
    session = await createCdpSession(runArgs, mockServer, batchController.signal, {
      enableProbe: false,
      initScript: createVisualStepperScript(),
    });
    const { call, evaluate, cdpPointerClick } = session;
    const captures = {};

    const captureStep = async (name) => {
      const shot = await call('Page.captureScreenshot', { format: 'png' });
      captures[name] = Buffer.from(shot.data, 'base64');
    };

    const captureCanvasPng = async (name) => {
      const dataUrl = await evaluate(`document.querySelector('[data-s05-screen] canvas')?.toDataURL('image/png') || ''`);
      if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
        captures[name] = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
      }
    };

    if (includeS05Variants) {
      for (const variant of [
        { versions: 1, mode: 'isomorphic' },
        { versions: 2, mode: 'isomorphic' },
        { versions: 4, mode: 'isomorphic' },
        { versions: 3, mode: 'shuffle_only' },
      ]) {
        const sig = batchController.signal;
        mockServer.resetP1Session({ nVersions: variant.versions, nQuestions: 4 });
        await call('Page.navigate', { url: `${mockServer.baseUrl}/session/${SESSION_IDS.p1Stage2}/stage2` });
        await until(() => evaluate(`!!document.querySelector('button[type="submit"]')`), 'stage2 ready', TIMEOUTS.readinessMs, sig);
        await evaluate(`document.fonts.ready`);
        if (variant.mode === 'shuffle_only') {
          await cdpPointerClick(
            `[...document.querySelectorAll('button, [role="radio"], [role="tab"], label, input[type="radio"]')].find((el) => (el.textContent || '').includes('Chỉ xáo trộn') || el.value === 'shuffle_only')`,
            'mode shuffle_only',
          );
        }
        await cdpPointerClick(
          `document.querySelector('input[name="s04-versions"][value="${variant.versions}"]')?.closest('label') || document.querySelector('input[name="s04-versions"][value="${variant.versions}"]')`,
          `versions ${variant.versions}`,
        );
        await cdpPointerClick(`document.querySelector('button[type="submit"]')`, 'submit');
        await until(() => evaluate(`!!document.querySelector('.flow-modal .button-primary')`), 'confirm modal', TIMEOUTS.readinessMs, sig);
        await evaluate(`window.__p1Visual.armS05OnMount()`);
        await cdpPointerClick(`document.querySelector('.flow-modal .button-primary')`, 'confirm primary');
        await until(() => evaluate(`!!document.querySelector('[data-s05-screen="glass-mirroring"] canvas')`), 's05 canvas', TIMEOUTS.readinessMs, sig);
        await evaluate(`(async () => { window.__p1Visual.stepS05Delta(32); await window.__p1Visual.waitRealFrames(1); })()`);
        await captureCanvasPng(`s05_v${variant.versions}_${variant.mode}_initial`);
        await evaluate(`(async () => { window.__p1Visual.stepS05Delta(2400); await window.__p1Visual.waitRealFrames(1); })()`);
        await captureCanvasPng(`s05_v${variant.versions}_${variant.mode}_passage`);
        await evaluate(`(async () => { window.__p1Visual.stepS05Delta(2400); await window.__p1Visual.waitRealFrames(1); })()`);
        await captureCanvasPng(`s05_v${variant.versions}_${variant.mode}_mirror`);
        await evaluate(`window.__p1Visual.releaseS05()`);
      }
    }

    // Full end-to-end S05 -> S06 arrival capture for main checkpoint suite
    const sig = batchController.signal;
    mockServer.resetP1Session({ nVersions: 3, nQuestions: 4 });
    await call('Page.navigate', { url: `${mockServer.baseUrl}/session/${SESSION_IDS.p1Stage2}/stage2` });
    await until(() => evaluate(`!!document.querySelector('button[type="submit"]')`), 'stage2 main', TIMEOUTS.readinessMs, sig);
    await evaluate(`document.fonts.ready`);
    await cdpPointerClick(`document.querySelector('input[name="s04-versions"][value="3"]')?.closest('label')`, 'v3');
    await cdpPointerClick(`document.querySelector('button[type="submit"]')`, 'submit');
    await until(() => evaluate(`!!document.querySelector('.flow-modal .button-primary')`), 'confirm', TIMEOUTS.readinessMs, sig);
    await evaluate(`window.__p1Visual.armS05OnMount()`);
    await cdpPointerClick(`document.querySelector('.flow-modal .button-primary')`, 'confirm primary');
    await until(() => evaluate(`!!document.querySelector('[data-s05-screen="glass-mirroring"] canvas')`), 's05 main canvas', TIMEOUTS.readinessMs, sig);
    await evaluate(`(async () => { window.__p1Visual.stepS05Delta(32); await window.__p1Visual.waitRealFrames(1); })()`);
    await captureCanvasPng('s05_initial');
    await evaluate(`(async () => { window.__p1Visual.stepS05Delta(2400); await window.__p1Visual.waitRealFrames(1); })()`);
    await captureCanvasPng('s05_paper_passage');
    await evaluate(`(async () => { window.__p1Visual.stepS05Delta(2400); await window.__p1Visual.waitRealFrames(1); })()`);
    await captureCanvasPng('s05_mirror_reflection');
    await evaluate(`window.__p1Visual.releaseS05()`);

    await until(() => evaluate(`document.querySelector('[data-s05-screen]')?.getAttribute('data-s05-ready') === 'true'`), 's05 ready', 20000, sig);
    await captureCanvasPng('s05_ready_complete');

    // Wait until S06 mounts and creates all 3 chrome animations
    await until(
      () => evaluate(`document.querySelector('[data-review-phase]')?.getAttribute('data-review-phase') === 'chrome' && window.__p1Visual.chromeAnims.length >= 3`),
      's06 chrome started',
      20000,
      sig,
    );
    const fontStatus = await evaluate(`(async () => { await document.fonts.ready; return document.fonts.status; })()`);
    await evaluate(`(async () => {
      for (const item of window.__p1Visual.chromeAnims) {
        try { item.anim.pause(); item.anim.currentTime = 100; } catch {}
      }
      await window.__p1Visual.waitRealFrames(2);
    })()`);
    await captureStep('s06_chrome_100ms');

    const baseVirtual = await evaluate(`(async () => {
      const base = window.__p1Visual.armS06();
      window.__p1Visual.finishChrome();
      await Promise.resolve();
      await window.__p1Visual.waitRealFrames(2);
      return base;
    })()`);

    const checkpoints = [
      ['s06_initial_0ms', 0],
      ['s06_rotation_420ms', 420],
      ['s06_rotation_1250ms', 1250],
      ['s06_handoff_2200ms', 2200],
      ['s06_source_readable_2560ms', 2560],
      ['s06_sweep_3400ms', 3400],
      ['s06_mirror_readable_4100ms', 4100],
      ['s06_final_4450ms', 4450],
    ];
    const domSnapshots = {};
    for (const [label, offset] of checkpoints) {
      domSnapshots[label] = await evaluate(`(async () => {
        window.__p1Visual.stepS06To(${baseVirtual + offset});
        await window.__p1Visual.waitRealFrames(2);
        const arrivalRoot = document.querySelector('[data-review-phase]');
        const paperPose = document.querySelector('[data-review-pose="paper"]');
        const mirrorPose = document.querySelector('[data-review-pose="mirror"]');
        const specular = document.querySelector('.stage3-mirror-specular');
        const paperContent = document.querySelector('[data-review-paper-content]');
        const mirrorContent = document.querySelector('[data-review-mirror-content]');
        const sweep = document.querySelector('[data-review-sweep]');
        const rect = (el) => el ? (() => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x * 100) / 100, y: Math.round(r.y * 100) / 100, w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100 }; })() : null;
        return {
          phase: arrivalRoot?.getAttribute('data-review-phase') || '',
          sceneTime: arrivalRoot?.dataset?.reviewSceneTime || '',
          paperTransform: paperPose ? getComputedStyle(paperPose).transform : '',
          mirrorTransform: mirrorPose ? getComputedStyle(mirrorPose).transform : '',
          paperOpacity: paperContent ? getComputedStyle(paperContent).opacity : '',
          mirrorOpacity: mirrorContent ? getComputedStyle(mirrorContent).opacity : '',
          mirrorMask: mirrorContent ? (getComputedStyle(mirrorContent).maskImage || getComputedStyle(mirrorContent).webkitMaskImage || '') : '',
          sweepBg: sweep ? getComputedStyle(sweep).backgroundImage : '',
          sweepOpacity: sweep ? getComputedStyle(sweep).opacity : '',
          glintX: specular ? getComputedStyle(specular).getPropertyValue('--review-glint-x').trim() : '',
          paperRect: rect(paperPose),
          mirrorRect: rect(mirrorPose),
        };
      })()`);
      await captureStep(label);
    }

    return { fontStatus, captures, domSnapshots };
  } catch (err) {
    if (session) {
      const snap = await session.evaluate('({ path: location.pathname, text: document.body.innerText.slice(0, 600) })').catch(() => null);
      console.error('VISUAL DIAGNOSTIC SNAPSHOT:', JSON.stringify(snap));
    }
    console.error('VISUAL DIAGNOSTIC TRACE:', JSON.stringify(mockServer.getTrace()));
    throw err;
  } finally {
    clearTimeout(batchTimer);
    if (session) await session.cleanup();
    else await mockServer.close().catch(() => {});
  }
}

async function runP1VisualParity(args) {
  if (!args.compareDistDir) {
    throw new Error('--suite p1-visual requires --compare-dist-dir <baseline-dist>');
  }
  const configs = [
    { name: '1440x900_dpr1', viewportWidth: 1440, viewportHeight: 900, dpr: 1, includeS05Variants: true },
    { name: '1440x900_dpr2', viewportWidth: 1440, viewportHeight: 900, dpr: 2, includeS05Variants: false },
    { name: '1024x768_dpr1', viewportWidth: 1024, viewportHeight: 768, dpr: 1, includeS05Variants: false },
  ];
  const results = {};
  for (const cfg of configs) {
    const baseline = await captureVisualSetForBuild({ distDir: args.compareDistDir, ...cfg, apiDelayMs: args.apiDelayMs });
    const impl = await captureVisualSetForBuild({ distDir: args.distDir, ...cfg, apiDelayMs: args.apiDelayMs });
    const checkpoints = {};
    for (const key of Object.keys(baseline.captures)) {
      if (!impl.captures[key]) {
        checkpoints[key] = { missingInImpl: true };
        continue;
      }
      const px = comparePngBuffers(baseline.captures[key], impl.captures[key]);
      const domA = baseline.domSnapshots[key] || null;
      const domB = impl.domSnapshots[key] || null;
      checkpoints[key] = {
        ...px,
        domEqual: domA && domB ? JSON.stringify(domA) === JSON.stringify(domB) : null,
        domBaseline: domA,
        domImpl: domB,
      };
    }
    results[cfg.name] = {
      viewport: `${cfg.viewportWidth}x${cfg.viewportHeight}`,
      dpr: cfg.dpr,
      baselineFontStatus: baseline.fontStatus,
      implFontStatus: impl.fontStatus,
      checkpoints,
    };
  }
  return {
    mode: 'frontend-p1-visual-parity-cdp',
    timestampUtc: new Date().toISOString(),
    baselineDistDir: args.compareDistDir,
    implDistDir: args.distDir,
    configs: results,
  };
}

const args = parseArgs(process.argv.slice(2));
const report =
  args.suite === 'p1-visual'
    ? await runP1VisualParity(args)
    : args.suite === 'p1'
      ? await runP1Flows(args)
      : await runP0Flows(args);
const encoded = JSON.stringify(report, null, 2);
if (args.outJson) {
  await writeFile(args.outJson, `${encoded}\n`, 'utf8');
}
console.log(encoded);
