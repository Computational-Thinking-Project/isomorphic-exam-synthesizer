import useFolioMotion from './useFolioMotion.js';
import useDisclosure from './useDisclosure.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Filter, FolderOpen, Plus, Search } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import DashboardSessionCard from './DashboardSessionCard.jsx';
import { SkeletonBlock, SkeletonRegion } from '../../components/AtelierSkeleton.jsx';

const DASHBOARD_SKELETON_WIDTHS = ['62%', '74%', '54%', '68%'];

function DashboardListSkeleton() {
  return (
    <SkeletonRegion label="Đang tải danh sách đề…" className="library-skeleton-list">
      {DASHBOARD_SKELETON_WIDTHS.map((titleWidth, index) => (
        <div key={index} className="library-skeleton-card">
          <div className="library-skeleton-row">
            <SkeletonBlock width={titleWidth} height={18} radius={7} />
            <SkeletonBlock width={88} height={24} radius={999} />
          </div>
          <div className="library-skeleton-row">
            <SkeletonBlock width="42%" height={13} radius={6} />
            <SkeletonBlock width={64} height={24} radius={8} />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

const STAGE_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'source', label: 'Nhập đề gốc' },
  { value: 'generation', label: 'Cấu hình và sinh đề' },
  { value: 'review', label: 'Kiểm duyệt' },
  { value: 'finalize', label: 'Rà soát và phê duyệt' },
  { value: 'completed', label: 'Đã hoàn thành' },
];

export default function DashboardPage({ loadSessions, onCreate, onOpen, onClone, onDelete, deletingSessionId, reconcile = null, openingSessionId = null,
  isCreating = false, total = null, pagination, children, arrival,
  allowRename = false, query = '', statusFilter = '', onStatusChange, onQueryChange, onRefresh, renameStore,
  listRef = null, pageTransitionKey = 1, onResultsReady = null,
  blueprintProgressById = null, onVisibleSessionsChange = null }) {
  const location = useLocation();
  const [requestKey, setRequestKey] = useState(0);
  const filter = useDisclosure();
  const filterOpen = filter.open;
  const [searchInput, setSearchInput] = useState(query);
  const debounceTimer = useRef(null);
  const onQueryChangeRef = useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;
  const lastLoader = useRef(null);
  const [{ status, items, error, settled }, setState] = useState({ status: 'loading', items: [], error: '' });

  function cancelPendingSearch() {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  }

  useEffect(() => {
    cancelPendingSearch();
    setSearchInput(query);
  }, [location.key, location.search, query]);

  useEffect(() => {
    cancelPendingSearch();
    if (searchInput === query) return undefined;
    debounceTimer.current = setTimeout(() => {
      debounceTimer.current = null;
      onQueryChangeRef.current?.(searchInput);
    }, 300);
    return cancelPendingSearch;
  }, [searchInput, query]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    // Revalidate a confirmed delete in place. A new filter or page still loads independently.
    const background = Boolean(reconcile && lastLoader.current?.loader === loadSessions
      && lastLoader.current.requestKey === requestKey);
    lastLoader.current = { loader: loadSessions, requestKey };
    if (!background) setState({ status: 'loading', items: [], error: '' });
    async function load() {
      try {
        const sessions = await loadSessions({ signal: controller.signal, background });
        if (!Array.isArray(sessions)) throw new Error('Dữ liệu danh sách chưa hợp lệ.');
        if (active) setState({ status: 'success', items: sessions, error: '', settled: reconcile });
      } catch (cause) {
        if (active) setState({ status: 'error', items: [], error: cause instanceof Error && cause.message
          ? cause.message : 'Không tải được danh sách đề. Vui lòng thử lại.' });
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [loadSessions, requestKey, reconcile]);

  useEffect(() => {
    if (status === 'success') {
      onResultsReady?.();
    }
  }, [status, pageTransitionKey, items, onResultsReady]);

  const removedId = deletingSessionId ?? (settled !== reconcile ? reconcile?.id : null);
  const visible = useMemo(
    () => (removedId ? items.filter((item) => item.id !== removedId) : items),
    [items, removedId],
  );
  useEffect(() => {
    onVisibleSessionsChange?.(status === 'success' ? visible : []);
  }, [onVisibleSessionsChange, status, visible]);
  useFolioMotion(listRef, items, removedId, pageTransitionKey);
  const count = (total ?? items.length) - (items.length - visible.length);
  const search = query.trim();
  const emptyTitle = search || statusFilter ? 'Không có kết quả phù hợp' : 'Chưa có bộ đề nào';

  return (
    <section className="atelier-library" aria-labelledby="library-heading">
      <div className="library-layout">
        <div className="library-column" data-library-column>
          <div className="library-controls" data-library-controls>
            <h1 id="library-heading" tabIndex={-1}>Tổng quan</h1>
            <button type="button" className="library-primary library-create" data-entry-cta="" disabled={!onCreate || isCreating} onClick={onCreate}>
              <Plus size={18} aria-hidden="true" /><span>Tạo bộ đề mới</span>
            </button>
          </div>
          <div className="library-paper-anchor" aria-hidden="true" />
        </div>
        <div ref={listRef} className="library-list" data-library-list data-reconciling={removedId ? true : undefined}>
          <h2 className="library-section-title">Danh sách bộ đề <span className="library-count" role="status">
            {status === 'success' && `(${Math.max(0, count)})`}
            {deletingSessionId && <span className="library-deleting">Đang xóa bộ đề…</span>}
          </span></h2>
          <div className="library-toolbar">
            <label className="library-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" maxLength={255} aria-label="Tìm bộ đề" placeholder="Tìm theo tên bộ đề…"
                value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            </label>
            <button
              type="button"
              className={`library-filter-toggle${filterOpen ? ' is-open' : ''}${statusFilter ? ' has-filter' : ''}`}
              data-filter-toggle=""
              aria-label="Lọc theo trạng thái"
              aria-expanded={filterOpen}
              aria-controls="library-stage-tags"
              title="Lọc theo trạng thái"
              ref={filter.trigger}
              onClick={filter.toggle}
            >
              {statusFilter && STAGE_FILTER_OPTIONS.find(option => option.value === statusFilter)?.label}
              <span className="library-filter-toggle-icon" aria-hidden="true">
                <Filter size={18} strokeWidth={1.75} />
              </span>
              {statusFilter && <span className="library-filter-dot" data-filter-dot="" aria-hidden="true" />}
            </button>
            <div
              ref={filter.panel}
              id="library-stage-tags"
              className={`library-filter-drawer${filterOpen ? ' is-open' : ''}`}
              data-filter-drawer=""
              aria-hidden={!filterOpen} inert={filterOpen ? undefined : ''}
            >
              <div className="library-filter-drawer-inner">
                <div className="library-stage-tags" role="group" aria-label="Lọc theo trạng thái">
                  {STAGE_FILTER_OPTIONS.map((option) => {
                    const active = statusFilter === option.value;
                    return (
                      <button
                        key={option.value || 'all'}
                        type="button"
                        className={`library-stage-tag${active ? ' is-active' : ''}`}
                        data-stage-tag={option.value}
                        aria-pressed={active}
                        tabIndex={filterOpen ? 0 : -1}
                        onClick={() => { filter.close(); onStatusChange?.(option.value); }}
                      >
                        <span className="library-stage-tag-label">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          {children}
          <div className="library-results" aria-label="Danh sách bộ đề" aria-busy={status === 'loading' || Boolean(removedId)}>
            {status === 'loading' && <DashboardListSkeleton />}
            {status === 'error' && <div className="library-state" role="alert">
              <AlertCircle size={28} aria-hidden="true" /><h2>Không tải được danh sách đề</h2><p>{error}</p>
              <button type="button" className="library-secondary" onClick={() => setRequestKey((key) => key + 1)}>Thử lại</button>
            </div>}
            {status === 'success' && items.length === 0 && <div className="library-state" role="status">
              <FolderOpen size={32} aria-hidden="true" /><h2>{emptyTitle}</h2>
              {search && <button type="button" className="library-secondary" onClick={() => onQueryChange?.('')}>Xóa tìm kiếm</button>}
            </div>}
            {status === 'success' && items.length > 0 && <ul key={pageTransitionKey} className="library-folios" aria-label="Danh sách bộ đề" data-page-key={pageTransitionKey}
              style={{ '--arrival-delay': arrival ? `${-Math.max(0, performance.now() - arrival.startedAt)}ms` : '0ms' }}>
              {visible.map((session) => <li key={session.id} data-folio={session.id}><DashboardSessionCard session={session}
                blueprintProgress={blueprintProgressById?.[session.id] ?? null}
                onOpen={onOpen ? (selected, event) => {
                  cancelPendingSearch();
                  setSearchInput(query);
                  return onOpen(selected, event);
                } : undefined}
                onClone={onClone} onDelete={onDelete} deleting={Boolean(removedId)}
                openingSessionId={openingSessionId} onRefresh={onRefresh}
                renameController={allowRename ? renameStore?.entry(session.id) : undefined} /></li>)}
            </ul>}
          </div>
          {pagination}
        </div>
      </div>
    </section>
  );
}
