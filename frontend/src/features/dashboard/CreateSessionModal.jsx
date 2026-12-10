import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Loader2, RotateCcw, X } from 'lucide-react';
import { createSession, patchSessionMetadata } from '../../services/sessions.js';
import { examSettingsClient } from '../../services/examSettingsService.js';
import { METADATA_FIELDS, emptyDraft, parseDraft, toDraft } from '../settings/examMetadata.js';
import { EXAM_TYPE_PRESETS } from '../settings/k12ProfileCatalog.js';
import { normalizeLegacyExamType } from '../settings/examScheduleLogic.js';
import { createSessionEntryController } from '../stage1-ingestion/sessionEntry.js';
import { isSignOutPending, useAuthStore } from '../auth/authStore.js';
import './createSessionModal.css';

const EXTRA_METADATA_KEYS = ['school', 'exam_type', 'semester', 'academic_year', 'exam_date', 'duration_minutes'];
const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
  const trimmedTitle = title.normalize('NFC').trim();
  if (!trimmedTitle || [...trimmedTitle].length > 255) {
    errors.title = 'Tên bộ đề phải có từ 1 đến 255 ký tự.';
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
    createSubject: trimmedSubject || 'Toán',
    parsedMetadata: parsed.data,
  };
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
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState(createInitialDraft);
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsHint, setSettingsHint] = useState(null);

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
    setFieldErrors({});
    setSettingsHint(null);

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
          exam_type: normalizeLegacyExamType(rawDraft.exam_type),
        };
        const hasSavedValues = METADATA_FIELDS.some(({ key }) => loadedDraft[key] !== '');
        setDraft((previous) => {
          const next = { ...previous };
          for (const { key } of METADATA_FIELDS) {
            if (dirtyFieldsRef.current.has(key)) continue;
            if (key === 'subject') next.subject = loadedDraft.subject || 'Toán';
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
        const focusable = modalBoxRef.current.querySelectorAll(FOCUSABLE_SELECTOR);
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
        exam_type: normalizeLegacyExamType(loadedDraft.exam_type),
      };
      const hasAnyValue = METADATA_FIELDS.some(({ key }) => normalizedDraft[key] !== '');
      setDraft({
        ...normalizedDraft,
        subject: normalizedDraft.subject || 'Toán',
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-modal-title"
      className="create-modal-backdrop"
      onClick={handleBackdropClick}
    >
      <div
        ref={modalBoxRef}
        tabIndex={-1}
        className="create-modal-outer"
      >
        <div className="create-modal-inner">
          <header className="create-modal-header">
            <div>
              <h2 id="create-modal-title" className="create-modal-title">
                Tạo bộ đề mới
              </h2>
              <p className="create-modal-subtitle">
                Mặc định môn Toán học, bạn có thể chỉnh lại thông tin trước khi xuất PDF.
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
                      Kiểm tra danh sách phiên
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
                  {fieldErrors.title && (
                    <p className="create-modal-field-error">{fieldErrors.title}</p>
                  )}
                </div>

                <div className="create-modal-grid-2">
                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-grade`} className="create-modal-label">
                      Khối lớp <span className="create-modal-required" aria-hidden="true">*</span>
                    </label>
                    <select
                      id={`${fieldId}-grade`}
                      required
                      disabled={formDisabled}
                      value={draft.grade}
                      onChange={(event) => updateDraftField('grade', event.target.value)}
                      className={`create-modal-input${fieldErrors.grade ? ' is-invalid' : ''}`}
                    >
                      {Array.from({ length: 12 }, (_, index) => index + 1).map((gradeValue) => (
                        <option key={gradeValue} value={String(gradeValue)}>
                          Lớp {gradeValue}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.grade && (
                      <p className="create-modal-field-error">{fieldErrors.grade}</p>
                    )}
                  </div>

                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-subject`} className="create-modal-label">
                      Môn học
                    </label>
                    <input
                      id={`${fieldId}-subject`}
                      type="text"
                      disabled={formDisabled}
                      value={draft.subject}
                      onChange={(event) => updateDraftField('subject', event.target.value)}
                      placeholder="Toán"
                      className={`create-modal-input${fieldErrors.subject ? ' is-invalid' : ''}`}
                    />
                    {fieldErrors.subject && (
                      <p className="create-modal-field-error">{fieldErrors.subject}</p>
                    )}
                  </div>
                </div>
              </div>

              <section className="create-modal-group" aria-labelledby={`${fieldId}-meta-heading`}>
                <div className="create-modal-group-header">
                  <h3 id={`${fieldId}-meta-heading`} className="create-modal-group-title">
                    Tiêu đề đề thi
                    <span className="create-modal-optional">Tùy chọn</span>
                  </h3>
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
                    Áp dụng cấu hình mặc định
                  </button>
                </div>

                {settingsHint && (
                  <p className={`create-modal-hint${settingsHint.tone === 'warning' ? ' is-warning' : ''}`}>
                    {settingsHint.text}
                  </p>
                )}

                <div className="create-modal-grid-2">
                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-school`} className="create-modal-label">
                      Trường học
                    </label>
                    <input
                      id={`${fieldId}-school`}
                      type="text"
                      disabled={formDisabled}
                      value={draft.school}
                      onChange={(event) => updateDraftField('school', event.target.value)}
                      placeholder="Ví dụ: Trường Lê Quý Đôn"
                      className={`create-modal-input${fieldErrors.school ? ' is-invalid' : ''}`}
                    />
                    {fieldErrors.school && (
                      <p className="create-modal-field-error">{fieldErrors.school}</p>
                    )}
                  </div>

                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-exam_type`} className="create-modal-label">
                      Loại bài kiểm tra
                    </label>
                    <input
                      id={`${fieldId}-exam_type`}
                      type="text"
                      list={`${fieldId}-exam_type-options`}
                      disabled={formDisabled}
                      value={draft.exam_type}
                      onChange={(event) => updateDraftField('exam_type', event.target.value)}
                      placeholder="Ví dụ: Kiểm tra 15 phút, Giữa kỳ, Cuối kỳ"
                      className={`create-modal-input${fieldErrors.exam_type ? ' is-invalid' : ''}`}
                    />
                    <datalist id={`${fieldId}-exam_type-options`}>
                      {EXAM_TYPE_PRESETS.map((preset) => (
                        <option key={preset} value={preset} />
                      ))}
                    </datalist>
                    {fieldErrors.exam_type && (
                      <p className="create-modal-field-error">{fieldErrors.exam_type}</p>
                    )}
                  </div>

                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-semester`} className="create-modal-label">
                      Học kỳ
                    </label>
                    <select
                      id={`${fieldId}-semester`}
                      disabled={formDisabled}
                      value={draft.semester}
                      onChange={(event) => updateDraftField('semester', event.target.value)}
                      className={`create-modal-input${fieldErrors.semester ? ' is-invalid' : ''}`}
                    >
                      <option value="">Chưa chọn</option>
                      <option value="1">Học kỳ 1</option>
                      <option value="2">Học kỳ 2</option>
                    </select>
                    {fieldErrors.semester && (
                      <p className="create-modal-field-error">{fieldErrors.semester}</p>
                    )}
                  </div>

                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-academic_year`} className="create-modal-label">
                      Năm học
                    </label>
                    <input
                      id={`${fieldId}-academic_year`}
                      type="text"
                      disabled={formDisabled}
                      value={draft.academic_year}
                      onChange={(event) => updateDraftField('academic_year', event.target.value)}
                      placeholder="2026-2027"
                      className={`create-modal-input${fieldErrors.academic_year ? ' is-invalid' : ''}`}
                    />
                    {fieldErrors.academic_year && (
                      <p className="create-modal-field-error">{fieldErrors.academic_year}</p>
                    )}
                  </div>

                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-exam_date`} className="create-modal-label">
                      Ngày thi
                    </label>
                    <input
                      id={`${fieldId}-exam_date`}
                      type="date"
                      disabled={formDisabled}
                      value={draft.exam_date}
                      onChange={(event) => updateDraftField('exam_date', event.target.value)}
                      className={`create-modal-input${fieldErrors.exam_date ? ' is-invalid' : ''}`}
                    />
                    {fieldErrors.exam_date && (
                      <p className="create-modal-field-error">{fieldErrors.exam_date}</p>
                    )}
                  </div>

                  <div className="create-modal-field">
                    <label htmlFor={`${fieldId}-duration_minutes`} className="create-modal-label">
                      Thời gian làm bài (phút)
                    </label>
                    <input
                      id={`${fieldId}-duration_minutes`}
                      type="number"
                      min={1}
                      step={1}
                      disabled={formDisabled}
                      value={draft.duration_minutes}
                      onChange={(event) => updateDraftField('duration_minutes', event.target.value)}
                      placeholder="Ví dụ: 45"
                      className={`create-modal-input${fieldErrors.duration_minutes ? ' is-invalid' : ''}`}
                    />
                    {fieldErrors.duration_minutes && (
                      <p className="create-modal-field-error">{fieldErrors.duration_minutes}</p>
                    )}
                  </div>
                </div>
              </section>

              <div className="create-modal-group">
                <div className="create-modal-field">
                  <label htmlFor={`${fieldId}-tags`} className="create-modal-label">
                    Thẻ phân loại
                    <span className="create-modal-optional">Tùy chọn</span>
                  </label>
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
              </div>
            </div>

            <footer className="create-modal-footer">
              <label className="create-modal-checkbox-row">
                <input
                  type="checkbox"
                  disabled={formDisabled}
                  checked={saveAsDefault}
                  onChange={(event) => setSaveAsDefault(event.target.checked)}
                />
                <span>Lưu cấu hình này làm mặc định cho các bộ đề sau</span>
              </label>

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
                      <span>Tạo bộ đề và nhập nguồn</span>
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
}
