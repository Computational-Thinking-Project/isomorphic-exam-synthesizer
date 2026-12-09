const codeOf = (error) => error?.errorCode || error?.response?.data?.error_code;
const locked = (status) => ['approved', 'exported'].includes(status);
const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function validPublicCode(code, legacy) {
  return typeof code === 'string' && (legacy
    ? Boolean(code.trim()) // Backfill preserves existing codes; never renumber legacy rounds.
    : /^[1-9]\d{2}$/.test(code) && Number(code) >= 101);
}
const rejectionMessages = {
  ERR_FINALIZE_PREVIEW_STALE: 'Bản xem trước đã thay đổi. Hãy kiểm tra lại và xác nhận lại.',
  ERR_BANK_CAPACITY_EXCEEDED: 'Bộ đề đã hết chỗ cho lượt này. Cần chọn lại đích lưu trước khi duyệt.',
  ERR_BANK_TARGET_INVALID: 'Đích lưu không còn hợp lệ. Cần chọn lại đích lưu trước khi duyệt.',
  ERR_BANK_INPUT_INVALID: 'Thông tin lưu đề chưa hợp lệ. Cần sửa thông tin trước khi duyệt.',
};
function recoveryMessage(error) {
  const code = codeOf(error);
  if (code === 'ERR_FINALIZE_RECEIPT_UNAVAILABLE' || code === 'ERR_FINALIZE_RECEIPT_INVALID') {
    return 'Chưa đọc được kết quả duyệt đã lưu của lượt này. Vui lòng tải lại; chưa thể duyệt lại.';
  }
  if (error?.response?.status === 401 || error?.response?.status === 403) {
    return 'Chưa xác minh được quyền truy cập lượt này. Vui lòng kiểm tra đăng nhập và thử tải lại.';
  }
  return 'Chưa khôi phục được kết quả duyệt. Vui lòng thử tải lại; chưa thể duyệt lại.';
}

export function readReceipt(raw, sessionId) {
  const versions = raw?.versions;
  if (raw?.session_id !== sessionId || !locked(raw.status) ||
      typeof raw.approved_at !== 'string' || !Number.isFinite(Date.parse(raw.approved_at)) ||
      !isUuid(raw.bank_item_id) ||
      !['create_new', 'append_existing'].includes(raw.save_action) ||
      !(raw.preview_revision === null || (typeof raw.preview_revision === 'string' && raw.preview_revision.trim())) ||
      !Array.isArray(versions) || !versions.length || versions.some((v) =>
        !isUuid(v.version_id) ||
        !validPublicCode(v.public_version_code, raw.preview_revision === null)) ||
      new Set(versions.map((v) => v.version_id)).size !== versions.length ||
      new Set(versions.map((v) => v.public_version_code)).size !== versions.length) {
    throw Object.assign(new Error('Kết quả duyệt đã lưu không hợp lệ.'), {
      errorCode: 'ERR_FINALIZE_RECEIPT_INVALID',
    });
  }
  return { ...raw, versions: versions.map((v) => ({ ...v })) };
}

// Each controller belongs to exactly one account/session lifetime. Disposing it
// invalidates both reads and uncertain writes; no mutation is replayed automatically.
export function createFinalizeController(client, sessionId) {
  let state = { phase: 'loading', receipt: null, error: null };
  let epoch = 0;
  let disposed = false;
  let pending = false;
  let abort;
  const listeners = new Set();
  const emit = (next) => { state = next; listeners.forEach((fn) => fn()); };
  const current = (id) => !disposed && id === epoch;
  async function recover(id, config) {
    try {
      const raw = await client.receipt(sessionId, config);
      if (current(id)) emit({ phase: 'saved', receipt: readReceipt(raw, sessionId), error: null });
    } catch (error) {
      if (!current(id)) return;
      if (codeOf(error) !== 'ERR_FINALIZE_RECEIPT_NOT_FOUND' || error?.response?.status !== 404) throw error;
      const session = await client.session(sessionId, config);
      if (!current(id)) return;
      if (session?.id !== sessionId || locked(session.status)) {
        throw new Error('Chưa đọc được kết quả duyệt của lượt này. Chỉ tải lại để khôi phục.', { cause: error });
      }
      if (session.status !== 'reviewed') {
        emit({ phase: 'resume', receipt: null, status: session.status, session, error: null });
        return;
      }
      emit({ phase: 'preview', receipt: null, session, error: null });
    }
  }
  async function load() {
    if (disposed || pending) return;
    const id = ++epoch;
    abort?.abort();
    abort = new AbortController();
    emit({ phase: 'loading', receipt: null, error: null });
    try { await recover(id, { signal: abort.signal }); }
    catch (error) { if (current(id)) emit({ phase: 'blocked', receipt: null, error: recoveryMessage(error) }); }
  }
  async function approve(revision) {
    if (disposed || pending || state.phase !== 'preview' || typeof revision !== 'string' || !revision.trim()) {
      throw new Error('Cần tải bản xem trước có revision hợp lệ trước khi duyệt.');
    }
    pending = true;
    const id = ++epoch;
    abort?.abort();
    abort = new AbortController();
    emit({ phase: 'approving', receipt: null, error: null });
    let writeError;
    try { await client.approve(sessionId, revision, { signal: abort.signal }); }
    catch (error) { writeError = error; }
    if (!current(id)) return;
    // Even a successful response is reconciled against the durable receipt.
    try {
      await recover(id, { signal: abort.signal });
      if (current(id) && state.phase === 'preview') emit({ ...state,
        error: rejectionMessages[codeOf(writeError)] ||
          'Chưa có kết quả duyệt đã lưu. Hãy kiểm tra bản xem trước trước khi thử lại.',
      });
    } catch (error) {
      if (current(id)) emit({ phase: 'blocked', receipt: null,
        error: recoveryMessage(error) });
    } finally { pending = false; }
    if (current(id) && state.phase !== 'saved') throw new Error(state.error || 'Chưa xác nhận được kết quả duyệt.');
    return current(id) ? state.receipt : undefined;
  }
  return {
    getSnapshot: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    load, approve,
    dispose() { disposed = true; epoch++; abort?.abort(); listeners.clear(); },
  };
}
