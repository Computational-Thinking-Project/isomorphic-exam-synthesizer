import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Navigate, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { createDraftRenameStore } from './draftRenameStore.js';
import { bankPath, stage1Path } from '../../sessionPaths.js';
import { isSignOutPending, useAuthStore } from '../auth/authStore.js';
import DashboardPage from './DashboardPage.jsx';
import { createSession, deleteSession, getSessionDetail } from '../../services/sessions.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { createSessionOpener, sessionDestination } from './sessionDestination.js';
import CloneSessionModal from './CloneSessionModal.jsx';
import DeleteSessionModal from './DeleteSessionModal.jsx';
import { canDeleteSession } from './DashboardSessionCard.jsx';
import { cloneSessionForDashboard } from './cloneSessionForDashboard.js';
import { createSessionEntryController } from '../stage1-ingestion/sessionEntry.js';
import { isSourceRoutePath } from '../entry/sourceArrivalIntent.js';
import '../../styles/library.css';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';

const DEFAULT_DRAFT_METADATA = { title: 'Bộ đề mới', subject: 'Toán', grade: 12 };
const deleteConflicts = {
  ERR_SESSION_BUSY_GENERATING: 'Đang sinh đề, chưa thể xóa.',
  ERR_REVIEW_OPERATION_ACTIVE: 'Đang có thao tác duyệt câu, chưa thể xóa.',
};

function normalizeCompletedItem(item, userId) {
  return {
    ...item,
    id: item.id ?? item.bank_item_id ?? item.session_id,
    title: item.title ?? item.display_name,
    status: item.status ?? 'approved',
    isCompleted: true,
    user_id: userId,
  };
}

function updatedTimestamp(value) {
  if (!value) return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

export default function DashboardRoute({ bankEnabled = import.meta.env?.VITE_EXT04_BANK_ENABLED === 'true' } = {}) {
  const [params] = useSearchParams();
  const accountKey = useAuthStore(
    (state) => `${state.user?.id ?? ''}:${state.sessionVersion}`,
  );

  if (bankEnabled && (params.get('view') === 'bank' || params.has('bank_item_id'))) {
    return <Navigate to={bankPath(params.get('bank_item_id'))} replace />;
  }
  return <DashboardContent key={`${accountKey}:${bankEnabled}`} accountKey={accountKey}
    bankEnabled={bankEnabled} />;
}

function DashboardContent({ accountKey, bankEnabled }) {
  const navigate = useNavigate();
  const entry = useOutletContext();
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const isSigningOut = Boolean(entry?.isSigningOut);
  const signingOutRef = useRef(isSigningOut);
  signingOutRef.current = isSigningOut;
  const [notice, setNotice] = useState('');
  const user = useAuthStore((state) => state.user);
  const [pageInfo, setPageInfo] = useState(null);
  const [params, setParams] = useSearchParams();
  const page = Math.min(1000000, Math.max(1, Number.parseInt(params.get('page'), 10) || 1));
  const query = params.get('q') ?? '';
  const requestedStatus = params.get('status');
  const status = ['source', 'generation', 'review', 'finalize', 'completed'].includes(requestedStatus)
    ? requestedStatus
    : '';
  const setPage = useCallback((value, { replace = false } = {}) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    next.set('page', typeof value === 'function' ? value(page) : value);
    return next;
  }, { replace }), [page, setParams]);
  const recoveryPage = useRef(null);
  const [cloningSession, setCloningSession] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const deleteRequest = useRef(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createCancelled, setCreateCancelled] = useState(false);
  const createEventRef = useRef(null);
  const openEventRef = useRef(null);

  const isCurrent = useCallback(() => {
    if (isSignOutPending() || signingOutRef.current) return false;
    const auth = useAuthStore.getState();
    return auth.status === 'authenticated'
      && `${auth.user?.id ?? ''}:${auth.sessionVersion}` === accountKey;
  }, [accountKey]);

  const [opener] = useState(() => createSessionOpener({
    load: getSessionDetail,
    navigate,
    isCurrent,
    async resolveDestination(detail, { signal }) {
      if (bankEnabled && ['approved', 'exported'].includes(detail.status)) {
        const { items } = await listWorkspace('round', { sessionId: detail.id, signal });
        if (items[0]?.bank_item_id) return { path: bankPath(items[0].bank_item_id), notice: '' };
        if (import.meta.env?.VITE_EXT04_FINALIZE_ENABLED === 'true') {
          return { path: null, notice: 'Chưa xác định được bộ đề đã lưu. Vui lòng tải lại danh sách.' };
        }
      }
      return sessionDestination(detail);
    },
  }));
  const opening = useSyncExternalStore(opener.subscribe, opener.getSnapshot, opener.getSnapshot);
  const [renameStore] = useState(() => createDraftRenameStore({
    onSaved: () => { opener.cancel(); setRefreshKey((value) => value + 1); },
  }));
  useEffect(() => { renameStore.activate(); return () => renameStore.dispose(); }, [renameStore]);

  const makeCreator = useCallback(() => createSessionEntryController({
    create: createSession,
    load: () => Promise.resolve(null),
    isCurrent,
    onCreated: (newId) => {
      const target = stage1Path(newId);
      entryRef.current?.prepareSourceArrival?.(createEventRef.current, target);
      navigate(target);
    },
  }), [isCurrent, navigate]);

  const [creator, setCreator] = useState(makeCreator);
  const creation = useSyncExternalStore(creator.subscribe, creator.getSnapshot, creator.getSnapshot);
  const creating = !createCancelled && (creation.phase === 'creating' || creation.phase === 'created');

  useEffect(() => () => opener.cancel(), [opener]);
  useEffect(() => () => creator.cancel(), [creator]);
  useEffect(() => () => deleteRequest.current?.abort(), []);
  useEffect(() => () => entryRef.current?.cancelSourceWarmup?.(), []);

  useEffect(() => entry?.registerBeforeSignOut?.(() => {
    signingOutRef.current = true;
    const wasCreating = creator.getSnapshot().phase === 'creating';
    opener.cancel();
    creator.cancel();
    if (wasCreating) setCreateCancelled(true);
    if (deleteRequest.current) {
      deleteRequest.current.abort();
      deleteRequest.current = null;
      setDeletion((current) => current?.phase === 'submitting'
        ? { ...current, phase: 'uncertain', error: 'Chưa xác nhận được kết quả xóa. Hãy kiểm tra lại.' }
        : current);
    }
    renameStore.cancel();
    entryRef.current?.cancelSourceWarmup?.();
    setNotice('');
  }), [entry, opener, creator, renameStore]);

  useEffect(() => {
    if (creation.phase === 'error') {
      entryRef.current?.cancelSourceWarmup?.();
    }
  }, [creation.phase]);

  const totalPages = pageInfo
    ? Math.max(1, Math.ceil(pageInfo.total / pageInfo.pageSize))
    : 1;

  const isPageReady = pageInfo?.page === page && pageInfo?.query === query && pageInfo?.status === status;

  const loadSessions = useCallback(async ({ signal } = {}) => {
    setPageInfo(null);

    try {
      if (status === 'completed') {
        const result = bankEnabled
          ? await listWorkspace('recent', { sort: 'updated', status: 'completed', query, signal })
          : await listWorkspace('grading', { page, query, sort: 'updated', signal });

        signal?.throwIfAborted();
        const items = result.items.map((item) => normalizeCompletedItem(item, user?.id));
        const pageSize = result.page_size || 20;
        const lastPage = Math.max(1, Math.ceil(result.total / pageSize));

        if (!bankEnabled && page > lastPage) {
          if (recoveryPage.current === page) {
            recoveryPage.current = null;
            throw new Error('Danh sách tiếp tục thay đổi. Vui lòng thử lại.');
          }
          recoveryPage.current = lastPage;
          setPage(lastPage, { replace: true });
          return [];
        }
        recoveryPage.current = null;

        setPageInfo({
          query,
          status,
          total: result.total,
          page: result.page,
          pageSize,
        });

        return items;
      }

      const readRevision = renameStore.beginRead();
      const draftsPromise = listWorkspace('drafts', { page, query, status: status || undefined, sort: 'updated', signal });
      const completedPromise = status === '' && bankEnabled && page === 1
        ? listWorkspace('recent', { sort: 'updated', status: 'completed', query, signal }).catch(() => null)
        : Promise.resolve(null);
      const [draftsResult, completedResult] = await Promise.all([draftsPromise, completedPromise]);

      signal?.throwIfAborted();
      const draftItems = draftsResult.items.map((item) => ({ ...item, title: item.title ?? item.display_name, user_id: user?.id }));
      if (bankEnabled) renameStore.reconcile(draftItems, readRevision);

      const lastPage = Math.max(
        1,
        Math.ceil(draftsResult.total / draftsResult.page_size),
      );

      if (page > lastPage) {
        if (recoveryPage.current === page) {
          recoveryPage.current = null;
          throw new Error('Danh sách tiếp tục thay đổi. Vui lòng thử lại.');
        }
        recoveryPage.current = lastPage;
        setPage(lastPage, { replace: true });
        return [];
      }
      recoveryPage.current = null;

      let items = draftItems;
      let total = draftsResult.total;
      if (completedResult?.items?.length > 0) {
        const completedItems = completedResult.items.map((item) => normalizeCompletedItem(item, user?.id));
        const seenIds = new Set(draftItems.map((item) => item.id));
        const uniqueCompleted = completedItems.filter((item) => !seenIds.has(item.id));
        items = [...draftItems, ...uniqueCompleted].sort((a, b) => {
          const tb = updatedTimestamp(b.updated_at);
          const ta = updatedTimestamp(a.updated_at);
          if (tb === ta) return 0;
          return tb > ta ? 1 : -1;
        });
        total = draftsResult.total + (Number.isInteger(completedResult.total) ? completedResult.total : completedItems.length);
      }

      setPageInfo({
        query,
        status,
        total,
        page: draftsResult.page,
        pageSize: draftsResult.page_size,
      });

      return items;
    } catch (cause) {
      if (signal?.aborted) throw cause;

      const messages = {
        403: 'Bạn không có quyền tải danh sách lượt tạo đề.',
        429: 'Bạn thao tác quá nhanh. Hãy chờ một chút rồi thử lại.',
      };

      throw new Error(
        messages[cause?.response?.status]
        ?? 'Không tải được danh sách lượt tạo đề. Vui lòng thử lại.',
        { cause },
      );
    }
  }, [page, bankEnabled, query, status, renameStore, setPage, user?.id]);

  function handleCloneSuccess(newSession) {
    if (!isCurrent()) return;
    setCloningSession(null);
    setPageInfo(null);
    setParams({}, { replace: true });
    setRefreshKey((value) => value + 1);
    setNotice(`Đã nhân bản thành công: ${newSession.title}.`);
  }

  function handleCheckSessions() {
    if (isSignOutPending() || signingOutRef.current || isSigningOut) return;
    creator.cancel();
    setCreateCancelled(false);
    setCreator(makeCreator());
    setPageInfo(null);
    setRefreshKey((value) => value + 1);
  }

  function handleCreate(event) {
    if (isSignOutPending() || signingOutRef.current || isSigningOut || creating || creation.createUncertain) return;
    opener.cancel();
    setNotice('');
    setCreateCancelled(false);
    const snapshotEvent = event ? { detail: event.detail } : null;
    createEventRef.current = snapshotEvent;
    entryRef.current?.beginSourceWarmup?.(snapshotEvent);
    void creator.submit(DEFAULT_DRAFT_METADATA);
  }

  function handleCancelCreate() {
    creator.cancel();
    entryRef.current?.cancelSourceWarmup?.();
    setCreateCancelled(true);
  }

  function handleOpen(selected, event) {
    if (isSignOutPending() || signingOutRef.current || isSigningOut || deleteRequest.current || deletion?.session.id === selected.id) return;
    setNotice('');
    if (bankEnabled && selected.bank_item_id && (selected.isCompleted || ['approved', 'exported'].includes(selected.status))) {
      entryRef.current?.cancelSourceWarmup?.();
      navigate(bankPath(selected.bank_item_id));
      return;
    }
    const snapshotEvent = event ? { detail: event.detail } : null;
    openEventRef.current = snapshotEvent;
    if (['draft', 'blueprinted'].includes(selected.status)) {
      entryRef.current?.beginSourceWarmup?.(snapshotEvent);
    } else {
      entryRef.current?.cancelSourceWarmup?.();
    }
    void opener.open(selected.session_id ?? selected.id, {
      onBeforeNavigate: (path) => {
        if (isSourceRoutePath(path)) {
          entryRef.current?.prepareSourceArrival?.(openEventRef.current, path);
        } else {
          entryRef.current?.cancelSourceWarmup?.();
        }
      },
      onAbortOrFail: () => entryRef.current?.cancelSourceWarmup?.(),
    });
  }

  function handleCancelOpen() {
    opener.cancel();
    entryRef.current?.cancelSourceWarmup?.();
  }

  function handleSelectDelete(selected) {
    if (isSignOutPending() || signingOutRef.current || isSigningOut || !isPageReady || deletion || deleteRequest.current || cloningSession?.id === selected.id ||
        !isCurrent() || selected.user_id !== user?.id || !canDeleteSession(selected) ||
        selected.status === 'generating' || renameStore.entry(selected.id).getSnapshot().phase !== 'idle') return;
    handleCancelOpen();
    setNotice('');
    setDeletion({ session: selected, phase: 'confirm', error: '' });
  }

  function handleCloseDelete() {
    if (isSignOutPending() || deleteRequest.current) return;
    if (deletion?.phase === 'uncertain') {
      setPageInfo(null);
      setRefreshKey((value) => value + 1);
    }
    setDeletion(null);
  }

  async function handleDelete({ readOnly = false } = {}) {
    if (isSignOutPending() || signingOutRef.current || isSigningOut || deleteRequest.current || !isCurrent() ||
        deletion?.phase !== (readOnly ? 'uncertain' : 'confirm')) return;
    const selected = deletion.session;
    if (renameStore.entry(selected.id).getSnapshot().phase !== 'idle') return;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const { signal } = controller;
    const canApply = () => !signal.aborted && isCurrent();
    const refresh = () => {
      setRefreshKey((value) => value + 1);
    };
    const finish = (notice) => {
      setDeletion(null);
      setNotice(notice);
      document.getElementById('library-heading')?.focus();
    };
    setDeletion({ session: selected, phase: 'submitting', error: '' });
    try {
      if (!readOnly) {
        try {
          await deleteSession(selected.id, { signal });
          if (!canApply()) return;
          refresh();
          finish('Đã xóa đề nháp.');
          return;
        } catch (cause) {
          if (!canApply()) return;
          const status = cause.response?.status;
          const data = cause.response?.data;
          const code = data?.error_code ?? data?.detail?.code;
          if (status === 404) {
            refresh();
            finish('Lượt tạo đề không còn khả dụng.');
            return;
          }
          const message = {
            400: 'Lượt tạo đề cần xóa không hợp lệ.',
            401: 'Phiên đăng nhập cần được xác thực lại. Hãy tải lại danh sách.',
            403: 'Bạn không có quyền xóa lượt tạo đề này.',
            409: Object.hasOwn(deleteConflicts, code) ? deleteConflicts[code] : 'Lượt tạo đề đang có thao tác khác, chưa thể xóa.',
            422: 'Lượt tạo đề cần xóa không hợp lệ.',
            423: 'Lượt tạo đề đã được khóa, không thể xóa.',
            429: 'Bạn thao tác quá nhanh. Hãy chờ một chút rồi thử lại.',
          }[status];
          if (message) {
            if ([401, 409, 423].includes(status)) refresh();
            setDeletion({ session: selected, phase: 'failed', error: message });
            return;
          }
        }
      }

      let message = 'Chưa xác nhận được kết quả xóa. Bạn có thể kiểm tra lại.';
      try {
        await getSessionDetail(selected.id, { signal });
        message = 'Lượt tạo đề vẫn đọc được. Kết quả yêu cầu xóa chưa được xác nhận.';
      } catch (cause) {
        if (canApply() && cause.response?.status === 404) {
          refresh();
          finish('Lượt tạo đề không còn khả dụng.');
          return;
        }
      }
      if (canApply()) {
        refresh();
        setDeletion({ session: selected, phase: 'uncertain', error: message });
      }
    } finally {
      if (deleteRequest.current === controller) deleteRequest.current = null;
    }
  }

  const pagination = isPageReady && totalPages > 1 ? <nav aria-label="Phân trang phiên đề" className="library-pagination">
    <button type="button" disabled={page <= 1} onClick={() => { handleCancelOpen(); setPage((value) => value - 1); }}>
      <ChevronLeft size={16} aria-hidden="true" /><span>Trước</span>
    </button>
    <p role="status">{`Trang ${page} / ${totalPages}`}<span>{`Tổng ${pageInfo.total} phiên`}</span></p>
    <button type="button" disabled={page >= totalPages} onClick={() => { handleCancelOpen(); setPage((value) => value + 1); }}>
      <span>Sau</span><ChevronRight size={16} aria-hidden="true" />
    </button>
  </nav> : null;

  return <div className="library-route paper-ui">
    <DashboardPage key={refreshKey} loadSessions={loadSessions}
      allowRename={bankEnabled} query={query} statusFilter={status} renameStore={renameStore}
      onStatusChange={(value) => {
        handleCancelOpen();
        setParams((previous) => {
          const next = new URLSearchParams(previous);
          if (value) next.set('status', value);
          else next.delete('status');
          next.delete('page');
          return next;
        });
      }}
      onQueryChange={(value) => {
        handleCancelOpen();
        setParams((previous) => {
          const next = new URLSearchParams(previous);
          if (value) next.set('q', value);
          else next.delete('q');
          next.delete('page');
          return next;
        }, { replace: true });
      }}
      onRefresh={() => { handleCancelOpen(); setRefreshKey((value) => value + 1); }}
      total={isPageReady ? pageInfo.total : null} pagination={pagination} arrival={entry?.libraryArrival}
      openingSessionId={opening.phase === 'loading' ? opening.sessionId : null}
      isCreating={creating || creation.createUncertain || isSigningOut}
      onCreate={isSigningOut ? undefined : handleCreate}
      onOpen={isSigningOut ? undefined : handleOpen}
      onDelete={handleSelectDelete}
      deletingSessionId={deletion?.session.id}
      onClone={(selected) => {
        if (isSignOutPending() || signingOutRef.current || isSigningOut || !isPageReady || deleteRequest.current || deletion?.session.id === selected.id) return;
        handleCancelOpen(); setNotice(''); setCloningSession(selected);
      }} />
    <AtelierToastStack>
      {notice && (
        <AtelierToast tone="success" resetKey={notice} onDismiss={() => setNotice('')}>
          <p>{notice}</p>
        </AtelierToast>
      )}
      {creating && (
        <AtelierToast
          tone="loading"
          actions={<button type="button" className="atelier-toast-action" onClick={handleCancelCreate}>Hủy</button>}
        >
          <p>Đang khởi tạo phiên mới…</p>
        </AtelierToast>
      )}
      {createCancelled && (
        <AtelierToast
          tone="warning"
          actions={<button type="button" className="atelier-toast-action" onClick={handleCheckSessions}>Tải lại danh sách</button>}
        >
          <p>Đã dừng chờ khởi tạo phiên mới. Hãy tải lại danh sách để kiểm tra trước khi tạo lại.</p>
        </AtelierToast>
      )}
      {creation.phase === 'error' && creation.error && (
        <AtelierToast
          tone="error"
          role="alert"
          actions={<button type="button" className="atelier-toast-action" onClick={handleCheckSessions}>Tải lại danh sách</button>}
        >
          <p>{creation.error}</p>
        </AtelierToast>
      )}
      {opening.phase === 'loading' && (
        <AtelierToast
          tone="loading"
          actions={<button type="button" className="atelier-toast-action" onClick={handleCancelOpen}>Hủy mở phiên</button>}
        >
          <p>Đang mở phiên…</p>
        </AtelierToast>
      )}
      {opening.notice && (
        <AtelierToast
          tone="warning"
          role="alert"
          actions={<button type="button" className="atelier-toast-action" onClick={handleCheckSessions}>Tải lại danh sách</button>}
        >
          <p>{opening.notice}</p>
        </AtelierToast>
      )}
      {opening.error && (
        <AtelierToast
          tone="error"
          role="alert"
          actions={<button type="button" className="atelier-toast-action" onClick={() => handleOpen({ id: opening.sessionId, status: 'draft' }, openEventRef.current)}>Thử mở lại</button>}
        >
          <p>{opening.error}</p>
        </AtelierToast>
      )}
    </AtelierToastStack>
    <CloneSessionModal isOpen={Boolean(cloningSession)} session={cloningSession}
      onClose={() => setCloningSession(null)} onSuccess={handleCloneSuccess}
      isSigningOut={isSigningOut} onCheckLibrary={handleCheckSessions} cloneFn={cloneSessionForDashboard} />
    <DeleteSessionModal session={deletion?.session} phase={deletion?.phase} error={deletion?.error} isSigningOut={isSigningOut}
      onClose={handleCloseDelete} onConfirm={() => void handleDelete()}
      onCheck={() => void handleDelete({ readOnly: true })} />
  </div>;
}
