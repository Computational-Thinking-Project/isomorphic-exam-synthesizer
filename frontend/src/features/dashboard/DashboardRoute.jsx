import { stageSessionHandoff } from '../../services/sessionHandoff.js';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Navigate, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { createDraftRenameStore } from './draftRenameStore.js';
import { bankPath, stage1Path } from '../../sessionPaths.js';
import { isSignOutPending, useAuthStore } from '../auth/authStore.js';
import DashboardPage from './DashboardPage.jsx';
import { deleteSession, getSessionDetail } from '../../services/sessions.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { createSessionOpener, sessionDestination } from './sessionDestination.js';
import CloneSessionModal from './CloneSessionModal.jsx';
import CreateSessionModal from './CreateSessionModal.jsx';
import DeleteSessionModal from './DeleteSessionModal.jsx';
import { canDeleteSession } from './DashboardSessionCard.jsx';
import { cloneSessionForDashboard } from './cloneSessionForDashboard.js';
import { isSourceRoutePath } from '../entry/sourceArrivalIntent.js';
import '../../styles/library.css';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import { buildPaginationTokens, useDashboardPageSize } from './dashboardPagination.js';

const DEFAULT_SERVER_PAGE_SIZE = 20;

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
  const displayPageSize = useDashboardPageSize();
  const serverPageSizeRef = useRef(DEFAULT_SERVER_PAGE_SIZE);
  const blockCacheRef = useRef(new Map());
  const cacheGenerationRef = useRef('');
  const listRef = useRef(null);
  const scrollTargetPageRef = useRef(null);
  const [cloningSession, setCloningSession] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const deleteRequest = useRef(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalKey, setCreateModalKey] = useState(0);
  const [createWarning, setCreateWarning] = useState('');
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
    navigationState: stageSessionHandoff,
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

  useEffect(() => () => opener.cancel(), [opener]);
  useEffect(() => () => deleteRequest.current?.abort(), []);
  useEffect(() => () => entryRef.current?.cancelSourceWarmup?.(), []);

  useEffect(() => entry?.registerBeforeSignOut?.(() => {
    signingOutRef.current = true;
    opener.cancel();
    setCreateModalOpen(false);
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
    setCreateWarning('');
  }), [entry, opener, renameStore]);

  const totalPages = pageInfo
    ? Math.max(1, Math.ceil(pageInfo.total / pageInfo.pageSize))
    : 1;

  const isPageReady = pageInfo?.page === page
    && pageInfo?.query === query
    && pageInfo?.status === status
    && pageInfo?.pageSize === displayPageSize;

  const cacheGeneration = `${refreshKey}:${accountKey}:${bankEnabled}:${query}:${status}`;
  if (cacheGenerationRef.current !== cacheGeneration) {
    blockCacheRef.current.clear();
    cacheGenerationRef.current = cacheGeneration;
  }

  useEffect(() => {
    if (!pageInfo || pageInfo.query !== query || pageInfo.status !== status) return;
    const nextTotalPages = Math.max(1, Math.ceil(pageInfo.total / displayPageSize));
    if (page > nextTotalPages) {
      setPage(nextTotalPages, { replace: true });
    }
  }, [displayPageSize, page, pageInfo, query, setPage, status]);

  const loadSessions = useCallback(async ({ signal } = {}) => {
    setPageInfo(null);
    const cache = blockCacheRef.current;
    const startIndex = (page - 1) * displayPageSize;
    const estimatedServerPageSize = serverPageSizeRef.current || DEFAULT_SERVER_PAGE_SIZE;
    // A page can span two server blocks; either block may show that the list
    // shrank. Move once to the new last page, and stop if it shrinks again.
    const recoverPastEnd = (total) => {
      const lastPage = Math.max(1, Math.ceil(total / displayPageSize));
      if (page <= lastPage) return false;
      if (recoveryPage.current === page) {
        recoveryPage.current = null;
        cache.clear();
        throw new Error('Danh sách tiếp tục thay đổi. Vui lòng thử lại.');
      }
      recoveryPage.current = lastPage;
      cache.clear();
      setPage(lastPage, { replace: true });
      return true;
    };

    try {
      if (status === 'completed') {
        if (bankEnabled) {
          const cacheKey = `completed:${query}`;
          let cached = cache.get(cacheKey);
          if (!cached) {
            const result = await listWorkspace('recent', { sort: 'updated', status: 'completed', query, signal });
            signal?.throwIfAborted();
            const allItems = result.items.map((item) => normalizeCompletedItem(item, user?.id));
            cached = { items: allItems, total: allItems.length };
            cache.set(cacheKey, cached);
          }
          const lastPage = Math.max(1, Math.ceil(cached.total / displayPageSize));
          if (page > lastPage) {
            recoveryPage.current = lastPage;
            cache.delete(cacheKey);
            setPage(lastPage, { replace: true });
            return [];
          }
          recoveryPage.current = null;
          setPageInfo({
            query,
            status,
            total: cached.total,
            page,
            pageSize: displayPageSize,
          });
          return cached.items.slice(startIndex, startIndex + displayPageSize);
        }

        const readGradingBlock = async (targetApiPage) => {
          const cacheKey = `grading:${query}:${targetApiPage}`;
          const existing = cache.get(cacheKey);
          if (existing) return existing;
          const result = await listWorkspace('grading', { page: targetApiPage, query, sort: 'updated', signal });
          signal?.throwIfAborted();
          const resolvedSize = result.page_size || estimatedServerPageSize;
          serverPageSizeRef.current = resolvedSize;
          const block = {
            items: result.items.map((item) => normalizeCompletedItem(item, user?.id)),
            total: result.total,
            page: result.page,
            pageSize: resolvedSize,
          };
          cache.set(cacheKey, block);
          return block;
        };

        let targetApiPage = Math.floor(startIndex / estimatedServerPageSize) + 1;
        let primaryBlock = await readGradingBlock(targetApiPage);
        if (primaryBlock.pageSize !== estimatedServerPageSize) {
          const actualApiPage = Math.floor(startIndex / primaryBlock.pageSize) + 1;
          if (actualApiPage !== targetApiPage) {
            targetApiPage = actualApiPage;
            primaryBlock = await readGradingBlock(targetApiPage);
          }
        }

        if (recoverPastEnd(primaryBlock.total)) return [];

        const blockStartGlobal = (primaryBlock.page - 1) * primaryBlock.pageSize;
        const localStart = Math.max(0, startIndex - blockStartGlobal);
        let items = primaryBlock.items.slice(localStart, localStart + displayPageSize);
        let total = primaryBlock.total;
        if (items.length < displayPageSize && primaryBlock.page * primaryBlock.pageSize < primaryBlock.total) {
          const nextBlock = await readGradingBlock(primaryBlock.page + 1);
          total = nextBlock.total;
          if (recoverPastEnd(total)) return [];
          items = items.concat(nextBlock.items.slice(0, displayPageSize - items.length));
        }
        recoveryPage.current = null;

        setPageInfo({
          query,
          status,
          total,
          page,
          pageSize: displayPageSize,
        });
        return items;
      }

      const readDraftsBlock = async (targetApiPage) => {
        const cacheKey = `drafts:${query}:${status}:${targetApiPage}`;
        const existing = cache.get(cacheKey);
        if (existing) return existing;

        const readRevision = renameStore.beginRead();
        const draftsPromise = listWorkspace('drafts', { page: targetApiPage, query, status: status || undefined, sort: 'updated', signal });
        const completedPromise = status === '' && bankEnabled && targetApiPage === 1
          ? listWorkspace('recent', { sort: 'updated', status: 'completed', query, signal }).catch(() => null)
          : Promise.resolve(null);
        const [draftsResult, completedResult] = await Promise.all([draftsPromise, completedPromise]);

        signal?.throwIfAborted();
        const draftItems = draftsResult.items.map((item) => ({ ...item, title: item.title ?? item.display_name, user_id: user?.id }));
        if (bankEnabled) renameStore.reconcile(draftItems, readRevision);

        const resolvedSize = draftsResult.page_size || estimatedServerPageSize;
        serverPageSizeRef.current = resolvedSize;

        let items = draftItems;
        let total = draftsResult.total;
        let completedOffset = 0;
        if (completedResult?.items?.length > 0) {
          const completedItems = completedResult.items.map((item) => normalizeCompletedItem(item, user?.id));
          const seenIds = new Set(draftItems.map((item) => item.id));
          const uniqueCompleted = completedItems.filter((item) => !seenIds.has(item.id));
          completedOffset = uniqueCompleted.length;
          items = [...draftItems, ...uniqueCompleted].sort((a, b) => {
            const tb = updatedTimestamp(b.updated_at);
            const ta = updatedTimestamp(a.updated_at);
            if (tb === ta) return 0;
            return tb > ta ? 1 : -1;
          });
          total = draftsResult.total + (Number.isInteger(completedResult.total) ? completedResult.total : completedItems.length);
        }

        const block = {
          items,
          total,
          draftsTotal: draftsResult.total,
          page: draftsResult.page,
          pageSize: resolvedSize,
          completedOffset,
        };
        cache.set(cacheKey, block);
        return block;
      };

      const cachedBlock1 = cache.get(`drafts:${query}:${status}:1`);
      const knownCompletedOffset = cachedBlock1?.completedOffset ?? 0;

      let primaryBlock;
      if (cachedBlock1 && startIndex < cachedBlock1.items.length) {
        primaryBlock = cachedBlock1;
      } else {
        const draftIndex = Math.max(0, startIndex - knownCompletedOffset);
        let targetApiPage = Math.floor(draftIndex / estimatedServerPageSize) + 1;
        primaryBlock = await readDraftsBlock(targetApiPage);
        if (primaryBlock.page === 1 && primaryBlock.pageSize !== estimatedServerPageSize && startIndex >= primaryBlock.items.length) {
          const actualApiPage = Math.floor(Math.max(0, startIndex - primaryBlock.completedOffset) / primaryBlock.pageSize) + 1;
          if (actualApiPage > 1 && actualApiPage <= Math.max(1, Math.ceil(primaryBlock.total / displayPageSize))) {
            primaryBlock = await readDraftsBlock(actualApiPage);
          }
        }
      }

      if (recoverPastEnd(primaryBlock.total)) return [];

      const blockStartGlobal = primaryBlock.page === 1
        ? 0
        : (primaryBlock.page - 1) * primaryBlock.pageSize + knownCompletedOffset;
      const localStart = Math.max(0, startIndex - blockStartGlobal);
      let pagedItems = primaryBlock.items.slice(localStart, localStart + displayPageSize);
      let total = primaryBlock.total;

      if (
        pagedItems.length < displayPageSize
        && primaryBlock.page * primaryBlock.pageSize < primaryBlock.draftsTotal
      ) {
        const nextBlock = await readDraftsBlock(primaryBlock.page + 1);
        // Completed items only ride on block 1, so add them back to block 2's draft count.
        total = nextBlock.draftsTotal + (primaryBlock.total - primaryBlock.draftsTotal);
        if (recoverPastEnd(total)) return [];
        pagedItems = pagedItems.concat(nextBlock.items.slice(0, displayPageSize - pagedItems.length));
      }
      recoveryPage.current = null;

      setPageInfo({
        query,
        status,
        total,
        page,
        pageSize: displayPageSize,
      });

      return pagedItems;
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
  }, [page, bankEnabled, query, status, displayPageSize, renameStore, setPage, user?.id]);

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
    setCreateModalOpen(false);
    setCreateModalKey((value) => value + 1);
    setPageInfo(null);
    setRefreshKey((value) => value + 1);
  }

  function handleCreate(event) {
    if (isSignOutPending() || signingOutRef.current || isSigningOut) return;
    opener.cancel();
    setNotice('');
    setCreateWarning('');
    const snapshotEvent = event ? { detail: event.detail } : null;
    createEventRef.current = snapshotEvent;
    setCreateModalOpen(true);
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

  const handleCancelOpen = useCallback(() => {
    opener.cancel();
    entryRef.current?.cancelSourceWarmup?.();
  }, [opener]);

  const goToPage = useCallback((targetPage) => {
    const safePage = Math.max(1, targetPage);
    handleCancelOpen();
    scrollTargetPageRef.current = safePage;
    setPage(safePage);
  }, [handleCancelOpen, setPage]);

  const handleResultsReady = useCallback(() => {
    if (scrollTargetPageRef.current == null || scrollTargetPageRef.current !== page) return;
    scrollTargetPageRef.current = null;
    const reduced = typeof window !== 'undefined'
      && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    listRef.current?.scrollIntoView?.({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [page]);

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

  const paginationTokens = buildPaginationTokens(page, totalPages);
  const pagination = isPageReady && totalPages > 1 ? <nav aria-label="Phân trang phiên đề" className="library-pagination">
    <button
      type="button"
      className="library-pagination-nav"
      disabled={page <= 1}
      onClick={() => goToPage(page - 1)}
    >
      <ChevronLeft size={16} aria-hidden="true" /><span>Trước</span>
    </button>
    <div className="library-pagination-pages" role="group" aria-label="Chọn trang">
      {paginationTokens.map((token) => (
        token.type === 'ellipsis' ? (
          <span key={token.key} aria-hidden="true" className="library-pagination-ellipsis">…</span>
        ) : (
          <button
            key={token.page}
            type="button"
            aria-label={`Trang ${token.page}`}
            aria-current={token.page === page ? 'page' : undefined}
            className={`library-pagination-page${token.page === page ? ' is-active' : ''}`}
            onClick={() => {
              if (token.page !== page) goToPage(token.page);
            }}
          >
            {token.page}
          </button>
        )
      ))}
    </div>
    <button
      type="button"
      className="library-pagination-nav"
      disabled={page >= totalPages}
      onClick={() => goToPage(page + 1)}
    >
      <span>Sau</span><ChevronRight size={16} aria-hidden="true" />
    </button>
    <p role="status" className="library-pagination-status">
      {`Trang ${page} / ${totalPages}`}
      <span>{`Tổng ${pageInfo.total} phiên`}</span>
    </p>
  </nav> : null;

  return <div className="library-route paper-ui">
    <DashboardPage key={`page-${refreshKey}`} loadSessions={loadSessions}
      allowRename={bankEnabled} query={query} statusFilter={status} renameStore={renameStore}
      listRef={listRef} pageTransitionKey={page} onResultsReady={handleResultsReady}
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
      isCreating={createModalOpen || isSigningOut}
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
      {createWarning && (
        <AtelierToast tone="warning" role="alert" resetKey={createWarning} onDismiss={() => setCreateWarning('')}>
          <p>{createWarning}</p>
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
    <CreateSessionModal
      key={`create-modal-${createModalKey}`}
      isOpen={createModalOpen}
      onClose={() => setCreateModalOpen(false)}
      accountKey={accountKey}
      isSigningOut={isSigningOut}
      onWarning={(message) => setCreateWarning(message)}
      onCreatingStart={(submitEvent) => {
        if (submitEvent) createEventRef.current = submitEvent;
        entryRef.current?.beginSourceWarmup?.(createEventRef.current);
      }}
      onCreatingEnd={() => {
        entryRef.current?.cancelSourceWarmup?.();
      }}
      onCheckSessions={handleCheckSessions}
      onCreated={(newId) => {
        setCreateModalOpen(false);
        const targetPath = stage1Path(newId);
        entryRef.current?.prepareSourceArrival?.(createEventRef.current, targetPath);
        navigate(targetPath);
      }}
    />
    <CloneSessionModal isOpen={Boolean(cloningSession)} session={cloningSession}
      onClose={() => setCloningSession(null)} onSuccess={handleCloneSuccess}
      isSigningOut={isSigningOut} onCheckLibrary={handleCheckSessions} cloneFn={cloneSessionForDashboard} />
    <DeleteSessionModal session={deletion?.session} phase={deletion?.phase} error={deletion?.error} isSigningOut={isSigningOut}
      onClose={handleCloseDelete} onConfirm={() => void handleDelete()}
      onCheck={() => void handleDelete({ readOnly: true })} />
  </div>;
}
