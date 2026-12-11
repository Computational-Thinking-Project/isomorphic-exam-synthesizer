import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { readPdfBatch } = await import('./pdfBatch.js');

function fakePdfFile() {
  return {
    size: 16,
    async arrayBuffer() {
      return new ArrayBuffer(16);
    },
  };
}

function fakeOpenPdf(numPages) {
  let closed = false;
  return {
    isClosed: () => closed,
    openPdf() {
      return {
        document: Promise.resolve({
          numPages,
          async getPage(number) {
            return {
              getViewport: () => ({ width: 10, height: 10 }),
              render: () => ({ promise: Promise.resolve(), cancel() {} }),
              cleanup() {},
              number,
            };
          },
        }),
        async close() {
          closed = true;
        },
      };
    },
  };
}

function withCanvasContext(t) {
  const originalCreateElement = document.createElement.bind(document);
  t.mock.method(document, 'createElement', (tag) => {
    const el = originalCreateElement(tag);
    if (tag === 'canvas') {
      el.getContext = () => ({
        getImageData: (x, y, width, height) => ({
          data: new Uint8ClampedArray(width * height * 4),
          width,
          height,
        }),
      });
    }
    return el;
  });
}

function validPageResult(page) {
  return {
    page,
    student_id: `00100${page}`,
    exam_code: '101',
    answers: [{ question_no: 1, status: 'SINGLE_MARK', choice: 'A' }],
  };
}

test('continues batch when one page fails inside OMR worker', async (t) => {
  withCanvasContext(t);
  const pdf = fakeOpenPdf(3);
  const progress = [];
  let terminated = 0;

  const batch = await readPdfBatch(
    fakePdfFile(),
    1,
    new AbortController().signal,
    (done, total) => progress.push([done, total]),
    {
      openPdf: pdf.openPdf,
      createWorker() {
        return {
          onmessage: null,
          onerror: null,
          postMessage({ init, page }) {
            if (init) {
              queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
              return;
            }
            queueMicrotask(() => {
              if (page === 2) this.onmessage?.({ data: { failed: true } });
              else this.onmessage?.({ data: { result: validPageResult(page) } });
            });
          },
          terminate() {
            terminated++;
          },
        };
      },
    },
  );

  assert.equal(batch.pages.length, 3);
  assert.equal(batch.pages[0].student_id, '001001');
  assert.equal(batch.pages[1].student_id, null);
  assert.deepEqual(batch.pages[1].answers, [{ question_no: 1, status: 'INVALID', choice: null }]);
  assert.equal(batch.pages[2].student_id, '001003');
  assert.ok(batch.readIssues[2]);
  assert.equal(batch.readIssues[1], undefined);
  assert.equal(batch.readIssues[3], undefined);
  assert.deepEqual(progress, [[0, 3], [1, 3], [2, 3], [3, 3]]);
  assert.equal(terminated, 2);
  assert.equal(pdf.isClosed(), true);
});

test('restarts worker after page timeout so stale responses cannot leak to next page', async (t) => {
  withCanvasContext(t);
  const pdf = fakeOpenPdf(3);
  const workers = [];

  const batch = await readPdfBatch(
    fakePdfFile(),
    1,
    new AbortController().signal,
    () => {},
    {
      openPdf: pdf.openPdf,
      pageTimeoutMs: 15,
      createWorker() {
        const worker = {
          terminated: false,
          onmessage: null,
          onerror: null,
          postMessage({ init, page }) {
            if (init) {
              queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
              return;
            }
            if (page === 2) {
              // Simulate a late response arriving after timeout/termination.
              setTimeout(() => {
                if (!worker.terminated) worker.onmessage?.({ data: { result: validPageResult(99) } });
              }, 30);
              return;
            }
            queueMicrotask(() => {
              worker.onmessage?.({ data: { result: validPageResult(page) } });
            });
          },
          terminate() {
            worker.terminated = true;
          },
        };
        workers.push(worker);
        return worker;
      },
    },
  );

  assert.equal(workers.length, 2);
  assert.equal(workers[0].terminated, true);
  assert.equal(workers[1].terminated, true);
  assert.equal(batch.pages[0].student_id, '001001');
  assert.equal(batch.pages[1].student_id, null);
  assert.equal(batch.pages[2].student_id, '001003');
  assert.equal(batch.readIssues[2], 'Quá thời gian nhận diện phiếu OMR.');
  assert.equal(pdf.isClosed(), true);
});

test('does not swallow abort signal during worker execution', async (t) => {
  withCanvasContext(t);
  const pdf = fakeOpenPdf(2);
  const controller = new AbortController();
  let terminated = 0;

  await assert.rejects(
    () => readPdfBatch(
      fakePdfFile(),
      1,
      controller.signal,
      () => {},
      {
        openPdf: pdf.openPdf,
        createWorker() {
          return {
            onmessage: null,
            onerror: null,
            postMessage({ init }) {
              if (init) {
                queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
                return;
              }
              queueMicrotask(() => controller.abort(new DOMException('Cancelled', 'AbortError')));
            },
            terminate() {
              terminated++;
            },
          };
        },
      },
    ),
    { name: 'AbortError' },
  );

  assert.equal(terminated, 1);
  assert.equal(pdf.isClosed(), true);
});

test('aborts batch on fatal worker initialization error', async (t) => {
  withCanvasContext(t);
  const pdf = fakeOpenPdf(3);
  let terminated = 0;

  await assert.rejects(
    () => readPdfBatch(
      fakePdfFile(),
      1,
      new AbortController().signal,
      () => {},
      {
        openPdf: pdf.openPdf,
        createWorker() {
          return {
            onmessage: null,
            onerror: null,
            postMessage() {
              queueMicrotask(() => this.onmessage?.({ data: { fatal: true } }));
            },
            terminate() {
              terminated++;
            },
          };
        },
      },
    ),
    /Không thể tiếp tục đọc phiếu OMR/,
  );

  assert.equal(terminated, 1);
  assert.equal(pdf.isClosed(), true);
});

for (const failure of ['timeout', 'crash']) {
  test('stops after three consecutive worker ' + failure + ' failures in a 100-page PDF', async (t) => {
    withCanvasContext(t);
    const pdf = fakeOpenPdf(100);
    const harness = workerHarness((worker) => {
      if (failure === 'crash') queueMicrotask(() => worker.onerror?.());
    });
    await assert.rejects(
      () => readPdfBatch(fakePdfFile(), 1, new AbortController().signal, () => {}, {
        openPdf: pdf.openPdf, createWorker: harness.createWorker, pageTimeoutMs: 15,
      }),
      /Không thể tiếp tục đọc phiếu OMR/,
    );
    assert.deepEqual(harness.pages, [1, 2, 3]);
    assert.equal(harness.created(), 3);
    assert.equal(harness.terminated(), 3);
    assert.ok(pdf.isClosed());
  });
}

function workerHarness(onPage) {
  let created = 0;
  let terminated = 0;
  const pages = [];
  return {
    pages,
    created: () => created,
    terminated: () => terminated,
    createWorker() {
      created++;
      const worker = {
        postMessage({ init, page }) {
          if (init) queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
          else { pages.push(page); onPage(worker, page); }
        },
        terminate() { terminated++; },
      };
      return worker;
    },
  };
}

test('a completed invalid sheet resets recovery and final-page timeout creates no replacement', async (t) => {
  withCanvasContext(t);
  const pdf = fakeOpenPdf(5);
  const harness = workerHarness((worker, page) => {
    if (page === 3) queueMicrotask(() => worker.onmessage?.({ data: { result: null } }));
  });
  const batch = await readPdfBatch(fakePdfFile(), 1, new AbortController().signal, () => {}, {
    openPdf: pdf.openPdf, createWorker: harness.createWorker, pageTimeoutMs: 15,
  });
  assert.deepEqual(harness.pages, [1, 2, 3, 4, 5]);
  assert.equal(harness.created(), 4);
  assert.equal(harness.terminated(), 4);
  assert.deepEqual(Object.keys(batch.readIssues), ['1', '2', '3', '4', '5']);
  assert.ok(pdf.isClosed());
});

test('invalid sheets expose layout diagnostics without worker recovery or grading metadata', async (t) => {
  withCanvasContext(t);
  const reasons = ['MARKERS_NOT_FOUND', 'ORIENTATION_NOT_FOUND', 'ALIGNMENT_FAILED', 'LAYOUT_MISMATCH'];
  const pdf = fakeOpenPdf(reasons.length);
  const harness = workerHarness((worker, page) => {
    queueMicrotask(() => worker.onmessage?.({ data: { result: null, reason: reasons[page - 1] } }));
  });
  const batch = await readPdfBatch(fakePdfFile(), 1, new AbortController().signal, () => {}, {
    openPdf: pdf.openPdf, createWorker: harness.createWorker,
  });
  assert.equal(harness.created(), 1);
  assert.equal(new Set(Object.values(batch.readIssues)).size, reasons.length);
  assert.ok(batch.pages.every(page => page.student_id === null && page.answers[0].status === 'INVALID'
    && !Object.hasOwn(page, 'reason')));
  assert.ok(pdf.isClosed());
});
