import { loadNavigationSession, stageSessionHandoff } from '../../services/sessionHandoff.js';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import { SkeletonBlock, SkeletonRegion, SkeletonText } from '../../components/AtelierSkeleton.jsx';
import { stage1Path, stage2Path } from '../../sessionPaths.js';
import { useAuthStore } from '../auth/authStore.js';
import { createSession, getSessionDetail, updateSession } from '../../services/sessions.js';
import { sessionDestination } from '../dashboard/sessionDestination.js';
import { createConfirmationIntentStore } from './confirmationIntent.js';
import { createSessionEntryController } from './sessionEntry.js';
import Stage1SourcePanel from './Stage1SourcePanel.jsx';
import SessionMetadataFields from './SessionMetadataFields.jsx';
import '../../styles/source.css';

const buttonClass =
  'source-cta-cobalt inline-flex items-center justify-center gap-2 rounded-full bg-highlight px-6 py-2.5 text-sm font-semibold text-white ' +
  'focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-highlight focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

const GRADES = Array.from({ length: 12 }, (_, index) => index + 1);

function sameSessionId(actual, expected) {
  return typeof actual === 'string' && actual.length > 0
    && typeof expected === 'string' && expected.length > 0
    && actual.toLowerCase() === expected.toLowerCase();
}

export default function Stage1Route() {
  const { sessionId } = useParams();
  const accountKey = useAuthStore(
    (state) => `${state.user?.id ?? ''}:${state.sessionVersion}`,
  );
  return (
    <SessionEntry
      key={`${accountKey}:${sessionId}`}
      sessionId={sessionId}
      accountKey={accountKey}
    />
  );
}

function SessionEntry({ sessionId, accountKey }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { key: routeKey } = location;
  const { prepareConfigArrival, setConfigPreloadReady } = useOutletContext() || {};
  const isNew = sessionId === 'new';
  const headingRef = useRef(null);
  const screenRef = useRef(null);
  const preloadOwner = useRef({});
  const latestMetadata = useRef(null);

  const isCurrent = useCallback(() => {
    const auth = useAuthStore.getState();
    return (
      auth.status === 'authenticated' &&
      `${auth.user?.id ?? ''}:${auth.sessionVersion}` === accountKey
    );
  }, [accountKey]);

  const onConfigPreloadChange = useCallback(snapshot => {
    if (!snapshot) { setConfigPreloadReady?.(preloadOwner.current, null); return; }
    if (!isCurrent() || !sameSessionId(snapshot.sessionId, sessionId)) return;
    setConfigPreloadReady?.(preloadOwner.current, { ...snapshot, accountKey, routeKey });
  }, [setConfigPreloadReady, isCurrent, sessionId, accountKey, routeKey]);

  const openConfirmed = useCallback(
    (detail, triggerEvent) => {
      if (!detail || !isCurrent() || !sameSessionId(detail.id, sessionId)) return;
      const { path } = sessionDestination(detail);
      if (path !== stage2Path(detail.id)) return;
      const accountId = useAuthStore.getState().session?.user.id;
      try {
        createConfirmationIntentStore(accountId, detail.id).clear();
      } catch {
        /* the server already confirmed */
      }
      if (triggerEvent) {
        prepareConfigArrival?.(triggerEvent, path);
      }
      const handedDetail = latestMetadata.current && sameSessionId(latestMetadata.current.id, detail.id)
        ? { ...detail, ...latestMetadata.current } : detail;
      navigate(path, { replace: true, state: stageSessionHandoff(handedDetail, path) });
    },
    [isCurrent, navigate, prepareConfigArrival, sessionId],
  );

  const [metadata, setMetadata] = useState({
    title: '',
    subject: 'Toán',
    grade: 12,
  });

  const [controller] = useState(() =>
    createSessionEntryController({
      create: createSession,
      load: (id, options) => loadNavigationSession(getSessionDetail, id, location, options),
      isCurrent,
      onCreated: (id) => navigate(stage1Path(id), { replace: true }),
    }),
  );

  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  const [metaOverride, setMetaOverride] = useState(null);
  latestMetadata.current = metaOverride;
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState('');
  const titleInputRef = useRef(null);
  const [sourceState, setSourceState] = useState(null);
  const sourceStateRef = useRef(null);
  const metadataActiveRef = useRef(true);

  const onSourceStateChange = useCallback(snapshot => {
    // Cleanup must not briefly unlock confirmed metadata. Session/account remounts reset ownership.
    if (!snapshot || !isCurrent() || !sameSessionId(snapshot.sessionId, sessionId)) return;
    sourceStateRef.current = snapshot;
    setSourceState(snapshot);
    if (snapshot.status !== 'draft') {
      setEditingTitle(false);
      setMetaError('');
    }
  }, [isCurrent, sessionId]);

  useEffect(() => {
    metadataActiveRef.current = true;
    return () => { metadataActiveRef.current = false; };
  }, []);

  useEffect(() => {
    if (!isNew) void controller.load(sessionId);
    return () => controller.cancel();
  }, [controller, isNew, sessionId]);

  useEffect(() => {
    openConfirmed(state.detail);
  }, [openConfirmed, state.detail]);

  useEffect(() => {
    if (isNew || !state.detail) return;
    const heading = headingRef.current;
    const screen = screenRef.current;
    if (!document.hidden && heading && screen && !screen.contains(document.activeElement)) {
      heading.focus({ preventScroll: true });
    }
  }, [isNew, state.detail]);

  useEffect(() => {
    if (editingTitle) titleInputRef.current?.focus();
  }, [editingTitle]);

  const detail = state.detail
    ? (metaOverride && sameSessionId(metaOverride.id, state.detail.id) ? { ...state.detail, ...metaOverride } : state.detail)
    : null;

  const sourceStatus = sourceState && sameSessionId(sourceState.sessionId, detail?.id) ? sourceState.status : detail?.status;
  const canEditMeta = sourceStatus === 'draft';
  const creating = state.phase === 'creating' || state.phase === 'created';
  const update = (field, value) =>
    setMetadata((previous) => ({ ...previous, [field]: value }));

  async function saveMetaUpdate(patch) {
    const liveStatus = sourceStateRef.current?.status ?? controller.getSnapshot().detail?.status;
    if (!metadataActiveRef.current || !isCurrent() || !detail || liveStatus !== 'draft' || savingMeta) return false;
    setSavingMeta(true);
    setMetaError('');
    try {
      const updated = await updateSession(detail.id, patch);
      if (!metadataActiveRef.current || !isCurrent()) return false;
      setMetaOverride({
        id: updated.id,
        title: updated.title,
        subject: updated.subject,
        grade: updated.grade,
      });
      return true;
    } catch (cause) {
      if (!metadataActiveRef.current || !isCurrent()) return false;
      if (cause?.response?.status === 423) {
        setMetaError('Phiên đã khóa chỉnh sửa thông tin.');
      } else {
        setMetaError(cause instanceof Error && cause.message ? cause.message : 'Không thể cập nhật thông tin phiên.');
      }
      return false;
    } finally {
      if (metadataActiveRef.current && isCurrent()) setSavingMeta(false);
    }
  }

  async function commitTitleEdit() {
    if (!detail) return;
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setMetaError('Tiêu đề phiên phải có từ 1 đến 255 ký tự.');
      return;
    }
    if (trimmed === detail.title) {
      setEditingTitle(false);
      setMetaError('');
      return;
    }
    const ok = await saveMetaUpdate({ title: trimmed });
    if (ok) setEditingTitle(false);
  }

  const sessionHeader = (
    <div className="flex flex-col gap-2.5">
      <Link
        to="/dashboard"
        className="inline-flex w-fit items-center gap-2 text-[14px] font-medium text-[#48443b] hover:text-[#1d1813] transition-colors"
      >
        <ArrowLeft className="h-[15px] w-[15px]" strokeWidth={1.8} aria-hidden="true" />
        <span>Tổng quan</span>
      </Link>

      <div className="flex items-start gap-2 min-w-0">
        {editingTitle && canEditMeta ? (
          <form
            className="flex w-full items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              void commitTitleEdit();
            }}
          >
            <input
              ref={titleInputRef}
              type="text"
              aria-label="Tên bộ đề"
              value={draftTitle}
              disabled={savingMeta}
              maxLength={255}
              onChange={(event) => setDraftTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setEditingTitle(false);
                  setMetaError('');
                }
              }}
              className="min-w-0 flex-1 rounded-[10px] border border-[#aa6627]/45 bg-[#fbf7ee] px-2.5 py-1 text-[clamp(22px,1.8vw,26px)] font-bold leading-[1.15] tracking-[-0.02em] text-[#1d1813] outline-none focus:border-[#304c9d]"
            />
            <button
              type="submit"
              disabled={savingMeta}
              aria-label="Lưu tên bộ đề"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#304c9d] text-[#fbf7ee] hover:bg-[#263f86] disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={savingMeta}
              aria-label="Hủy sửa tên bộ đề"
              onClick={() => {
                setEditingTitle(false);
                setMetaError('');
              }}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#efe8d9] text-[#48443b] hover:bg-[#e5dccb]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <>
            <h1
              id="source-heading"
              ref={headingRef}
              tabIndex={-1}
              className="m-0 min-w-0 flex-1 break-words text-[clamp(26px,2.1vw,32px)] font-bold leading-[1.15] tracking-[-0.022em] text-[#1d1813]"
            >
              {detail ? detail.title : state.error ? 'Không tải được phiên' : (
                <>
                  <SkeletonBlock width="78%" height={30} radius={8} />
                  <span className="atelier-sr-only">Đang tải…</span>
                </>
              )}
            </h1>
            {canEditMeta && (
              <button
                type="button"
                aria-label="Sửa tên bộ đề"
                disabled={savingMeta}
                onClick={() => {
                  setDraftTitle(detail.title);
                  setMetaError('');
                  setEditingTitle(true);
                }}
                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[#6f685b] hover:bg-[#efe8d9] hover:text-[#1d1813] transition-colors"
              >
                <Pencil className="h-[15px] w-[15px]" aria-hidden="true" />
              </button>
            )}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-medium text-[#6f685b]">
        {!detail && !state.error && (
          <>
            <SkeletonBlock width={76} height={18} radius={6} />
            <SkeletonBlock width={84} height={18} radius={6} />
          </>
        )}
        {detail && (
          <>
            <span className="inline-flex items-center gap-1 text-[#48443b]">
              <BookOpen className="h-3.5 w-3.5 text-[#aa6627]" aria-hidden="true" />
              <span>{detail.subject || 'Toán'}</span>
            </span>
            {canEditMeta ? (
              <label className="inline-flex items-center gap-1 text-[#48443b]">
                <GraduationCap className="h-3.5 w-3.5 text-[#aa6627]" aria-hidden="true" />
                <select
                  aria-label="Khối lớp"
                  value={detail.grade}
                  disabled={savingMeta}
                  onChange={(event) => void saveMetaUpdate({ grade: Number(event.target.value) })}
                  className="rounded-lg border border-[#1d1813]/15 bg-[#fbf7ee] px-2 py-0.5 text-[12px] font-semibold text-[#1d1813] cursor-default"
                >
                  {GRADES.map((g) => (
                    <option key={g} value={g}>{`Khối ${g}`}</option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#48443b]">
                <GraduationCap className="h-3.5 w-3.5 text-[#aa6627]" aria-hidden="true" />
                <span>{`Khối ${detail.grade}`}</span>
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="source-route paper-ui">
      {isNew ? (
        <section className="min-h-full flex flex-col items-center justify-center px-4 py-8">
          <div className="w-full max-w-xl">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#304c9d] hover:text-[#263f86] transition-colors mb-4"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Quay về Tổng quan</span>
            </Link>

            <section
              aria-labelledby="create-title"
              className="source-paper-card border border-[#1d1813]/10 p-5 sm:p-8"
            >
              <span className="inline-flex items-center rounded-full bg-[#efe8d9] px-3 py-1 text-xs font-semibold text-[#8c5828]">
                Nhập đề gốc
              </span>
              <h1 id="create-title" className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-[#1d1813]">
                Tạo bộ đề mới
              </h1>

              <p className="mt-2 text-sm text-[#6f685b] leading-relaxed">
                Đặt tên bộ đề. Bạn sẽ thêm đề gốc ở bước tiếp theo.
              </p>

              <form
                className="mt-6 space-y-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  void controller.submit(metadata);
                }}
              >
                <fieldset
                  disabled={creating || state.createUncertain}
                  className="space-y-5"
                >
                  <SessionMetadataFields metadata={metadata} onChange={update} disabled={creating || state.createUncertain} />

                  <div className="pt-2">
                    <button type="submit" className={buttonClass}>
                      {creating ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Đang tạo phiên…</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>Tạo bộ đề</span>
                        </>
                      )}
                    </button>
                  </div>
                </fieldset>
              </form>
            </section>
          </div>
        </section>
      ) : (
        <section
          ref={screenRef}
          data-source-screen
          className="source-stage mx-auto max-w-[1440px]"
          aria-label="Thông tin phiên"
        >
          {detail && (detail.status === 'draft' || detail.status === 'blueprinted') ? (
            <Stage1SourcePanel
              detail={detail}
              isCurrent={isCurrent}
              onConfirmed={openConfirmed}
              onConfigPreloadChange={onConfigPreloadChange}
              onSourceStateChange={onSourceStateChange}
              headerSlot={sessionHeader}
            />
          ) : (
            <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-12 gap-[clamp(20px,3vw,42px)]">
              <div className="source-controls-column md:col-span-4 z-10 min-h-0">
                <div data-source-controls className="flex flex-col gap-4">
                  {sessionHeader}
                </div>
              </div>

              <div className="source-reader-column md:col-span-8 min-h-0 z-10">
                {(state.phase === 'idle' || state.phase === 'loading') && !detail && !state.error && (
                  <SkeletonRegion label="Đang tải phiên…" className="stage1-skeleton-panel">
                    <div className="stage1-skeleton-tabs">
                      <SkeletonBlock width={96} height={34} radius={999} />
                      <SkeletonBlock width={116} height={34} radius={999} />
                    </div>
                    <div className="stage1-skeleton-dropzone">
                      <SkeletonBlock width={44} height={44} radius={12} />
                      <SkeletonBlock width="48%" height={18} radius={7} />
                      <SkeletonBlock width="34%" height={13} radius={6} />
                    </div>
                    <SkeletonText lines={['62%', '44%']} height={13} gap={8} />
                  </SkeletonRegion>
                )}

                {detail && <Stage1NonDraftStatus detail={detail} />}
              </div>
            </div>
          )}
        </section>
      )}
      <AtelierToastStack>
        {metaError && (
          <AtelierToast tone="error" role="alert">
            <p>{metaError}</p>
          </AtelierToast>
        )}
        {isNew && creating && (
          <AtelierToast tone="loading">
            <p>Đang lưu thông tin phiên…</p>
          </AtelierToast>
        )}
        {isNew && state.error && (
          <AtelierToast
            tone="error"
            role="alert"
            actions={state.createUncertain ? (
              <Link to="/dashboard" className="atelier-toast-action">
                Mở Tổng quan để kiểm tra
              </Link>
            ) : null}
          >
            <p>{state.error}</p>
          </AtelierToast>
        )}
        {!isNew && (!detail || !['draft', 'blueprinted'].includes(detail.status)) && state.error && (
          <AtelierToast
            tone="error"
            role="alert"
            actions={state.phase === 'error' ? (
              <button
                type="button"
                className="atelier-toast-action"
                onClick={() => void controller.load(sessionId)}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thử tải lại</span>
              </button>
            ) : null}
          >
            <p>{state.error}</p>
          </AtelierToast>
        )}
      </AtelierToastStack>
    </div>
  );
}

function Stage1NonDraftStatus({ detail }) {
  const destination = sessionDestination(detail);
  const isLocked = ['approved', 'exported'].includes(detail.status);
  const linkLabel = isLocked ? 'Mở màn hình Xuất bản' : 'Đi tới bước hiện tại';

  return (
    <div role="status" className="source-reader p-6 sm:p-8 flex flex-col justify-center gap-4 text-sm text-[#48443b]">
      <p className="m-0 leading-relaxed">
        {isLocked
          ? 'Phiên không còn ở trạng thái nháp. Đề thi đã được phê duyệt và khóa chỉnh sửa đề nguồn.'
          : 'Phiên không còn ở trạng thái nháp. Bạn có thể quay về Tổng quan hoặc chuyển tới bước tiếp theo của phiên.'}
      </p>
      {destination.path && (
        <Link to={destination.path} className="inline-flex w-fit items-center gap-1.5 font-semibold text-[#304c9d] underline">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}
