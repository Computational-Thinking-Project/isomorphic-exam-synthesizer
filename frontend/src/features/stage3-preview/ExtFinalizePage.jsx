import { loadNavigationSession } from '../../services/sessionHandoff.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import Stage3PreviewPage from './Stage3PreviewPage.jsx';
import { createFinalizeController } from './finalizeController.js';
import { finalizeReceiptClient } from '../../services/finalizeReceiptService.js';
import { useAuthStore } from '../auth/authStore.js';
import { ChevronLeft } from 'lucide-react';
import { bankPath, exportPath } from '../../sessionPaths.js';
import './stage3Preview.css';
import { sessionDestination } from '../dashboard/sessionDestination.js';
import { listWorkspace, workspaceListError } from '../../services/workspaceLists.js';

const stayHere = () => {};

export default function ExtFinalizePage({ client = finalizeReceiptClient,
  loadRound = listWorkspace,
  bankEnabled = import.meta.env?.VITE_EXT04_BANK_ENABLED === 'true', exportEnabled = true }) {
  const { sessionId } = useParams();
  const userId = useAuthStore((s) => s.session?.user.id);
  const authVersion = useAuthStore((s) => s.sessionVersion);
  return <RoundFinalization key={`${userId}:${authVersion}:${sessionId}`}
    sessionId={sessionId} client={client} loadRound={loadRound} bankEnabled={bankEnabled} exportEnabled={exportEnabled} />;
}

function RoundFinalization({ sessionId, client, loadRound, bankEnabled, exportEnabled }) {
  const location = useLocation();
  const controller = useRef(null);
  const [state, setState] = useState({ phase: 'loading' });
  const [roundState, setRoundState] = useState({ status: 'idle', round: null, error: '' });
  const [roundAttempt, setRoundAttempt] = useState(0);
  useEffect(() => {
    const instance = createFinalizeController({ ...client,
      session: (id, config) => loadNavigationSession(client.session, id, location, config),
    }, sessionId);
    controller.current = instance;
    const unsubscribe = instance.subscribe(() => setState(instance.getSnapshot()));
    instance.load();
    return () => { unsubscribe(); instance.dispose(); };
  }, [client, sessionId, location]);
  const savedSessionId = state.phase === 'saved' ? state.receipt.session_id : null;
  useEffect(() => {
    if (!savedSessionId) {
      setRoundState({ status: 'idle', round: null, error: '' });
      return;
    }
    const request = new AbortController();
    setRoundState({ status: 'loading', round: null, error: '' });
    Promise.resolve(loadRound('round', { sessionId: savedSessionId, signal: request.signal }))
      .then((result) => {
        if (request.signal.aborted) return;
        const items = Array.isArray(result?.items) ? result.items : [];
        const matched = items.find((item) => item?.session_id === savedSessionId) ?? null;
        if (matched) {
          setRoundState({ status: 'loaded', round: matched, error: '' });
        } else {
          setRoundState({
            status: 'not_found',
            round: null,
            error: 'Chưa tìm thấy thông tin chi tiết lượt tạo đề.',
          });
        }
      })
      .catch((cause) => {
        if (request.signal.aborted) return;
        setRoundState({
          status: 'error',
          round: null,
          error: workspaceListError(cause),
        });
      });
    return () => request.abort();
  }, [savedSessionId, loadRound, roundAttempt]);

  if (state.phase === 'preview') return <>
    {state.error && <p role="alert" className="p-4 bg-accent-soft text-strong">{state.error}</p>}
    <Stage3PreviewPage initialSession={state.session} loadPreview={client.preview}
      approveSession={(_id, { previewRevision }) => controller.current.approve(previewRevision)}
      afterApprove={stayHere} exportEnabled={exportEnabled} />
  </>;

  const receipt = state.receipt;
  const round = roundState.round;
  const displayName = round?.display_name
    ?? (typeof receipt?.display_name === 'string' && receipt.display_name.trim() ? receipt.display_name : null);
  const roundNumber = round?.round_number
    ?? (Number.isInteger(receipt?.round_number) ? receipt.round_number : null);
  const destination = state.phase === 'resume' ? sessionDestination(state.session) : null;
  return <main className="paper-ui stage3-preview-workspace">
    <div className="s07-shell">
      <header className="s07-header">
        <Link to="/dashboard" className="s07-library-pill">
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          <span>Tổng quan</span>
        </Link>
      </header>
      <section className="s07-receipt-shell space-y-6"
        aria-busy={['loading', 'approving'].includes(state.phase)}>
        {state.phase === 'saved' ? <>
          <h1 className="text-2xl font-bold text-strong outline-none" tabIndex={-1} ref={(node) => node?.focus()}>Đã phê duyệt và lưu vào Ngân hàng đề.</h1>
          <dl className="s07-metadata-grid break-all">
            <div className="s07-metadata-item">
              <dt>Bộ đề</dt>
              <dd>
                {displayName ?? (roundState.status === 'loading' ? 'Đang tải thông tin bộ đề…' : 'Chưa tải được tên bộ đề.')}
              </dd>
            </div>
            <div className="s07-metadata-item">
              <dt>Lượt tạo đề</dt>
              <dd>
                {roundState.status === 'loaded' ? (
                  <>
                    {roundNumber != null && <>{roundNumber} · </>}
                    {new Date(round.created_at).toLocaleString('vi-VN')}
                  </>
                ) : roundState.status === 'loading' ? (
                  'Đang tải thông tin lượt tạo đề…'
                ) : (
                  <>
                    {roundNumber != null ? <>Lượt {roundNumber} · </> : 'Chưa tải được số lượt · '}
                    Phê duyệt lúc {new Date(receipt.approved_at).toLocaleString('vi-VN')}
                  </>
                )}
              </dd>
            </div>
            <div className="s07-metadata-item">
              <dt>Thao tác lưu</dt>
              <dd>{receipt.save_action === 'append_existing' ? 'Thêm vào bộ đề đã có' : 'Tạo bộ đề mới'}</dd>
            </div>
          </dl>
          {(roundState.status === 'error' || roundState.status === 'not_found') && (
            <div role="status" className="rounded-xl border border-line bg-canvas p-4 space-y-2">
              <p className="text-sm text-ink">{roundState.error}</p>
              <button type="button" onClick={() => setRoundAttempt((value) => value + 1)}
                className="s07-inline-edit-btn">
                Tải lại thông tin
              </button>
            </div>
          )}
          <ul className="flex gap-2.5 flex-wrap" aria-label="Mã đề chính thức">
            {receipt.versions.map((v) => <li key={v.version_id} className="s07-summary-chip px-3.5 py-1.5 text-sm break-all">
              Mã đề {v.public_version_code}
            </li>)}
          </ul>
          <div className="s07-receipt-actions">
            {bankEnabled && <Link to={bankPath(receipt.bank_item_id)}
              className="s07-back-pill">Xem trong Ngân hàng đề</Link>}
            {exportEnabled && <Link to={exportPath(receipt.session_id)}
              state={bankEnabled ? { bankItemId: receipt.bank_item_id } : undefined}
              className="s07-primary-pill">
              Xuất tài liệu
            </Link>}
          </div>
        </> : state.phase === 'resume' ? <>
          <h1 className="text-2xl font-bold text-strong">Lượt này chưa sẵn sàng duyệt</h1>
          {destination.path ? <Link to={destination.path} className="text-highlight underline font-semibold">Tiếp tục lượt tạo đề</Link>
            : <p role="alert" className="text-sm text-danger">{destination.notice}</p>}
        </> : state.phase === 'blocked' ? <>
          <h1 className="text-2xl font-bold text-strong">Chưa khôi phục được kết quả duyệt</h1>
          <p role="alert" className="text-sm text-danger">{state.error}</p>
          <button type="button" onClick={() => controller.current.load()}
            className="s07-primary-pill">Tải lại kết quả</button>
        </> : <p role="status" className="text-sm text-muted">{state.phase === 'approving'
          ? 'Đang xác nhận và đọc kết quả đã lưu…' : 'Đang khôi phục lượt tạo đề…'}</p>}
      </section>
    </div>
  </main>;
}
