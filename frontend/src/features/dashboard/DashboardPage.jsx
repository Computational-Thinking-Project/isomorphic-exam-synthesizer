import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, FolderOpen, Plus, Search } from 'lucide-react';
import DashboardSessionCard from './DashboardSessionCard.jsx';
import { DRAFTS_ROUTE } from '../../sessionPaths.js';

const draftTabs = [['all', 'Tất cả'], ['source', 'Nhập đề gốc'], ['generation', 'Cấu hình và sinh đề'],
  ['review', 'Kiểm duyệt'], ['finalize', 'Rà soát và phê duyệt']];
const recentTabs = [['updated', 'Mới chỉnh sửa'], ['created', 'Mới tạo']];

export default function DashboardPage({ loadSessions, onCreate, onOpen, onClone, onDelete, deletingSessionId, openingSessionId = null,
  isCreating = false, activeTab = 'all', onTabChange, total = null, pagination, children, arrival,
  drafts = false, draftsOnly = false, query = '', onQueryChange, onRefresh, renameStore }) {
  const [requestKey, setRequestKey] = useState(0);
  const [{ status, items, error }, setState] = useState({ status: 'loading', items: [], error: '' });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState({ status: 'loading', items: [], error: '' });
    async function load() {
      try {
        const sessions = await loadSessions({ signal: controller.signal });
        if (!Array.isArray(sessions)) throw new Error('Dữ liệu danh sách chưa hợp lệ.');
        if (active) setState({ status: 'success', items: sessions, error: '' });
      } catch (cause) {
        if (active) setState({ status: 'error', items: [], error: cause instanceof Error && cause.message
          ? cause.message : 'Không tải được danh sách đề. Vui lòng thử lại.' });
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [loadSessions, requestKey]);

  const search = query.trim();
  const filtered = drafts && (search || activeTab !== 'all');
  const emptyTitle = filtered ? 'Không có kết quả phù hợp'
    : drafts ? 'Chưa có đề đang thực hiện' : 'Chưa có đề nào';

  return (
    <section className="atelier-library" aria-labelledby="library-heading">
      <div className="library-layout">
        <div className="library-column" data-library-column>
          <div className="library-controls" data-library-controls>
            <h1 id="library-heading" tabIndex={-1}>{drafts ? 'Đề đang thực hiện' : 'Tổng quan'}</h1>
            <button type="button" className="library-primary library-create" disabled={!onCreate || isCreating} onClick={onCreate}>
              <Plus size={18} aria-hidden="true" /><span>Tạo bộ đề mới</span>
            </button>
            {!drafts && <Link to={DRAFTS_ROUTE} className="library-secondary">Xem toàn bộ đề đang thực hiện</Link>}
          </div>
          <div className="library-paper-anchor" aria-hidden="true" />
        </div>
        <div className="library-list" data-library-list>
          <div className="library-toolbar">
            {!drafts && <h2>Đề gần đây</h2>}
            {drafts && <label className="library-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" maxLength={255} aria-label="Tìm đề đang thực hiện" placeholder="Tìm đề đang thực hiện…"
                value={query} onChange={(event) => onQueryChange?.(event.target.value)} />
            </label>}
            <div className="library-tabs" role="group" aria-label={drafts ? 'Lọc trạng thái' : 'Sắp xếp đề gần đây'}>
              {(drafts ? draftTabs : recentTabs).map(([id, label]) => <button key={id} type="button" aria-pressed={activeTab === id}
                onClick={() => onTabChange?.(id)}>{label}</button>)}
            </div>
          </div>
          <p className="library-count" role="status">{status === 'loading' ? 'Đang tải danh sách đề…'
            : status === 'error' ? 'Chưa tải được danh sách'
              : `${total ?? items.length} ${drafts ? 'lượt' : 'đề'}`}</p>
          {children}
          <div className="library-results" aria-label="Danh sách lượt tạo đề" aria-busy={status === 'loading'}>
            {status === 'loading' && <div className="library-state" aria-hidden="true"><span className="library-loading-line" /></div>}
            {status === 'error' && <div className="library-state" role="alert">
              <AlertCircle size={28} aria-hidden="true" /><h2>Không tải được danh sách đề</h2><p>{error}</p>
              <button type="button" className="library-secondary" onClick={() => setRequestKey((key) => key + 1)}>Thử lại</button>
            </div>}
            {status === 'success' && items.length === 0 && <div className="library-state" role="status">
              <FolderOpen size={32} aria-hidden="true" /><h2>{emptyTitle}</h2>
              {search && <button type="button" className="library-secondary" onClick={() => onQueryChange?.('')}>Xóa tìm kiếm</button>}
              {drafts && activeTab !== 'all' && <button type="button" className="library-secondary" onClick={() => onTabChange?.('all')}>Bỏ bộ lọc</button>}
            </div>}
            {status === 'success' && items.length > 0 && <ul className="library-folios" aria-label="Danh sách bộ đề"
              style={{ '--arrival-delay': arrival ? `${-Math.max(0, performance.now() - arrival.startedAt)}ms` : '0ms' }}>
              {items.map((session) => <li key={session.id}><DashboardSessionCard session={session}
                sort={activeTab}
                onOpen={onOpen} onClone={onClone} onDelete={onDelete} deleting={deletingSessionId === session.id}
                openingSessionId={openingSessionId} draftsOnly={draftsOnly} onRefresh={onRefresh}
                renameController={draftsOnly ? renameStore?.entry(session.id) : undefined} /></li>)}
            </ul>}
          </div>
          {pagination}
        </div>
      </div>
    </section>
  );
}
