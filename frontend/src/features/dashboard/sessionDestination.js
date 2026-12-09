import {
  exportPath,
  stage1Path,
  stage2Path,
  stage3Path,
  stage3PreviewPath,
} from '../../sessionPaths.js';

const pendingDestinations = new Set();

// Only connect destinations whose screen and contract have been handed over.
export function sessionDestination(session) {
  if (session.status === 'draft') {
    return { path: stage1Path(session.id), notice: '' };
  }
  if (session.status === 'blueprinted') {
    return {
      path:
        session.blueprint_summary?.is_ready === true
          ? stage2Path(session.id)
          : stage1Path(session.id),
      notice: '',
    };
  }
  if (['configured', 'generating', 'failed'].includes(session.status)) {
    return { path: stage2Path(session.id), notice: '' };
  }
  if (['partial_generated', 'generated'].includes(session.status)) {
    return { path: stage3Path(session.id), notice: '' };
  }
  if (session.status === 'reviewed') {
    return { path: stage3PreviewPath(session.id), notice: '' };
  }
  if (['approved', 'exported'].includes(session.status)) {
    return { path: exportPath(session.id), notice: '' };
  }
  return {
    path: null,
    notice: pendingDestinations.has(session.status)
      ? 'Màn tiếp tục cho trạng thái mới nhất của phiên chưa được kết nối. Bạn có thể nhân bản để bắt đầu một phiên nháp mới.'
      : 'Trạng thái mới nhất của phiên chưa được hỗ trợ. Vui lòng tải lại danh sách hoặc quay lại sau.',
  };
}

function openError(cause) {
  const messages = {
    401: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
    403: 'Bạn không có quyền mở phiên này.',
    404: 'Không tìm thấy phiên hoặc bạn không có quyền truy cập.',
    429: 'Bạn thao tác quá nhanh. Hãy chờ một chút rồi thử lại.',
  };
  return messages[cause?.response?.status]
    ?? 'Không mở được phiên. Vui lòng thử lại.';
}

export function createSessionOpener({ load, navigate, isCurrent, resolveDestination = sessionDestination, navigationState }) {
  const idle = { phase: 'idle', sessionId: null, notice: '', error: '' };
  let state = idle;
  let revision = 0;
  let request;
  const listeners = new Set();
  const publish = (next) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const cancel = () => {
    revision += 1;
    request?.abort();
    publish(idle);
  };
  return {
    getSnapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    cancel,
    async open(sessionId, { onBeforeNavigate, onAbortOrFail } = {}) {
      if (!isCurrent() || (state.phase === 'loading' && state.sessionId === sessionId)) return;
      cancel();
      const version = revision;
      const operation = new AbortController();
      request = operation;
      const current = () => version === revision && !operation.signal.aborted && isCurrent();
      publish({ ...idle, phase: 'loading', sessionId });
      try {
        const detail = await load(sessionId, { signal: operation.signal });
        if (!current()) {
          onAbortOrFail?.();
          return;
        }
        const destination = await resolveDestination(detail, { signal: operation.signal });
        if (!current()) {
          onAbortOrFail?.();
          return;
        }
        publish({ ...idle, phase: 'ready', sessionId, notice: destination.notice });
        if (destination.path) {
          onBeforeNavigate?.(destination.path, detail);
          const state = navigationState?.(detail, destination.path);
          navigate(destination.path, ...(state ? [{ state }] : []));
        } else {
          onAbortOrFail?.();
        }
      } catch (cause) {
        if (current()) {
          onAbortOrFail?.();
          publish({ ...idle, phase: 'error', sessionId, error: openError(cause) });
        }
      }
    },
  };
}
