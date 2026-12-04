import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Navigate, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { createDraftRenameStore } from './draftRenameStore.js';
import { bankPath, stage1Path } from '../../sessionPaths.js';
import { useAuthStore } from '../auth/authStore.js';
import DashboardPage from './DashboardPage.jsx';
import { createSession, deleteSession, getSessionDetail } from '../../services/sessions.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { createSessionOpener, sessionDestination } from './sessionDestination.js';
import CloneSessionModal from './CloneSessionModal.jsx';
import DeleteSessionModal from './DeleteSessionModal.jsx';
import { canDeleteSession } from './DashboardSessionCard.jsx';
import { cloneSessionForDashboard } from './cloneSessionForDashboard.js';
import { getSupabase } from '../../services/supabase.js';
import LibraryHeader from './LibraryHeader.jsx';
import { createSessionEntryController } from '../stage1-ingestion/sessionEntry.js';
import { isSourceRoutePath } from '../entry/sourceArrivalIntent.js';
import '../../styles/library.css';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

const DEFAULT_DRAFT_METADATA = { title: 'Bộ đề mới', subject: 'Toán', grade: 12 };
const deleteConflicts = {
  ERR_SESSION_BUSY_GENERATING: 'Đang sinh đề, chưa thể xóa.',
  ERR_REVIEW_OPERATION_ACTIVE: 'Đang có thao tác duyệt câu, chưa thể xóa.',
};

export default function DashboardRoute({ drafts = false, bankEnabled = import.meta.env?.VITE_EXT04_BANK_ENABLED === 'true', gradingEnabled = false } = {}) {
  const [params] = useSearchParams();
  const accountKey = useAuthStore(
    (state) => `${state.user?.id ?? ''}:${state.sessionVersion}`,
  );

  if (bankEnabled && (params.get('view') === 'bank' || params.has('bank_item_id'))) {
    return <Navigate to={bankPath(params.get('bank_item_id'))} replace />;
  }
  return <DashboardContent key={`${accountKey}:${bankEnabled}:${drafts}`} accountKey={accountKey}
    drafts={drafts} bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} />;
}

function DashboardContent({ accountKey, drafts, bankEnabled, gradingEnabled }) {
  const navigate = useNavigate();
  const entry = useOutletContext();
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const [notice, setNotice] = useState('');
  const user = useAuthStore((state) => state.user);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const session = useAuthStore((state) => state.session);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const [pageInfo, setPageInfo] = useState(null);
  const [params, setParams] = useSearchParams();
  const page = drafts ? Math.min(1000000, Math.max(1, Number.parseInt(params.get('page'), 10) || 1)) : 1;
  const query = drafts ? params.get('q') ?? '' : '';
  const activeTab = drafts ? params.get('status') ?? 'all' : params.get('sort') === 'created' ? 'created' : 'updated';
  const setPage = useCallback((value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    next.set('page', typeof value === 'function' ? value(page) : value);
    return next;
  }, { replace: true }), [page, setParams]);
  const recoveryPage = useRef(null);
  const [cloningSession, setCloningSession] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const deleteRequest = useRef(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createCancelled, setCreateCancelled] = useState(false);
  const createEventRef = useRef(null);
  const openEventRef = useRef(null);

  const isCurrent = useCallback(() => {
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

  useEffect(() => {
    if (creation.phase === 'error') {
      entryRef.current?.cancelSourceWarmup?.();
    }
  }, [creation.phase]);

  const totalPages = pageInfo
    ? Math.max(1, Math.ceil(pageInfo.total / pageInfo.pageSize))
    : 1;

  const isPageReady = pageInfo?.page === page && pageInfo?.tab === activeTab;

  const loadSessions = useCallback(async ({ signal } = {}) => {
    setPageInfo(null);

    try {
      const readRevision = renameStore.beginRead();
      const result = await listWorkspace(drafts ? 'drafts' : 'recent', {
        page, query, status: drafts && ['source', 'generation', 'review', 'finalize'].includes(activeTab)
          ? activeTab : undefined, sort: drafts ? 'updated' : activeTab, signal,
      });

      signal?.throwIfAborted();
      const items = result.items.map((item) => ({ ...item, title: item.title ?? item.display_name, user_id: user?.id }));
      if (drafts && bankEnabled) renameStore.reconcile(items, readRevision);

      const lastPage = Math.max(
        1,
        Math.ceil(result.total / result.page_size),
      );

      if (page > lastPage) {
        if (bankEnabled && recoveryPage.current === page) {
          recoveryPage.current = null;
          throw new Error('Danh sách tiếp tục thay đổi. Vui lòng thử lại.');
        }
        recoveryPage.current = lastPage;
        setPage(lastPage);
        return [];
      }
      recoveryPage.current = null;

      setPageInfo({
        tab: activeTab,
        total: result.total,
        page: result.page,
        pageSize: result.page_size,
      });

      return drafts ? items : items.slice(0, 10);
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
  }, [page, activeTab, bankEnabled, drafts, query, renameStore, setPage, user?.id]);

  function handleCloneSuccess(newSession) {
    setCloningSession(null);
    setPageInfo(null);
    setParams({}, { replace: true });
    setRefreshKey((value) => value + 1);
    setNotice(`Đã nhân bản thành công: ${newSession.title}.`);
  }

  function handleCheckSessions() {
    creator.cancel();
    setCreateCancelled(false);
    setCreator(makeCreator());
    setPageInfo(null);
    setRefreshKey((value) => value + 1);
  }

  const displayName = user?.name?.trim() || user?.email || 'Tài khoản';

  const metadata =
    user?.id && session?.user?.id === user.id
      ? session.user.user_metadata
      : null;

  const avatarUrl = [metadata?.avatar_url, metadata?.picture].find(
    (value) =>
      typeof value === 'string' &&
      value.trim().startsWith('https://'),
  )?.trim() || '';

  async function handleSignOut() {
    if (isSigningOut) return;

    opener.cancel();
    creator.cancel();
    entryRef.current?.cancelSourceWarmup?.();
    setIsSigningOut(true);
    setSignOutError('');
    setNotice('');

    try {
      const { error } = await getSupabase().auth.signOut({
        scope: 'local',
      });

      if (error) throw error;
    } catch {
      setSignOutError('Không thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setIsSigningOut(false);
    }
  }

  function handleCreate(event) {
    if (creating || creation.createUncertain) return;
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
    if (deleteRequest.current || deletion?.session.id === selected.id) return;
    setNotice('');
    if (bankEnabled && selected.bank_item_id) {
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
    if (deletion || deleteRequest.current || cloningSession?.id === selected.id ||
        !isCurrent() || selected.user_id !== user?.id || !canDeleteSession(selected) ||
        selected.status === 'generating' || renameStore.entry(selected.id).getSnapshot().phase !== 'idle') return;
    handleCancelOpen();
    setNotice('');
    setDeletion({ session: selected, phase: 'confirm', error: '' });
  }

  function handleCloseDelete() {
    if (!deleteRequest.current) setDeletion(null);
  }

  async function handleDelete({ readOnly = false } = {}) {
    if (deleteRequest.current || !isCurrent() ||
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

  const pagination = drafts && isPageReady && totalPages > 1 ? <nav aria-label="Phân trang phiên đề" className="library-pagination">
    <button type="button" disabled={page <= 1} onClick={() => { handleCancelOpen(); setPage((value) => value - 1); }}>
      <ChevronLeft size={16} aria-hidden="true" /><span>Trước</span>
    </button>
    <p role="status">{`Trang ${page} / ${totalPages}`}<span>{`Tổng ${pageInfo.total} phiên`}</span></p>
    <button type="button" disabled={page >= totalPages} onClick={() => { handleCancelOpen(); setPage((value) => value + 1); }}>
      <span>Sau</span><ChevronRight size={16} aria-hidden="true" />
    </button>
  </nav> : null;

  return <div className="library-route paper-ui">
    <LibraryHeader displayName={displayName} avatarUrl={avatarUrl} avatarKey={`${user?.id}:${sessionVersion}:${avatarUrl}`}
      onSignOut={handleSignOut}
      isSigningOut={isSigningOut} bankEnabled={bankEnabled} gradingEnabled={gradingEnabled} />
    <DashboardPage key={refreshKey} loadSessions={loadSessions}
      drafts={drafts} draftsOnly={drafts && bankEnabled} query={query} renameStore={renameStore}
      onQueryChange={(value) => setParams((previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set('q', value);
        else next.delete('q');
        next.delete('page');
        return next;
      }, { replace: true })}
      onRefresh={() => { handleCancelOpen(); setRefreshKey((value) => value + 1); }}
      activeTab={activeTab} total={drafts && isPageReady ? pageInfo.total : null} pagination={pagination} arrival={entry?.libraryArrival}
      onTabChange={(tab) => {
        if (tab === activeTab && page === 1) return;
        handleCancelOpen(); setPageInfo(null);
        setParams((previous) => {
          const next = new URLSearchParams(previous);
          next.delete('page');
          next.set(drafts ? 'status' : 'sort', tab);
          return next;
        }, { replace: true });
      }}
      openingSessionId={opening.phase === 'loading' ? opening.sessionId : null}
      isCreating={creating || creation.createUncertain}
      onCreate={handleCreate}
      onOpen={handleOpen}
      onDelete={drafts ? handleSelectDelete : undefined}
      deletingSessionId={deletion?.session.id}
      onClone={drafts ? (selected) => {
        if (deleteRequest.current || deletion?.session.id === selected.id) return;
        handleCancelOpen(); setNotice(''); setCloningSession(selected);
      } : undefined}>
      {signOutError && <p role="alert" className="library-notice library-error">{signOutError}</p>}
      {isSigningOut && <p role="status" className="library-notice">Đang đăng xuất…</p>}
      {notice && <p role="status" className="library-notice">{notice}</p>}
      {creating && <div className="library-notice library-opening">
        <Loader2 size={16} aria-hidden="true" /><p role="status">Đang khởi tạo phiên mới…</p>
        <button type="button" onClick={handleCancelCreate}>Hủy</button>
      </div>}
      {createCancelled && <div className="library-notice library-opening">
        <p role="status">Đã dừng chờ khởi tạo phiên mới. Hãy tải lại danh sách để kiểm tra trước khi tạo lại.</p>
        <button type="button" onClick={handleCheckSessions}>Tải lại danh sách</button>
      </div>}
      {creation.phase === 'error' && creation.error && <div className="library-notice library-error library-opening">
        <p role="alert">{creation.error}</p>
        <button type="button" onClick={handleCheckSessions}>Tải lại danh sách</button>
      </div>}
      {opening.phase === 'loading' && <div className="library-notice library-opening">
        <Loader2 size={16} aria-hidden="true" /><p role="status">Đang mở phiên…</p>
        <button type="button" onClick={handleCancelOpen}>Hủy mở phiên</button>
      </div>}
      {opening.notice && <div role="alert" className="library-notice">
        <p>{opening.notice}</p>
        <button type="button" onClick={handleCheckSessions}>Tải lại danh sách</button>
      </div>}
      {opening.error && <div className="library-notice library-error"><p role="alert">{opening.error}</p>
        <button type="button" onClick={() => handleOpen({ id: opening.sessionId, status: 'draft' }, openEventRef.current)}>Thử mở lại</button></div>}
    </DashboardPage>
    <CloneSessionModal isOpen={Boolean(cloningSession)} session={cloningSession}
      onClose={() => setCloningSession(null)} onSuccess={handleCloneSuccess}
      onCheckLibrary={handleCheckSessions} cloneFn={cloneSessionForDashboard} />
    <DeleteSessionModal session={deletion?.session} phase={deletion?.phase} error={deletion?.error}
      onClose={handleCloseDelete} onConfirm={() => void handleDelete()}
      onCheck={() => void handleDelete({ readOnly: true })} />
  </div>;
}
