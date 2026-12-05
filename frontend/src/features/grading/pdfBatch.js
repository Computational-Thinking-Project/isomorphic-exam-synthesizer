import { getDocument, GlobalWorkerOptions, PDFWorker } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { geometry } from './omrTemplate.js';
import { templateVersion } from './gradingConfig.js';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
const maxPdfBytes = 32 * 1024 * 1024;
const maxPixels = 8_800_000;
const renderScale = 200 / 72;
const timeoutMs = 30_000;

function withTimeout(operation, message, signal, duration = timeoutMs) {
  let timer;
  let abort;
  const deadline = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => reject(new DOMException(message, 'TimeoutError')), duration);
  });
  return Promise.race([operation, deadline]).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  });
}

function openPdf(bytes) {
  const worker = new PDFWorker();
  const loading = getDocument({ data: bytes, worker, isEvalSupported: false, maxImageSize: maxPixels });
  return {
    document: loading.promise,
    async close() {
      try {
        await withTimeout(loading.destroy(), 'Quá thời gian đóng PDF.', undefined, 1_000);
      } catch {
        // A stalled PDF worker may never acknowledge the shutdown request.
      } finally {
        worker.destroy();
      }
    },
  };
}

function drawPage(page, scale) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  const width = Math.ceil(viewport.width);
  const height = Math.ceil(viewport.height);
  if (!Number.isFinite(width * height) || width < 1 || height < 1 || width * height > maxPixels) {
    throw new Error('Trang PDF vượt giới hạn kích thước ảnh.');
  }
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  // The raster is used for grading or preview, even when the tab is in the background.
  const render = page.render({ canvasContext: context, viewport, intent: 'print' });
  return { canvas, context, render };
}

async function finishRender(render, signal) {
  try {
    await withTimeout(render.promise, 'Quá thời gian dựng ảnh trang PDF.', signal);
  } finally {
    render.cancel();
  }
}

export async function renderPreview(file, number, signal) {
  signal.throwIfAborted();
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const pdf = openPdf(bytes);
  try {
    const doc = await withTimeout(pdf.document, 'Quá thời gian mở PDF.', signal);
    const page = await withTimeout(doc.getPage(number), 'Quá thời gian tải trang PDF.', signal);
    signal.throwIfAborted();
    const { canvas, render } = drawPage(page, 1);
    try {
      await finishRender(render, signal);
      const blob = await withTimeout(new Promise((resolve) => canvas.toBlob(resolve, 'image/png')),
        'Quá thời gian tạo ảnh xem trước.', signal);
      signal.throwIfAborted();
      if (!blob) throw new Error('Không tạo được ảnh xem trước.');
      return blob;
    } finally {
      canvas.width = 0;
      page.cleanup();
    }
  } finally {
    await pdf.close();
  }
}

function readPage(worker, pixels, template, page, signal, duration = timeoutMs) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    function cleanup() {
      clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      signal.removeEventListener('abort', abort);
    }
    const abort = () => {
      cleanup();
      reject(signal.reason);
    };
    const fail = (error) => {
      cleanup();
      reject(error);
    };
    const timer = setTimeout(
      () => fail(Object.assign(new DOMException('Quá thời gian nhận diện phiếu OMR.', 'TimeoutError'), { restartWorker: true })),
      duration,
    );
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = () => fail(Object.assign(new Error('Không khởi tạo hoặc chạy được bộ đọc phiếu.'), { restartWorker: true }));
    worker.onmessage = ({ data }) => {
      if (data?.fatal) return fail(Object.assign(new Error('Không khởi tạo được bộ đọc phiếu.'), { fatal: true }));
      if (data?.failed) return fail(new Error('Không khởi tạo hoặc chạy được bộ đọc phiếu.'));
      cleanup();
      resolve(data.result);
    };
    try {
      worker.postMessage({ pixels, template, page }, [pixels.data.buffer]);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

function defaultCreateWorker() {
  return new Worker(new URL('./omr.worker.js', import.meta.url), { type: 'module' });
}

export async function readPdfBatch(
  file,
  questionCount,
  signal,
  onProgress,
  { openPdf: openDocument = openPdf, createWorker = defaultCreateWorker, pageTimeoutMs = timeoutMs } = {},
) {
  const template = geometry(questionCount);
  if (!template) throw new Error('Số câu của lượt chưa được mẫu phiếu hỗ trợ.');
  if (!file.size || file.size > maxPdfBytes) throw new Error('Chọn PDF có dung lượng từ 1 byte đến 32 MiB.');
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const pdf = openDocument(bytes);
  let worker;
  try {
    const doc = await withTimeout(pdf.document, 'Quá thời gian mở PDF.', signal, pageTimeoutMs);
    if (doc.numPages < 1 || doc.numPages > 100) throw new Error('PDF phải có từ 1 đến 100 trang.');
    worker = createWorker();
    const pages = [];
    const readIssues = {};
    onProgress(0, doc.numPages);
    for (let number = 1; number <= doc.numPages; number++) {
      signal.throwIfAborted();
      let page;
      let canvas;
      let pixels;
      try {
        page = await withTimeout(doc.getPage(number), 'Quá thời gian tải trang PDF.', signal);
        signal.throwIfAborted();
        const drawing = drawPage(page, renderScale);
        canvas = drawing.canvas;
        await finishRender(drawing.render, signal);
        pixels = drawing.context.getImageData(0, 0, canvas.width, canvas.height);
      } catch (error) {
        signal.throwIfAborted();
        readIssues[number] = error.name === 'TimeoutError'
          ? 'Quá thời gian đọc trang PDF.' : 'Không dựng được ảnh của trang PDF.';
      } finally {
        if (canvas) canvas.width = 0;
        page?.cleanup();
      }
      let result = null;
      if (pixels) {
        try {
          result = await readPage(worker, pixels, template, number, signal, pageTimeoutMs);
          if (!result) readIssues[number] = 'Không nhận diện được bố cục phiếu OMR.';
        } catch (error) {
          signal.throwIfAborted();
          if (error?.fatal) throw error;
          if (error?.restartWorker) {
            worker.terminate();
            worker = createWorker();
          }
          readIssues[number] = error?.name === 'TimeoutError'
            ? 'Quá thời gian nhận diện phiếu OMR.'
            : 'Không nhận diện được bố cục phiếu OMR.';
        }
      }
      pages.push(result ?? {
        page: number, student_id: null, exam_code: null,
        answers: template.answers.map(({ question_no }) => ({ question_no, status: 'INVALID', choice: null })),
      });
      onProgress(number, doc.numPages);
    }
    return { template_version: templateVersion, pages, readIssues };
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('PDF được bảo vệ bằng mật khẩu.', { cause: error });
    if (error.name === 'InvalidPDFException') throw new Error('Tệp PDF bị hỏng hoặc sai định dạng.', { cause: error });
    throw error;
  } finally {
    worker?.terminate();
    await pdf.close();
  }
}
