import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, FolderOpen, Plus, Search } from 'lucide-react';
import DashboardSessionCard from './DashboardSessionCard.jsx';
import { BANK_ROUTE, GRADING_INDEX_ROUTE } from '../../sessionPaths.js';

const tabs = [['all', 'Tất cả'], ['draft', 'Đang chuẩn bị'], ['approved', 'Đã chốt'], ['exported', 'Đã xuất']];

export default function DashboardPage({ loadSessions, onCreate, onOpen, onClone, onDelete, deletingSessionId, openingSessionId = null,
  isCreating = false, activeTab = 'all', onTabChange, total = null, pagination, children, arrival, draftsOnly = false, gradingEnabled = false, onRefresh, renameStore }) {
  const [requestKey, setRequestKey] = useState(0);
  const [query, setQuery] = useState('');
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

  const search = query.trim().toLocaleLowerCase('vi');
  const visible = items.filter((item) => !search || (draftsOnly ? item.display_name : item.title).toLocaleLowerCase('vi').includes(search));
  const emptyTitle = search ? 'Không có kết quả trên trang này'
    : activeTab === 'all' ? 'Bạn chưa có lượt tạo đề nào' : 'Chưa có bộ đề ở trạng thái này';

  return (
    <section className="atelier-library" aria-labelledby="library-heading">
      <div className="library-layout">
        <div className="library-column" data-library-column>
          <div className="library-controls" data-library-controls>
            <h1 id="library-heading" tabIndex={-1}>{draftsOnly ? 'Đề nháp' : 'Thư viện đề'}</h1>
            <button type="button" className="library-primary library-create" disabled={!onCreate || isCreating} onClick={onCreate}>
              <Plus size={18} aria-hidden="true" /><span>Tạo bộ đề</span>
            </button>
            {(draftsOnly || gradingEnabled) && <nav className="library-workspace-links" aria-label="Chức năng">
              {draftsOnly && <Link to={BANK_ROUTE}>Ngân hàng đề</Link>}
              {gradingEnabled && <Link to={GRADING_INDEX_ROUTE}>Chấm bài</Link>}
            </nav>}
            {draftsOnly && <p className="library-bank-hint">Các bộ đề đã phê duyệt được lưu trong Ngân hàng đề.</p>}
          </div>
          <div className="library-paper-anchor" aria-hidden="true" />
        </div>
        <div className="library-list" data-library-list>
          <div className="library-toolbar">
            <label className="library-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" aria-label="Tìm trong trang này" placeholder="Tìm trong trang này…"
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <div className="library-tabs" role="group" aria-label="Lọc trạng thái">
              {(draftsOnly ? [['all', 'Tất cả nháp'], ['draft', 'Đang chuẩn bị'], ['reviewed', 'Đã duyệt câu']] : tabs).map(([id, label]) => <button key={id} type="button" aria-pressed={activeTab === id}
                onClick={() => onTabChange?.(id)}>{label}</button>)}
            </div>
          </div>
          <p className="library-count" role="status">{status === 'loading' ? 'Đang tải danh sách đề…'
            : status === 'error' ? 'Chưa tải được danh sách'
              : search ? `${visible.length} / ${items.length} phiên trên trang` : `${total ?? items.length} bộ đề`}</p>
          {children}
          <div className="library-results" aria-label="Danh sách lượt tạo đề" aria-busy={status === 'loading'}>
            {status === 'loading' && <div className="library-state" aria-hidden="true"><span className="library-loading-line" /></div>}
            {status === 'error' && <div className="library-state" role="alert">
              <AlertCircle size={28} aria-hidden="true" /><h2>Không tải được danh sách đề</h2><p>{error}</p>
              <button type="button" className="library-secondary" onClick={() => setRequestKey((key) => key + 1)}>Thử lại</button>
            </div>}
            {status === 'success' && visible.length === 0 && <div className="library-state" role="status">
              <FolderOpen size={32} aria-hidden="true" /><h2>{emptyTitle}</h2>
              <p>{search ? 'Thử một tên khác hoặc chuyển sang trang tiếp theo.'
                : activeTab === 'all' ? 'Tạo bộ đề đầu tiên để thêm đề gốc và bắt đầu biên soạn các mã đề.'
                  : 'Chọn Tất cả để xem các bộ đề ở trạng thái khác.'}</p>
              {search ? <button type="button" className="library-secondary" onClick={() => setQuery('')}>Xóa tìm kiếm</button>
                : activeTab !== 'all' && <button type="button" className="library-secondary" onClick={() => onTabChange?.('all')}>Bỏ bộ lọc</button>}
              {draftsOnly && !search && <Link className="library-secondary" to={BANK_ROUTE}>Mở Ngân hàng đề</Link>}
            </div>}
            {status === 'success' && visible.length > 0 && <ul className="library-folios" aria-label="Danh sách bộ đề"
              style={{ '--arrival-delay': arrival ? `${-Math.max(0, performance.now() - arrival.startedAt)}ms` : '0ms' }}>
              {visible.map((session) => <li key={session.id}><DashboardSessionCard session={session}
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
