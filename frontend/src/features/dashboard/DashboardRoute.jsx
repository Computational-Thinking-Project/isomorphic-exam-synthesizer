import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { stage1Path } from '../../sessionPaths.js';
import { useAuthStore } from '../auth/authStore.js';
import DashboardPage from './DashboardPage.jsx';
import { getSessionDetail, listSessions } from '../../services/sessions.js';
import { createSessionOpener } from './sessionDestination.js';
import CloneSessionModal from './CloneSessionModal.jsx';
import CreateSessionModal from './CreateSessionModal.jsx';
import { cloneSessionForDashboard } from './cloneSessionForDashboard.js';
import { getSupabase } from '../../services/supabase.js';
import LibraryHeader from './LibraryHeader.jsx';
import '../../styles/library.css';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

export default function DashboardRoute() {
  const accountKey = useAuthStore(
    (state) => `${state.user?.id ?? ''}:${state.sessionVersion}`,
  );

  return <DashboardContent key={accountKey} accountKey={accountKey} />;
}

function DashboardContent({ accountKey }) {
  const navigate = useNavigate();
  const entry = useOutletContext();
  const [notice, setNotice] = useState('');
  const user = useAuthStore((state) => state.user);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const session = useAuthStore((state) => state.session);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const [pageInfo, setPageInfo] = useState(null);
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState('all');
  const [cloningSession, setCloningSession] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [opener] = useState(() => createSessionOpener({
    load: getSessionDetail,
    navigate,
    isCurrent: () => {
      const auth = useAuthStore.getState();
      return auth.status === 'authenticated'
        && `${auth.user?.id ?? ''}:${auth.sessionVersion}` === accountKey;
    },
  }));
  const opening = useSyncExternalStore(opener.subscribe, opener.getSnapshot, opener.getSnapshot);
  useEffect(() => () => opener.cancel(), [opener]);

  const totalPages = pageInfo
    ? Math.max(1, Math.ceil(pageInfo.total / pageInfo.pageSize))
    : 1;

  const isPageReady = pageInfo?.page === page && pageInfo?.tab === activeTab;

  const loadSessions = useCallback(async ({ signal } = {}) => {
    setPageInfo(null);

    try {
      const result = await listSessions({
        page,
        pageSize: 20,
        status: activeTab === 'all' ? undefined : activeTab,
        signal,
      });

      signal?.throwIfAborted();

      const lastPage = Math.max(
        1,
        Math.ceil(result.total / result.page_size),
      );

      if (page > lastPage) {
        setPage(lastPage);
        return [];
      }

      setPageInfo({
        tab: activeTab,
        total: result.total,
        page: result.page,
        pageSize: result.page_size,
      });

      return result.items;
    } catch (cause) {
      if (signal?.aborted) throw cause;

      const messages = {
        403: 'Bạn không có quyền tải danh sách phiên đề.',
        429: 'Bạn thao tác quá nhanh. Hãy chờ một chút rồi thử lại.',
      };

      throw new Error(
        messages[cause?.response?.status]
        ?? 'Không tải được danh sách phiên đề. Vui lòng thử lại.',
        { cause },
      );
    }
  }, [page, activeTab]);

  function handleCloneSuccess(newSession) {
    setCloningSession(null);
    setPageInfo(null);
    setPage(1);
    setActiveTab('all');
    setRefreshKey((value) => value + 1);
    setNotice(`Đã nhân bản thành công: ${newSession.title}.`);
  }

  function handleCheckCreatedSessions() {
    setIsCreateModalOpen(false);
    setPageInfo(null);
    setPage(1);
    setActiveTab('all');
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

  function handleCreate() {
    opener.cancel();
    setIsCreateModalOpen(true);
  }

  const pagination = isPageReady && totalPages > 1 ? <nav aria-label="Phân trang phiên đề" className="library-pagination">
    <button type="button" disabled={page <= 1} onClick={() => { opener.cancel(); setPage((value) => value - 1); }}>
      <ChevronLeft size={16} aria-hidden="true" /><span>Trước</span>
    </button>
    <p role="status">{`Trang ${page} / ${totalPages}`}<span>{`Tổng ${pageInfo.total} phiên`}</span></p>
    <button type="button" disabled={page >= totalPages} onClick={() => { opener.cancel(); setPage((value) => value + 1); }}>
      <span>Sau</span><ChevronRight size={16} aria-hidden="true" />
    </button>
  </nav> : null;

  return <div className="library-route paper-ui">
    <LibraryHeader displayName={displayName} avatarUrl={avatarUrl} avatarKey={`${user?.id}:${sessionVersion}:${avatarUrl}`}
      onCreate={handleCreate} onSignOut={handleSignOut} isSigningOut={isSigningOut} />
    <DashboardPage key={`${activeTab}:${page}:${refreshKey}`} loadSessions={loadSessions}
      activeTab={activeTab} total={isPageReady ? pageInfo.total : null} pagination={pagination} arrival={entry?.libraryArrival}
      onTabChange={(tab) => { opener.cancel(); setPageInfo(null); setPage(1); setActiveTab(tab); }}
      openingSessionId={opening.phase === 'loading' ? opening.sessionId : null}
      onCreate={handleCreate}
      onOpen={(selected) => { setNotice(''); void opener.open(selected.id); }}
      onClone={(selected) => { opener.cancel(); setNotice(''); setCloningSession(selected); }}>
      {signOutError && <p role="alert" className="library-notice library-error">{signOutError}</p>}
      {isSigningOut && <p role="status" className="library-notice">Đang đăng xuất…</p>}
      {notice && <p role="status" className="library-notice">{notice}</p>}
      {opening.phase === 'loading' && <div className="library-notice library-opening">
        <Loader2 size={16} aria-hidden="true" /><p role="status">Đang mở phiên…</p>
        <button type="button" onClick={opener.cancel}>Hủy mở phiên</button>
      </div>}
      {opening.notice && <p role="status" className="library-notice">{opening.notice}</p>}
      {opening.error && <div className="library-notice library-error"><p role="alert">{opening.error}</p>
        <button type="button" onClick={() => void opener.open(opening.sessionId)}>Thử mở lại</button></div>}
    </DashboardPage>
    <CreateSessionModal key={`${accountKey}:${refreshKey}`} isOpen={isCreateModalOpen}
      onClose={() => setIsCreateModalOpen(false)} onCheckSessions={handleCheckCreatedSessions}
      onCreated={(newId) => { setIsCreateModalOpen(false); navigate(stage1Path(newId)); }} accountKey={accountKey} />
    <CloneSessionModal isOpen={Boolean(cloningSession)} session={cloningSession}
      onClose={() => setCloningSession(null)} onSuccess={handleCloneSuccess}
      onCheckLibrary={handleCheckCreatedSessions} cloneFn={cloneSessionForDashboard} />
  </div>;
}
