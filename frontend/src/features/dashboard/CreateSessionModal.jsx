import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Link, useInRouterContext } from 'react-router-dom';
import { ArrowRight, ChevronDown, Loader2, RotateCcw, X } from 'lucide-react';
import { createSession, patchSessionMetadata } from '../../services/sessions.js';
import { examSettingsClient } from '../../services/examSettingsService.js';
import { METADATA_FIELDS, emptyDraft, parseDraft, toDraft } from '../settings/examMetadata.js';
import { addCustomOption, EXAM_TYPE_PRESETS } from '../settings/k12ProfileCatalog.js';
import SharedMetadataFields from '../settings/SharedMetadataFields.jsx';
import { normalizeLegacyExamType } from '../settings/examScheduleLogic.js';
import { createSessionEntryController } from '../stage1-ingestion/sessionEntry.js';
import { isSignOutPending, useAuthStore } from '../auth/authStore.js';
import { countExamTitleChars, MAX_EXAM_TITLE_LENGTH, validateExamTitle } from '../../utils/examTitle.js';
import './createSessionModal.css';
import './dashboardDialog.css';

const BASE_METADATA_KEYS = ['grade'];
const EXTRA_METADATA_KEYS = ['school', 'exam_type', 'semester', 'academic_year', 'exam_date', 'duration_minutes'];
const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function createInitialDraft() {
  return {
    ...emptyDraft(),
    subject: 'Toán',
    grade: '12',
  };
}

function normalizeTagList(list) {
  const result = [];
  const seen = new Set();
  for (const raw of list) {
    const clean = typeof raw === 'string' ? raw.normalize('NFC').trim() : '';
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

function validateExtraDraft({ title, draft, tags }) {
  const errors = {};
  const titleCheck = validateExamTitle(title);
  const trimmedTitle = titleCheck.value;
  if (!titleCheck.valid) {
    errors.title = titleCheck.error;
  }

  const trimmedSubject = draft.subject.normalize('NFC').trim();
  if ([...trimmedSubject].length > 100) {
    errors.subject = 'Môn học tối đa 100 ký tự.';
  }

  const parsed = parseDraft(draft);
  for (const [key, message] of Object.entries(parsed.errors)) {
    errors[key] = message;
  }

  if (!parsed.data.grade) {
    errors.grade = 'Vui lòng chọn khối lớp từ 1 đến 12.';
  }

  if (tags.length > 20) {
    errors.tags = 'Chỉ được gắn tối đa 20 thẻ phân loại.';
  } else if (tags.some((tag) => [...tag].length > 64)) {
    errors.tags = 'Mỗi thẻ phân loại tối đa 64 ký tự.';
  }

  return {
    errors,
    trimmedTitle,
    createSubject: 'Toán',
    parsedMetadata: { ...parsed.data, subject: 'Toán' },
  };
}

function OptionalGroup({ id, title, open, toggle, summary, children }) {
  return (
    <section className="create-modal-group">
      <button className="create-disclosure" type="button" aria-controls={id} aria-expanded={open} onClick={toggle}>
        <ChevronDown size={16} aria-hidden="true" />
        {title}
        <span>{summary || 'Tùy chọn'}</span>
      </button>
      <div className="create-collapse" id={id} inert={open ? undefined : ''} aria-hidden={!open}>
        <div className="create-collapse-content">{children}</div>
      </div>
    </section>
  );
}

export default function CreateSessionModal({
  isOpen,
  onClose,
  onCreated,
  onCheckSessions,
  accountKey,
  onWarning,
  onCreatingStart,
  onCreatingEnd,
  isSigningOut = false,
}) {
  const fieldId = useId();
  const inRouter = useInRouterContext();
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState(createInitialDraft);
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [settingsHint, setSettingsHint] = useState(null);
  const [hasSavedDefaults, setHasSavedDefaults] = useState(null);

  const inputRef = useRef(null);
  const modalBoxRef = useRef(null);
  const dirtyFieldsRef = useRef(new Set());
  const pendingExtraRef = useRef(null);
  const submitEventRef = useRef(null);
  const settingsRequestRef = useRef(null);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;
  const onWarningRef = useRef(onWarning);
  onWarningRef.current = onWarning;
  const onCreatingEndRef = useRef(onCreatingEnd);
  onCreatingEndRef.current = onCreatingEnd;
  const isSigningOutRef = useRef(isSigningOut);
  isSigningOutRef.current = isSigningOut;

  const isCurrent = useCallback(() => {
    if (isSigningOutRef.current || isSignOutPending()) return false;
    const auth = useAuthStore.getState();
    return (
      auth.status === 'authenticated'
      && `${auth.user?.id ?? ''}:${auth.sessionVersion}` === accountKey
    );
  }, [accountKey]);

  const [controller] = useState(() =>
    createSessionEntryController({
      create: async (baseMetadata, { signal }) => {
        const created = await createSession(baseMetadata, { signal });
        const extra = pendingExtraRef.current;
        const warnings = [];

        if (extra && (extra.hasExtraMetadata || extra.tags.length > 0)) {
          try {
            await patchSessionMetadata(
              created.id,
              {
                title: created.title,
                metadata: extra.parsedMetadata,
                ...(extra.tags.length > 0 ? { new_tags: extra.tags } : {}),
              },
              { signal },
            );
            if (isCurrent() && extra.parsedMetadata.school) addCustomOption(accountKey.split(':')[0], 'school', extra.parsedMetadata.school);
          } catch (cause) {
            if (cause?.name === 'AbortError' || cause?.code === 'ERR_CANCELED') throw cause;
            warnings.push('Đã tạo bộ đề nhưng chưa lưu được toàn bộ thông tin cấu hình hoặc thẻ phân loại.');
          }
        }

        if (extra?.saveAsDefault) {
          try {
            await examSettingsClient.save(extra.parsedMetadata, { signal });
          } catch (cause) {
            if (cause?.name === 'AbortError' || cause?.code === 'ERR_CANCELED') throw cause;
            warnings.push('Đã tạo bộ đề nhưng chưa lưu được cấu hình làm mặc định tài khoản.');
          }
        }

        if (warnings.length > 0) {
          onWarningRef.current?.(warnings.join(' '));
        }
        return created;
      },
      load: () => Promise.resolve(null),
      isCurrent,
      onCreated: (newId) => {
        onCreatedRef.current?.(newId);
      },
    }),
  );

  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const creating = state.phase === 'creating' || state.phase === 'created';

  useEffect(() => {
    if (state.phase === 'error') {
      onCreatingEndRef.current?.();
    }
  }, [state.phase]);

  useEffect(() => {
    if (!isSigningOut) return;
    settingsRequestRef.current?.abort();
    controller.cancel();
    onCreatingEndRef.current?.();
    if (isOpen) onClose();
  }, [controller, isOpen, isSigningOut, onClose]);

  // Reset form, focus title input, and auto-load account settings on open.
  useEffect(() => {
    if (!isOpen) {
      settingsRequestRef.current?.abort();
      controller.cancel();
      onCreatingEndRef.current?.();
      return undefined;
    }

    const trigger = document.activeElement;
    dirtyFieldsRef.current = new Set();
    pendingExtraRef.current = null;
    submitEventRef.current = null;
    setTitle('');
    setDraft(createInitialDraft());
    setTags([]);
    setTagInput('');
    setSaveAsDefault(false);
    setPrintOpen(false);
    setTagsOpen(false);
    setFieldErrors({});
    setSettingsHint(null);
    setHasSavedDefaults(null);

    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 50);

    const abortController = new AbortController();
    settingsRequestRef.current = abortController;
    setSettingsLoading(true);
    let active = true;

    void examSettingsClient.load({ signal: abortController.signal })
      .then((loaded) => {
        if (!active || abortController.signal.aborted) return;
        const rawDraft = toDraft(loaded);
        const loadedDraft = {
          ...rawDraft,
          exam_type: EXAM_TYPE_PRESETS.includes(normalizeLegacyExamType(rawDraft.exam_type)) ? normalizeLegacyExamType(rawDraft.exam_type) : '',
        };
        const hasSavedValues = METADATA_FIELDS.some(({ key }) => loadedDraft[key] !== '');
        setHasSavedDefaults(hasSavedValues);
        setDraft((previous) => {
          const next = { ...previous };
          for (const { key } of METADATA_FIELDS) {
            if (dirtyFieldsRef.current.has(key)) continue;
            if (key === 'subject') next.subject = 'Toán';
            else if (key === 'grade') next.grade = loadedDraft.grade || '12';
            else if (loadedDraft[key]) next[key] = loadedDraft[key];
          }
          return next;
        });
        if (hasSavedValues) {
          setSettingsHint({
            tone: 'info',
            text: 'Đã điền sẵn thông tin từ Cài đặt tài khoản.',
          });
        }
      })
      .catch(() => {
        // Auto-load failure stays silent so creation is never blocked.
      })
      .finally(() => {
        if (active && !abortController.signal.aborted) {
          setSettingsLoading(false);
        }
      });

    return () => {
      active = false;
      clearTimeout(focusTimer);
      abortController.abort();
      controller.cancel();
      onCreatingEndRef.current?.();
      if (trigger?.isConnected) trigger.focus();
      else document.querySelector?.('#library-heading')?.focus({ preventScroll: true });
    };
  }, [controller, isOpen]);

  useEffect(() => {
    const key = ['title', 'grade', ...EXTRA_METADATA_KEYS, 'tags'].find(name => fieldErrors[name]);
    if (key) document.getElementById?.(`${fieldId}-${key}`)?.focus();
  }, [fieldErrors, fieldId]);

  // Escape key & focus trap while modal is open.
  useEffect(() => {
    if (!isOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (!creating) {
          event.preventDefault();
          onClose();
        }
        return;
      }

      if (event.key === 'Tab' && modalBoxRef.current) {
        const focusable = Array.from(modalBoxRef.current.querySelectorAll(FOCUSABLE_SELECTOR))
          .filter(node => !node.closest?.('[inert]'));
        if (focusable.length === 0) {
          event.preventDefault();
          modalBoxRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [creating, isOpen, onClose]);

  if (!isOpen) return null;

  function updateDraftField(key, value) {
    dirtyFieldsRef.current.add(key);
    setDraft((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

  function addTagsFromRaw(rawText) {
    const parts = rawText.split(',').map((item) => item.normalize('NFC').trim()).filter(Boolean);
    if (parts.length === 0) {
      setTagInput('');
      return;
    }
    const merged = normalizeTagList([...tags, ...parts]);
    if (merged.length > 20) {
      setFieldErrors((previous) => ({ ...previous, tags: 'Chỉ được gắn tối đa 20 thẻ phân loại.' }));
      return;
    }
    if (merged.some((tag) => [...tag].length > 64)) {
      setFieldErrors((previous) => ({ ...previous, tags: 'Mỗi thẻ phân loại tối đa 64 ký tự.' }));
      return;
    }
    setTags(merged);
    setTagInput('');
    setFieldErrors((previous) => {
      if (!previous.tags) return previous;
      const next = { ...previous };
      delete next.tags;
      return next;
    });
  }

  async function handleApplyDefaultSettings() {
    if (creating || state.createUncertain || settingsLoading) return;
    settingsRequestRef.current?.abort();
    const abortController = new AbortController();
    settingsRequestRef.current = abortController;
    setSettingsLoading(true);
    setSettingsHint(null);

    try {
      const loaded = await examSettingsClient.load({ signal: abortController.signal });
      if (abortController.signal.aborted) return;
      const loadedDraft = toDraft(loaded);
      const normalizedDraft = {
        ...loadedDraft,
        exam_type: EXAM_TYPE_PRESETS.includes(normalizeLegacyExamType(loadedDraft.exam_type)) ? normalizeLegacyExamType(loadedDraft.exam_type) : '',
      };
      const hasAnyValue = METADATA_FIELDS.some(({ key }) => normalizedDraft[key] !== '');
      setHasSavedDefaults(hasAnyValue);
      setDraft({
        ...normalizedDraft,
        subject: 'Toán',
        grade: normalizedDraft.grade || '12',
      });
      for (const { key } of METADATA_FIELDS) {
        dirtyFieldsRef.current.delete(key);
      }
      setFieldErrors((previous) => {
        const next = { ...previous };
        for (const { key } of METADATA_FIELDS) delete next[key];
        return next;
      });
      setSettingsHint({
        tone: 'info',
        text: hasAnyValue
          ? 'Đã áp dụng cấu hình mặc định từ Cài đặt tài khoản.'
          : 'Tài khoản chưa lưu cấu hình mặc định riêng; đã đưa về mặc định hệ thống.',
      });
    } catch (cause) {
      if (abortController.signal.aborted || cause?.name === 'AbortError' || cause?.code === 'ERR_CANCELED') {
        return;
      }
      setSettingsHint({
        tone: 'warning',
        text: 'Không tải được cấu hình mặc định. Bạn vẫn có thể nhập thông tin thủ công.',
      });
    } finally {
      if (!abortController.signal.aborted) {
        setSettingsLoading(false);
      }
    }
  }

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget && !creating) {
      onClose();
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (creating || state.createUncertain) return;

    const pendingTags = tagInput.trim()
      ? normalizeTagList([
        ...tags,
        ...tagInput.split(',').map((item) => item.normalize('NFC').trim()).filter(Boolean),
      ])
      : tags;

    const { errors, trimmedTitle, createSubject, parsedMetadata } = validateExtraDraft({
      title,
      draft,
      tags: pendingTags,
    });

    if (Object.keys(errors).length > 0) {
      if (EXTRA_METADATA_KEYS.some(key => errors[key])) setPrintOpen(true);
      if (errors.tags) setTagsOpen(true);
      setFieldErrors(errors);
      return;
    }

    if (tagInput.trim()) {
      setTags(pendingTags);
      setTagInput('');
    }
    setFieldErrors({});

    const hasExtraMetadata = EXTRA_METADATA_KEYS.some(
      (key) => parsedMetadata[key] !== null && parsedMetadata[key] !== undefined,
    );
    pendingExtraRef.current = {
      parsedMetadata,
      hasExtraMetadata,
      tags: pendingTags,
      saveAsDefault,
    };

    const submitEvent = submitEventRef.current ?? { detail: event.detail || 0 };
    submitEventRef.current = null;
    onCreatingStart?.(submitEvent);
    void controller.submit({
      title: trimmedTitle,
      subject: createSubject,
      grade: parsedMetadata.grade,
    });
  }

  const formDisabled = creating || state.createUncertain;
  const hasExtraDraftValues = EXTRA_METADATA_KEYS.some((key) => draft[key]);
  const printSummary = saveAsDefault
    ? 'Sẽ lưu mặc định'
    : hasExtraDraftValues
      ? 'Đã có thông tin'
      : hasSavedDefaults === false
        ? 'Chưa có mặc định'
        : undefined;
  const highlightSaveAsDefault = hasSavedDefaults === false && printOpen && hasExtraDraftValues;
  const portalTarget = typeof document !== 'undefined' && document.body ? document.body : null;

  function handleOpenSettings(event) {
    if (creating) {
      event.preventDefault();
      return;
    }
    onClose();
  }

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-modal-title"
      className="paper-ui dashboard-dialog create-modal-backdrop"
      onClick={handleBackdropClick}
    >
      <div
        ref={modalBoxRef}
        tabIndex={-1}
        className="create-modal-outer dashboard-panel"
      >
        <div className="create-modal-inner">
          <header className="create-modal-header">
            <div>
              <h2 id="create-modal-title" className="create-modal-title">
                Tạo bộ đề mới
              </h2>
              <p className="create-modal-subtitle">
                Bạn có thể bổ sung thông tin in trên đề trước khi xuất PDF.
              </p>
            </div>

            <button
              type="button"
              disabled={creating}
              onClick={onClose}
              className="create-modal-close"
              aria-label="Đóng hộp thoại"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <form onSubmit={handleSubmit} className="create-modal-form" noValidate>
            <div className="create-modal-body">
              {state.error && (
                <div role="alert" className="create-modal-alert">
                  <p>{state.error}</p>
                  {state.createUncertain && (
                    <button
                      type="button"
                      onClick={onCheckSessions}
                      className="create-modal-alert-action"
                    >
                      Kiểm tra danh sách bộ đề
                    </button>
                  )}
                </div>
              )}

              <div className="create-modal-group">
                <div className="create-modal-field">
                  <label htmlFor={`${fieldId}-title`} className="create-modal-label">
                    Tên bộ đề <span className="create-modal-required" aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={inputRef}
                    id={`${fieldId}-title`}
                    type="text"
                    required
                    disabled={formDisabled}
                    value={title}
                    onChange={(event) => {
                      setTitle(event.target.value);
                      setFieldErrors((previous) => {
                        if (!previous.title) return previous;
                        const next = { ...previous };
                        delete next.title;
                        return next;
                      });
                    }}
                    placeholder="Ví dụ: Đề kiểm tra giữa kỳ — Toán 12"
                    className={`create-modal-input${fieldErrors.title ? ' is-invalid' : ''}`}
                  />
                  <div className="mt-1 flex items-start justify-between gap-2">
                    {fieldErrors.title ? (
                      <p role="alert" className="create-modal-field-error">{fieldErrors.title}</p>
                    ) : <span />}
                    <span className={`ml-auto shrink-0 text-xs tabular-nums ${countExamTitleChars(title) > MAX_EXAM_TITLE_LENGTH ? 'font-semibold text-[var(--atelier-danger)]' : 'text-[var(--atelier-ink-muted)]'}`}>
                      {countExamTitleChars(title)}/{MAX_EXAM_TITLE_LENGTH}
                    </span>
                  </div>
                </div>

                <SharedMetadataFields id={fieldId} draft={draft} onChange={updateDraftField}
                  fieldKeys={BASE_METADATA_KEYS} disabled={formDisabled} errors={fieldErrors} />
              </div>

              {hasSavedDefaults === false && (
                <p className="create-modal-defaults-callout" data-testid="create-modal-defaults-callout">
                  <span>
                    Chưa có thông tin in mặc định. Mở mục Thông tin in trên đề bên dưới để điền ngay hoặc thiết lập một lần tại{' '}
                  </span>
                  {inRouter ? (
                    <Link to="/settings" onClick={handleOpenSettings} className="create-modal-settings-link">
                      Cài đặt tài khoản
                    </Link>
                  ) : (
                    <a href="/settings" onClick={handleOpenSettings} className="create-modal-settings-link">
                      Cài đặt tài khoản
                    </a>
                  )}
                  <span>.</span>
                </p>
              )}

              <OptionalGroup id={`${fieldId}-print`} title="Thông tin in trên đề"
                summary={printSummary}
                open={printOpen} toggle={() => setPrintOpen(value => !value)}>
                <div className="create-modal-group-header">
                  <button
                    type="button"
                    disabled={formDisabled || settingsLoading}
                    onClick={handleApplyDefaultSettings}
                    className="create-modal-apply-btn"
                  >
                    {settingsLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Khôi phục mặc định
                  </button>
                </div>

                {settingsHint && (
                  <p className={`create-modal-hint${settingsHint.tone === 'warning' ? ' is-warning' : ''}`}>
                    {settingsHint.text}
                  </p>
                )}

                <SharedMetadataFields id={fieldId} draft={draft} onChange={updateDraftField}
                  fieldKeys={EXTRA_METADATA_KEYS} disabled={formDisabled} errors={fieldErrors} />
                <label
                  className={`create-modal-checkbox-row${highlightSaveAsDefault ? ' is-highlighted' : ''}`}
                  data-highlighted={highlightSaveAsDefault ? 'true' : undefined}
                >
                  <input
                    type="checkbox"
                    disabled={formDisabled}
                    checked={saveAsDefault}
                    onChange={(event) => setSaveAsDefault(event.target.checked)}
                  />
                  <span className="create-modal-checkbox-copy">
                    <span>Dùng khối lớp và thông tin in này làm mặc định</span>
                    {highlightSaveAsDefault && (
                      <span className="create-modal-checkbox-note">
                        {saveAsDefault ? 'Sẽ lưu làm mặc định cho tài khoản' : 'Chọn để lưu cho các lần tạo đề sau'}
                      </span>
                    )}
                  </span>
                </label>
              </OptionalGroup>

              <OptionalGroup id={`${fieldId}-classification`} title="Thẻ phân loại"
                open={tagsOpen} toggle={() => setTagsOpen(value => !value)}
                summary={tagInput.trim() ? 'Có thẻ đang nhập' : tags.length ? `${tags.length} thẻ` : undefined}>
                <div className="create-modal-field">
                  <label className="sr-only" htmlFor={`${fieldId}-tags`}>Thẻ phân loại</label>
                  <div className="create-modal-tags-row">
                    <input
                      id={`${fieldId}-tags`}
                      type="text"
                      disabled={formDisabled}
                      value={tagInput}
                      onChange={(event) => setTagInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ',') {
                          event.preventDefault();
                          addTagsFromRaw(tagInput);
                        } else if (event.key === 'Backspace' && !tagInput && tags.length > 0) {
                          setTags((previous) => previous.slice(0, -1));
                        }
                      }}
                      placeholder="Nhập thẻ rồi nhấn Enter hoặc dấu phẩy (ví dụ: Đại số, Giữa kỳ)"
                      className={`create-modal-input${fieldErrors.tags ? ' is-invalid' : ''}`}
                    />
                    <button
                      type="button"
                      disabled={formDisabled || !tagInput.trim()}
                      onClick={() => addTagsFromRaw(tagInput)}
                      className="create-modal-tag-add"
                    >
                      Thêm thẻ
                    </button>
                  </div>
                  {fieldErrors.tags && (
                    <p className="create-modal-field-error">{fieldErrors.tags}</p>
                  )}
                  {tags.length > 0 && (
                    <div className="create-modal-tags-list" aria-label="Danh sách thẻ đã thêm">
                      {tags.map((tag) => (
                        <span key={tag} className="create-modal-tag-chip">
                          <span>{tag}</span>
                          <button
                            type="button"
                            disabled={formDisabled}
                            onClick={() => setTags((previous) => previous.filter((item) => item !== tag))}
                            className="create-modal-tag-remove"
                            aria-label={`Xóa thẻ ${tag}`}
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </OptionalGroup>
            </div>

            <footer className="create-modal-footer">
              <div className="create-modal-actions">
                <button
                  type="button"
                  disabled={creating}
                  onClick={onClose}
                  className="create-modal-cancel"
                >
                  Hủy
                </button>

                <button
                  type="submit"
                  disabled={formDisabled || !title.trim()}
                  onClick={(event) => {
                    submitEventRef.current = { detail: event.detail || 0 };
                  }}
                  className="create-modal-submit"
                >
                  {creating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang khởi tạo…</span>
                    </>
                  ) : (
                    <>
                      <span>Tạo bộ đề</span>
                      <ArrowRight className="h-4 w-4 create-modal-submit-arrow" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            </footer>
          </form>
        </div>
      </div>
    </div>
  );

  return portalTarget ? createPortal(modalNode, portalTarget) : modalNode;
}
