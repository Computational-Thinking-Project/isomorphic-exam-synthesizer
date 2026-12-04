export const EXPORTABLE_STATUSES = new Set(['approved', 'exported']);
export const POLL_INTERVAL_MS = 2000;
export const MAX_POLL_DURATION_MS = 120000;
const URL_EXPIRY_BUFFER_MS = 5000;

export const HEADER_VISIBLE_FIELDS = [
  'title',
  'school',
  'subject',
  'exam_type',
  'grade',
  'semester',
  'academic_year',
  'exam_date',
  'duration_minutes',
];

export const STUDENT_VISIBLE_FIELDS = [
  'student_name',
  'student_id',
  'student_class',
];

export const DEFAULT_DOCUMENTS = ['exam', 'answer_key', 'solutions'];

export const DEFAULT_EXPORT_CONFIG = {
  visible_fields: [...HEADER_VISIBLE_FIELDS, ...STUDENT_VISIBLE_FIELDS],
  answer_sheet: 'none',
  formats: ['pdf'],
  documents: [...DEFAULT_DOCUMENTS],
};

function normalizeDocuments(docs) {
  const raw = Array.isArray(docs) && docs.length > 0 ? docs : DEFAULT_DOCUMENTS;
  const filtered = raw.filter((v) => typeof v === 'string' && v !== 'omr_sheet');
  const unique = Array.from(new Set(filtered));
  return unique.length > 0 ? unique : [...DEFAULT_DOCUMENTS];
}

function cloneDefaultConfig() {
  return {
    visible_fields: [...DEFAULT_EXPORT_CONFIG.visible_fields],
    answer_sheet: DEFAULT_EXPORT_CONFIG.answer_sheet,
    formats: [...DEFAULT_EXPORT_CONFIG.formats],
    documents: [...DEFAULT_DOCUMENTS],
  };
}

function normalizeConfigForCompare(config) {
  const visibleFields = Array.isArray(config?.visible_fields)
    ? Array.from(new Set(config.visible_fields.filter((v) => typeof v === 'string'))).sort()
    : [];
  const answerSheet = typeof config?.answer_sheet === 'string' && config.answer_sheet
    ? config.answer_sheet
    : 'none';
  const formats = Array.isArray(config?.formats) && config.formats.length > 0
    ? Array.from(new Set(config.formats.filter((v) => typeof v === 'string'))).sort()
    : ['pdf'];
  const documents = normalizeDocuments(config?.documents).sort();
  return { visibleFields, answerSheet, formats, documents };
}

/**
 * Compare two ExportConfig objects ignoring array ordering differences.
 */
export function areExportConfigsEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  const na = normalizeConfigForCompare(a);
  const nb = normalizeConfigForCompare(b);
  if (na.answerSheet !== nb.answerSheet) return false;
  if (na.visibleFields.length !== nb.visibleFields.length) return false;
  if (na.formats.length !== nb.formats.length) return false;
  if (na.documents.length !== nb.documents.length) return false;
  for (let i = 0; i < na.visibleFields.length; i += 1) {
    if (na.visibleFields[i] !== nb.visibleFields[i]) return false;
  }
  for (let i = 0; i < na.formats.length; i += 1) {
    if (na.formats[i] !== nb.formats[i]) return false;
  }
  for (let i = 0; i < na.documents.length; i += 1) {
    if (na.documents[i] !== nb.documents[i]) return false;
  }
  return true;
}

function cloneExportConfig(config) {
  if (!config || typeof config !== 'object') return config;
  const cloned = { ...config };
  if (Array.isArray(config.visible_fields)) {
    cloned.visible_fields = [...config.visible_fields];
  }
  if (Array.isArray(config.formats)) {
    cloned.formats = [...config.formats];
  }
  if (Array.isArray(config.documents)) {
    cloned.documents = [...config.documents];
  }
  return cloned;
}

/**
 * Determine whether an in-flight/uncertain export attempt targets a different package
 * than the currently confirmed packagingKey/effectiveConfig (F116-10).
 */
export function isAttemptDifferentFromConfirmed(attempt, currentState) {
  if (!attempt || !currentState?.packagingKey) return false;
  if (!attempt.hasBody) {
    return currentState.identityKind !== 'legacy_default' && currentState.identityKind !== 'ext_default';
  }
  if (currentState.identityKind !== 'configured' || !currentState.effectiveConfig) {
    return true;
  }
  return !areExportConfigsEqual(attempt.config, currentState.effectiveConfig);
}

export function makeStorageKey(accountKey, sessionId) {
  const safeAccount = accountKey ? String(accountKey).trim() : 'anonymous';
  return `export_state:${safeAccount}:${sessionId}`;
}

function persistState(storage, accountKey, sessionId, data) {
  if (!storage || !sessionId) return;
  try {
    const key = makeStorageKey(accountKey, sessionId);
    storage.setItem(
      key,
      JSON.stringify({
        sessionId,
        accountKey: accountKey || null,
        packagingKey: data.packagingKey ?? null,
        identityKind: data.identityKind ?? null,
        effectiveConfig: data.effectiveConfig ?? null,
        selectedConfig: data.selectedConfig ?? null,
        selectedDocuments: data.selectedDocuments ?? null,
        purpose: data.purpose ?? 'standard',
        updatedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota or private browsing exceptions safely
  }
}

function clearPersistedState(storage, accountKey, sessionId) {
  if (!storage || !sessionId) return;
  try {
    const key = makeStorageKey(accountKey, sessionId);
    storage.removeItem(key);
  } catch {
    // Ignore storage errors safely
  }
}

function extractErrorCode(cause) {
  const data = cause?.response?.data;
  if (typeof data?.error_code === 'string' && data.error_code) return data.error_code;
  if (typeof data?.code === 'string' && data.code) return data.code;
  return null;
}

export function formatExportError(cause, action = 'general') {
  const status = cause?.response?.status;
  const code = extractErrorCode(cause);

  if (status === 401) {
    return 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.';
  }
  if (status === 403) {
    return 'Bạn không có quyền thực hiện thao tác xuất đề cho phiên này.';
  }
  if (status === 404) {
    if (code === 'ERR_EXPORT_PACKAGE_NOT_FOUND' || action === 'download' || action === 'status') {
      return 'Không tìm thấy gói xuất đề đã lưu hoặc gói đã hết hạn. Vui lòng bấm xuất bản lại.';
    }
    if (action === 'answer_key') {
      return 'Không tìm thấy dữ liệu đáp án cho phiên hoặc phiên bản này.';
    }
    return 'Không tìm thấy phiên hoặc bạn không có quyền truy cập.';
  }
  if (status === 409) {
    if (code === 'ERR_INVALID_SESSION_STATE') {
      return 'Bộ đề chưa được phê duyệt cuối.';
    }
    if (code === 'ERR_EXPORT_SNAPSHOT_INVALID') {
      return 'Không thể xuất bộ đề vì dữ liệu đã lưu chưa vượt qua kiểm tra tính hợp lệ.';
    }
    if (code === 'ERR_EXPORT_NOT_READY') {
      return 'Gói đề thi chưa sẵn sàng để tải. Vui lòng kiểm tra lại trạng thái đóng gói.';
    }
    return 'Thao tác xuất đề đang gặp xung đột. Vui lòng kiểm tra lại trạng thái.';
  }
  if (code === 'ERR_EXPORT_QUESTION_LIMIT') {
    return 'Số lượng câu hỏi vượt quá giới hạn cho phép của mẫu xuất đề.';
  }
  if (code === 'ERR_EXPORT_CONFIG_INVALID') {
    return 'Cấu hình xuất bản không hợp lệ. Vui lòng kiểm tra lại các trường đã chọn.';
  }
  if (code === 'ERR_EXPORT_OMR_UNAVAILABLE') {
    return 'Mẫu phiếu trả lời trắc nghiệm (OMR) hiện đang được kiểm định và tạm thời chưa khả dụng.';
  }
  if (status === 422 || code === 'ERR_EXPORT_BUILD_FAILED') {
    return 'Không thể đóng gói đề thi (lỗi tạo tệp đầu ra). Vui lòng kiểm tra dữ liệu và thử lại.';
  }
  if (status === 423) {
    return 'Phiên đang bị khóa thao tác chỉnh sửa.';
  }
  if (status === 503 || status === 504 || !status) {
    if (action === 'export') {
      return 'Chưa xác nhận được kết quả đóng gói từ máy chủ. Vui lòng bấm "Kiểm tra trạng thái" trước khi thử lại.';
    }
    if (action === 'download') {
      return 'Tạm thời chưa cấp được liên kết tải xuống. Vui lòng thử lại sau.';
    }
    if (action === 'answer_key') {
      return 'Dịch vụ tải đáp án tạm thời gián đoạn. Vui lòng thử lại.';
    }
    return 'Dịch vụ xuất đề tạm thời gián đoạn. Vui lòng thử lại.';
  }
  return 'Không thể xử lý yêu cầu xuất đề. Vui lòng thử lại.';
}

function parseExpiryMs(grant, nowFn) {
  if (typeof grant?.expires_at === 'string') {
    const parsed = Date.parse(grant.expires_at);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (Number.isFinite(grant?.expires_in) && grant.expires_in > 0) {
    return nowFn() + grant.expires_in * 1000;
  }
  return null;
}

function normalizeArtifact(payload, sessionId) {
  const fallbackName = `exam_bundle_${sessionId}.zip`;
  const sizeBytes = Number.isFinite(payload?.size_bytes)
    ? payload.size_bytes
    : (Number.isFinite(payload?.size) ? payload.size : null);
  const sha256 = typeof payload?.sha256 === 'string'
    ? payload.sha256
    : (typeof payload?.hash === 'string' ? payload.hash : null);
  return {
    filename: typeof payload?.filename === 'string' && payload.filename ? payload.filename : fallbackName,
    size_bytes: sizeBytes,
    sha256,
    size: sizeBytes,
    hash: sha256,
  };
}

/**
 * State machine cho màn hình xuất đề và tải ZIP (W4-MVP-09 / EXT-03).
 * Nhận adapter qua dependency injection để cô lập với chi tiết HTTP adapter.
 */
export function createExportController({
  loadSession,
  getStatus,
  triggerExport,
  issueDownloadUrl,
  fetchAnswerKey,
  openDownload = () => {},
  configuredExportEnabled = true,
  storage = (typeof window !== 'undefined' && window.sessionStorage) ? window.sessionStorage : null,
  isCurrent = () => true,
  now = () => Date.now(),
  scheduleTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  pollIntervalMs = POLL_INTERVAL_MS,
  maxPollDurationMs = MAX_POLL_DURATION_MS,
} = {}) {
  const initialState = {
    phase: 'idle',
    sessionId: null,
    accountKey: null,
    detail: null,
    artifact: null,
    downloadGrant: null,
    selectedConfig: cloneDefaultConfig(),
    selectedDocuments: [...DEFAULT_DOCUMENTS],
    purpose: 'standard',
    effectiveConfig: null,
    packagingKey: null,
    identityKind: null,
    lastAttemptedExport: null,
    error: '',
    errorCode: null,
    busyAction: null,
    answerKeyBusy: false,
    answerKeyError: '',
  };

  let state = { ...initialState };
  let revision = 0;
  let request = null;
  let answerKeyRequest = null;
  let pollTimer = null;
  let pollStartedAt = 0;
  const listeners = new Set();

  const publish = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const stopPolling = () => {
    if (pollTimer !== null) {
      clearTimer(pollTimer);
      pollTimer = null;
    }
  };

  const cancel = () => {
    revision += 1;
    stopPolling();
    request?.abort();
    request = null;
    answerKeyRequest?.abort();
    answerKeyRequest = null;
    state = { ...initialState };
    listeners.forEach((listener) => listener());
  };

  const beginRequest = () => {
    stopPolling();
    request?.abort();
    request = new AbortController();
    const version = revision;
    const signal = request.signal;
    return {
      signal,
      current: () => revision === version && !signal.aborted && isCurrent(),
    };
  };

  const beginAnswerKeyRequest = () => {
    // Isolate separate answer-key download lifecycle from active export polling (F116-06).
    answerKeyRequest?.abort();
    answerKeyRequest = new AbortController();
    const version = revision;
    const signal = answerKeyRequest.signal;
    return {
      signal,
      current: () => revision === version && !signal.aborted && isCurrent(),
    };
  };

  const hasExportAdapters = () => (
    typeof getStatus === 'function'
    && typeof triggerExport === 'function'
    && typeof issueDownloadUrl === 'function'
  );

  const persistSnapshot = (sessionId = state.sessionId) => {
    persistState(storage, state.accountKey, sessionId, {
      packagingKey: state.packagingKey,
      identityKind: state.identityKind,
      effectiveConfig: state.effectiveConfig,
      selectedConfig: state.selectedConfig,
      selectedDocuments: state.selectedDocuments,
      purpose: state.purpose,
    });
  };

  const applyStatusSnapshot = (sessionId, snapshot, { allowStartPoll = true } = {}) => {
    const statusValue = snapshot?.state ?? snapshot?.status;
    const packagingKey = snapshot?.packaging_key !== undefined ? snapshot.packaging_key : state.packagingKey;
    const packagingChanged = snapshot?.packaging_key !== undefined && snapshot.packaging_key !== state.packagingKey;
    const identityKind = snapshot?.identity_kind !== undefined ? snapshot.identity_kind : state.identityKind;
    const effectiveConfig = snapshot?.effective_config !== undefined
      ? snapshot.effective_config
      : (packagingChanged ? null : state.effectiveConfig);

    if (statusValue === 'ready') {
      stopPolling();
      publish({
        phase: 'ready_to_download',
        artifact: normalizeArtifact(snapshot, sessionId),
        packagingKey,
        identityKind,
        effectiveConfig,
        lastAttemptedExport: null,
        // A ready refresh may select a new packager version with the same filename.
        // Reauthorize the next download instead of reusing an older artifact URL.
        downloadGrant: null,
        error: '',
        errorCode: null,
        busyAction: null,
      });
      persistSnapshot(sessionId);
      return;
    }
    if (statusValue === 'preparing' || statusValue === 'pending') {
      publish({
        phase: 'preparing',
        artifact: null,
        packagingKey,
        identityKind,
        effectiveConfig,
        lastAttemptedExport: null,
        error: '',
        errorCode: null,
        busyAction: null,
      });
      persistSnapshot(sessionId);
      if (allowStartPoll) {
        startPolling(sessionId, packagingKey);
      }
      return;
    }
    if (statusValue === 'failed') {
      stopPolling();
      const code = snapshot?.error_code ?? snapshot?.code ?? null;
      publish({
        phase: 'failed',
        artifact: null,
        packagingKey,
        identityKind,
        effectiveConfig,
        lastAttemptedExport: null,
        downloadGrant: null,
        error: 'Quá trình đóng gói đề thi gặp lỗi. Bạn có thể bấm thử đóng gói lại.',
        errorCode: typeof code === 'string' ? code : null,
        busyAction: null,
      });
      return;
    }
    stopPolling();
    publish({
      phase: 'ready_to_export',
      artifact: null,
      packagingKey,
      identityKind,
      effectiveConfig,
      lastAttemptedExport: null,
      downloadGrant: null,
      error: '',
      errorCode: null,
      busyAction: null,
    });
  };

  const startPolling = (sessionId, key) => {
    stopPolling();
    pollStartedAt = now();
    const version = revision;

    const scheduleNext = () => {
      if (revision !== version || !isCurrent()) return;
      if (now() - pollStartedAt >= maxPollDurationMs) {
        stopPolling();
        publish({
          phase: 'poll_timeout',
          busyAction: null,
          error: 'Quá trình đóng gói mất nhiều thời gian hơn dự kiến. Hãy bấm "Kiểm tra trạng thái" để cập nhật.',
        });
        return;
      }

      pollTimer = scheduleTimer(async () => {
        pollTimer = null;
        if (revision !== version || !isCurrent()) return;
        const op = beginRequest();
        try {
          const snapshot = await getStatus(sessionId, {
            packagingKey: key || state.packagingKey,
            signal: op.signal,
          });
          if (!op.current()) return;
          const pollStatus = snapshot?.state ?? snapshot?.status;
          if (pollStatus === 'preparing' || pollStatus === 'pending') {
            if (now() - pollStartedAt >= maxPollDurationMs) {
              publish({
                phase: 'poll_timeout',
                busyAction: null,
                error: 'Quá trình đóng gói mất nhiều thời gian hơn dự kiến. Hãy bấm "Kiểm tra trạng thái" để cập nhật.',
              });
              return;
            }
            publish({ phase: 'preparing', error: '', busyAction: null });
            scheduleNext();
          } else {
            applyStatusSnapshot(sessionId, snapshot, { allowStartPoll: false });
          }
        } catch (cause) {
          if (!op.current()) return;
          if ((key || state.packagingKey) && cause?.response?.status === 404) {
            clearPersistedState(storage, state.accountKey, sessionId);
            publish({
              phase: 'ready_to_export',
              packagingKey: null,
              identityKind: null,
              effectiveConfig: null,
              artifact: null,
              downloadGrant: null,
              error: 'Gói xuất đề không còn tồn tại trên máy chủ. Vui lòng xuất lại.',
              errorCode: 'ERR_EXPORT_PACKAGE_NOT_FOUND',
              busyAction: null,
            });
            return;
          }
          publish({
            phase: 'error',
            busyAction: null,
            error: formatExportError(cause, 'status'),
            errorCode: extractErrorCode(cause),
          });
        }
      }, pollIntervalMs);
    };

    scheduleNext();
  };

  const executeExport = async (configToSend, { allowFromError = false } = {}) => {
    if (
      state.busyAction !== null
      || !state.detail
      || !EXPORTABLE_STATUSES.has(state.detail.status)
      || !hasExportAdapters()
      || state.phase === 'preparing'
      || (state.phase === 'error' && !allowFromError)
    ) {
      return;
    }

    const sessionId = state.sessionId;
    const attempt = configToSend === undefined
      ? { hasBody: false, config: null, outcome: 'pending' }
      : { hasBody: true, config: cloneExportConfig(configToSend), outcome: 'pending' };
    const op = beginRequest();
    publish({
      busyAction: 'export',
      downloadGrant: null,
      lastAttemptedExport: attempt,
      error: '',
      errorCode: null,
    });

    try {
      const result = await triggerExport(sessionId, configToSend, { signal: op.signal });
      if (!op.current()) return;
      const rawStatus = result?.state ?? result?.status;
      const normalizedStatus = rawStatus === 'pending' ? 'preparing' : (rawStatus || 'preparing');
      applyStatusSnapshot(sessionId, { ...result, state: normalizedStatus, status: normalizedStatus });
    } catch (cause) {
      if (!op.current()) return;
      const status = cause?.response?.status;
      if (status === 503 || status === 504 || !status) {
        publish({
          phase: 'error',
          busyAction: null,
          lastAttemptedExport: { ...attempt, outcome: 'uncertain' },
          error: formatExportError(cause, 'export'),
          errorCode: extractErrorCode(cause),
        });
        return;
      }
      publish({
        phase: 'failed',
        busyAction: null,
        lastAttemptedExport: { ...attempt, outcome: 'failed' },
        error: formatExportError(cause, 'export'),
        errorCode: extractErrorCode(cause),
      });
    }
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    cancel,

    setConfig(patch) {
      if (!patch || typeof patch !== 'object') return;
      const updated = {
        ...state.selectedConfig,
        ...patch,
      };
      if (Array.isArray(patch.visible_fields)) {
        updated.visible_fields = [...patch.visible_fields];
      }
      if (Array.isArray(patch.formats)) {
        updated.formats = [...patch.formats];
      }
      if (Array.isArray(patch.documents)) {
        updated.documents = normalizeDocuments(patch.documents);
      }
      publish({ selectedConfig: updated });
      persistSnapshot();
    },

    setDocuments(nextDocuments) {
      if (!Array.isArray(nextDocuments)) return;
      const filtered = ['exam', ...nextDocuments.filter((doc) => doc !== 'exam')];
      const unique = Array.from(new Set(filtered));
      const backendDocs = normalizeDocuments(unique);
      publish({
        selectedDocuments: unique,
        selectedConfig: { ...state.selectedConfig, documents: backendDocs },
      });
      persistSnapshot();
    },

    setPurpose(nextPurpose) {
      if (nextPurpose !== 'standard' && nextPurpose !== 'omr') return;
      const currentVisible = Array.isArray(state.selectedConfig.visible_fields)
        ? state.selectedConfig.visible_fields
        : [];
      const studentSet = new Set(STUDENT_VISIBLE_FIELDS);
      let nextVisible = currentVisible;
      let nextAnswerSheet = state.selectedConfig.answer_sheet;
      let nextDocuments = state.selectedDocuments.filter((doc) => doc !== 'omr_sheet');

      if (nextPurpose === 'omr') {
        nextVisible = currentVisible.filter((field) => !studentSet.has(field));
        nextAnswerSheet = 'omr_bubbles';
        nextDocuments = [...nextDocuments, 'omr_sheet'];
      } else {
        if (nextAnswerSheet === 'omr_bubbles') {
          nextAnswerSheet = 'none';
        }
        const hasStudent = currentVisible.some((field) => studentSet.has(field));
        if (!hasStudent) {
          nextVisible = [...currentVisible, ...STUDENT_VISIBLE_FIELDS];
        }
      }

      const updatedConfig = {
        ...state.selectedConfig,
        visible_fields: nextVisible,
        answer_sheet: nextAnswerSheet,
      };
      publish({
        purpose: nextPurpose,
        selectedConfig: updatedConfig,
        selectedDocuments: nextDocuments,
      });
      persistSnapshot();
    },

    resetConfig() {
      const reset = cloneDefaultConfig();
      publish({
        selectedConfig: reset,
        selectedDocuments: [...DEFAULT_DOCUMENTS],
        purpose: 'standard',
      });
      persistSnapshot();
    },

    async load(sessionId, { accountKey } = {}) {
      revision += 1;
      const op = beginRequest();

      let savedState = null;
      if (storage) {
        try {
          const raw = storage.getItem(makeStorageKey(accountKey, sessionId));
          if (raw) savedState = JSON.parse(raw);
        } catch {
          savedState = null;
        }
      }

      const packagingKey = savedState?.packagingKey || null;
      const identityKind = savedState?.identityKind || null;
      const effectiveConfig = savedState?.effectiveConfig || null;
      const selectedDocuments = Array.isArray(savedState?.selectedDocuments)
        ? [...savedState.selectedDocuments]
        : [...DEFAULT_DOCUMENTS];
      const selectedConfig = savedState?.selectedConfig
        ? {
          ...cloneDefaultConfig(),
          ...savedState.selectedConfig,
          documents: normalizeDocuments(savedState.selectedConfig.documents || selectedDocuments),
        }
        : cloneDefaultConfig();
      const purpose = savedState?.purpose === 'omr' ? 'omr' : 'standard';

      publish({
        ...initialState,
        phase: 'loading',
        sessionId,
        accountKey: accountKey || null,
        packagingKey,
        identityKind,
        effectiveConfig,
        selectedConfig,
        selectedDocuments,
        purpose,
        busyAction: 'load',
      });

      try {
        const detail = await loadSession(sessionId, { signal: op.signal });
        if (!op.current()) return;

        if (!EXPORTABLE_STATUSES.has(detail?.status)) {
          publish({
            phase: 'blocked',
            detail,
            busyAction: null,
            error: 'Phiên chưa ở trạng thái đã duyệt cuối. Vui lòng hoàn tất duyệt đề trước khi xuất bản.',
          });
          return;
        }

        if (!hasExportAdapters()) {
          publish({
            phase: 'unwired',
            detail,
            busyAction: null,
            error: '',
          });
          return;
        }

        publish({ detail });
        try {
          const snapshot = await getStatus(sessionId, { packagingKey, signal: op.signal });
          if (!op.current()) return;
          applyStatusSnapshot(sessionId, snapshot);
        } catch (cause) {
          if (!op.current()) return;
          if (packagingKey && cause?.response?.status === 404) {
            clearPersistedState(storage, accountKey, sessionId);
            publish({
              phase: 'ready_to_export',
              packagingKey: null,
              identityKind: null,
              effectiveConfig: null,
              artifact: null,
              downloadGrant: null,
              error: '',
              errorCode: null,
              busyAction: null,
            });
            return;
          }
          throw cause;
        }
      } catch (cause) {
        if (!op.current()) return;
        publish({
          phase: 'error',
          busyAction: null,
          error: formatExportError(cause, 'load'),
          errorCode: extractErrorCode(cause),
        });
      }
    },

    async startExport(customConfig) {
      if (customConfig === null || (!configuredExportEnabled && customConfig === undefined)) {
        await executeExport(undefined);
        return;
      }
      if (customConfig !== undefined) {
        await executeExport(customConfig);
        return;
      }
      // G5 I-EXT-05: Always send explicit config when configuredExportEnabled is true
      // so the backend selects `configured` identity and runs the split-PDF pipeline.
      const backendDocs = normalizeDocuments(state.selectedDocuments);
      await executeExport({
        ...state.selectedConfig,
        documents: backendDocs,
      });
    },

    async replayExport() {
      // F116-10: Retry the exact last attempted request first (e.g. failed B when A was already confirmed).
      if (state.lastAttemptedExport) {
        const allowFromError = state.lastAttemptedExport.outcome === 'uncertain';
        if (!state.lastAttemptedExport.hasBody) {
          await executeExport(undefined, { allowFromError });
          return;
        }
        await executeExport(state.lastAttemptedExport.config, { allowFromError });
        return;
      }
      // F113-02: legacy_default / ext_default MUST replay with no body;
      // only configured replays with the stored effectiveConfig.
      if (state.identityKind === 'legacy_default' || state.identityKind === 'ext_default') {
        await executeExport(undefined);
        return;
      }
      if (state.identityKind === 'configured') {
        const fallback = {
          ...state.selectedConfig,
          documents: normalizeDocuments(state.selectedDocuments),
        };
        await executeExport(state.effectiveConfig || fallback);
        return;
      }
      if (!configuredExportEnabled) {
        await executeExport(undefined);
        return;
      }
      await executeExport({
        ...state.selectedConfig,
        documents: normalizeDocuments(state.selectedDocuments),
      });
    },

    async startOtherFormatExport(format) {
      if (format !== 'tex' && format !== 'md') return;
      // Per I-EXT-05 / print_layout.py, non-PDF requests cannot customize PDF options;
      // pass formats only so backend applies MVP layout cleanly without ERR_EXPORT_CONFIG_INVALID.
      await executeExport({ formats: [format] });
    },

    async refreshStatus() {
      if (state.busyAction !== null || !state.detail || !hasExportAdapters()) {
        return;
      }

      // F116-10: On uncertain timeout of a new attempt B (different from confirmed A),
      // reconcile B directly via idempotent POST rather than polling old packagingKey A.
      if (
        state.phase === 'error'
        && state.lastAttemptedExport?.outcome === 'uncertain'
        && isAttemptDifferentFromConfirmed(state.lastAttemptedExport, state)
      ) {
        await executeExport(
          state.lastAttemptedExport.hasBody ? state.lastAttemptedExport.config : undefined,
          { allowFromError: true },
        );
        return;
      }

      const sessionId = state.sessionId;
      const op = beginRequest();
      publish({ busyAction: 'refresh', error: '', errorCode: null });

      try {
        const snapshot = await getStatus(sessionId, {
          packagingKey: state.packagingKey,
          signal: op.signal,
        });
        if (!op.current()) return;
        applyStatusSnapshot(sessionId, snapshot);
      } catch (cause) {
        if (!op.current()) return;
        if (state.packagingKey && cause?.response?.status === 404) {
          clearPersistedState(storage, state.accountKey, sessionId);
          publish({
            phase: 'ready_to_export',
            packagingKey: null,
            identityKind: null,
            effectiveConfig: null,
            lastAttemptedExport: null,
            artifact: null,
            downloadGrant: null,
            error: 'Gói xuất đề không còn tồn tại trên máy chủ. Vui lòng xuất lại.',
            errorCode: 'ERR_EXPORT_PACKAGE_NOT_FOUND',
            busyAction: null,
          });
          return;
        }
        publish({
          phase: 'error',
          busyAction: null,
          error: formatExportError(cause, 'status'),
          errorCode: extractErrorCode(cause),
        });
      }
    },

    async inspectConfirmedPackage() {
      if (state.busyAction !== null || !state.detail || !hasExportAdapters() || !state.packagingKey) {
        return;
      }

      const sessionId = state.sessionId;
      const op = beginRequest();
      publish({ busyAction: 'refresh', lastAttemptedExport: null, error: '', errorCode: null });

      try {
        const snapshot = await getStatus(sessionId, {
          packagingKey: state.packagingKey,
          signal: op.signal,
        });
        if (!op.current()) return;
        applyStatusSnapshot(sessionId, snapshot);
      } catch (cause) {
        if (!op.current()) return;
        if (cause?.response?.status === 404) {
          clearPersistedState(storage, state.accountKey, sessionId);
          publish({
            phase: 'ready_to_export',
            packagingKey: null,
            identityKind: null,
            effectiveConfig: null,
            lastAttemptedExport: null,
            artifact: null,
            downloadGrant: null,
            error: 'Gói xuất đề trước đó không còn tồn tại trên máy chủ. Vui lòng xuất lại.',
            errorCode: 'ERR_EXPORT_PACKAGE_NOT_FOUND',
            busyAction: null,
          });
          return;
        }
        publish({
          phase: 'error',
          busyAction: null,
          error: formatExportError(cause, 'status'),
          errorCode: extractErrorCode(cause),
        });
      }
    },

    async download() {
      if (
        state.busyAction !== null
        || state.phase !== 'ready_to_download'
        || !state.detail
        || typeof issueDownloadUrl !== 'function'
      ) {
        return;
      }

      const currentGrant = state.downloadGrant;
      const isGrantValid = (
        currentGrant?.url
        && currentGrant.expiresAtMs !== null
        && currentGrant.expiresAtMs > now() + URL_EXPIRY_BUFFER_MS
      );

      if (isGrantValid) {
        openDownload(currentGrant.url, currentGrant.filename);
        return;
      }

      const sessionId = state.sessionId;
      const op = beginRequest();
      publish({ busyAction: 'download', error: '', errorCode: null });

      try {
        const response = await issueDownloadUrl(sessionId, {
          packagingKey: state.packagingKey,
          signal: op.signal,
        });
        if (!op.current()) return;
        if (typeof response?.url !== 'string' || !response.url) {
          throw new Error('Missing download URL');
        }
        const filename = typeof response?.filename === 'string' && response.filename
          ? response.filename
          : (state.artifact?.filename || `exam_bundle_${sessionId}.zip`);
        const grant = {
          url: response.url,
          expiresAtMs: parseExpiryMs(response, now),
          filename,
        };
        publish({
          downloadGrant: grant,
          busyAction: null,
          error: '',
          errorCode: null,
        });
        openDownload(grant.url, grant.filename);
      } catch (cause) {
        if (!op.current()) return;
        publish({
          busyAction: null,
          downloadGrant: null,
          error: formatExportError(cause, 'download'),
          errorCode: extractErrorCode(cause),
        });
      }
    },

    async downloadAnswerKey({ target = 'original', versionId, format = 'csv' } = {}) {
      if (state.answerKeyBusy || !state.sessionId || typeof fetchAnswerKey !== 'function') {
        return;
      }
      if (target !== 'original' && target !== 'version') {
        publish({ answerKeyError: 'Mục tiêu tải đáp án không hợp lệ.' });
        return;
      }
      if (target === 'version' && (typeof versionId !== 'string' || versionId.trim() === '')) {
        publish({ answerKeyError: 'Vui lòng chọn mã đề hợp lệ để tải đáp án.' });
        return;
      }

      const sessionId = state.sessionId;
      const op = beginAnswerKeyRequest();
      publish({ answerKeyBusy: true, answerKeyError: '' });

      try {
        const data = await fetchAnswerKey(sessionId, {
          target,
          versionId: target === 'version' ? versionId.trim() : undefined,
          format,
          signal: op.signal,
        });
        if (!op.current()) return;

        const ext = format === 'json' ? 'json' : 'csv';
        const targetTag = target === 'version' && versionId ? `v_${versionId.trim()}` : 'original';
        const filename = `answer_key_${sessionId}_${targetTag}.${ext}`;

        let fileUrl;
        if (typeof data === 'string') {
          const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8';
          fileUrl = `data:${mime},` + encodeURIComponent(data);
        } else if (typeof data === 'object' && data !== null) {
          fileUrl = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data, null, 2));
        } else {
          fileUrl = String(data);
        }

        openDownload(fileUrl, filename);
        publish({ answerKeyBusy: false, answerKeyError: '' });
        return { data, filename, url: fileUrl };
      } catch (cause) {
        if (!op.current()) return;
        publish({
          answerKeyBusy: false,
          answerKeyError: formatExportError(cause, 'answer_key'),
        });
      }
    },
  };
}
