import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pencil, X } from 'lucide-react';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { useAuthStore } from '../auth/authStore.js';
import { addCustomOption } from '../settings/k12ProfileCatalog.js';
import SharedMetadataFields from '../settings/SharedMetadataFields.jsx';
import '../dashboard/createSessionModal.css';
import { METADATA_FIELDS, changedFields, emptyDraft, toDraft } from '../settings/examMetadata.js';
import { countExamTitleChars, MAX_EXAM_TITLE_LENGTH, normalizeExamTitle, validateExamTitle } from '../../utils/examTitle.js';

const READ_METADATA_LABELS = Object.fromEntries(METADATA_FIELDS.map(({ key, label }) => [key, label]));

function normalizeBaseline(metadata) {
  const source = metadata && typeof metadata === 'object' ? metadata : {};
  return Object.fromEntries(
    METADATA_FIELDS.map(({ key }) => [key, source[key] === undefined ? null : source[key]]),
  );
}

export default function Stage3PreviewMetadataCard({
  title,
  saveAction,
  bankDisplayName,
  metadata,
  readOnly = false,
  disabled = false,
  onSave,
}) {
  const accountId = useAuthStore(state => state.user?.id);
  const baseline = useMemo(() => normalizeBaseline(metadata), [metadata]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => (metadata ? toDraft(baseline) : emptyDraft()));
  const [editedFields, setEditedFields] = useState([]);
  const [draftTitle, setDraftTitle] = useState(title ?? '');
  const [titleTouched, setTitleTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing || readOnly) {
      setDraft(toDraft(baseline));
      setDraftTitle(title ?? '');
      setTitleTouched(false);
      setEditedFields([]);
      setFieldErrors({});
      setSaveError(null);
      if (readOnly) setEditing(false);
    }
  }, [baseline, editing, readOnly, title]);

  const handleFieldChange = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setEditedFields((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (saveError) setSaveError(null);
  };

  const handleCancel = () => {
    if (saving) return;
    setDraft(toDraft(baseline));
    setDraftTitle(title ?? '');
      setTitleTouched(false);
    setEditedFields([]);
    setFieldErrors({});
    setSaveError(null);
    setEditing(false);
  };

  const dialogRef = useDialogFocus(editing && !readOnly, saving, handleCancel);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (readOnly || disabled || saving || typeof onSave !== 'function') return;

    const changed = changedFields(draft, baseline, editedFields);
    const errors = Object.fromEntries(Object.entries(changed.errors).filter(([key]) => editedFields.includes(key)));
    const patch = Object.fromEntries(Object.entries(changed.patch).filter(([key]) => editedFields.includes(key)));
    const titleCheck = validateExamTitle(draftTitle);
    const trimmedTitle = titleCheck.value;
    const titleChanged = titleTouched && trimmedTitle !== normalizeExamTitle(title ?? '');
    if (titleChanged && !titleCheck.valid) errors.title = titleCheck.error;
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    if (Object.keys(patch).length === 0 && !titleChanged) {
      setEditing(false);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      await onSave(patch, titleChanged ? trimmedTitle : undefined);
      if (accountId && useAuthStore.getState().user?.id === accountId && patch.school) addCustomOption(accountId, 'school', patch.school);
      setEditing(false);
      setEditedFields([]);
      setFieldErrors({});
    } catch (err) {
      setSaveError(err?.response?.data?.detail || err?.message || 'Không thể lưu thông tin đề thi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Thông tin trước khi duyệt"
      className="s07-folio-card s07-metadata-card mb-6 p-5 rounded-xl border border-line bg-surface space-y-3 break-words"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="font-semibold text-lg text-strong [overflow-wrap:anywhere]">{title}</h2>
          {saveAction === 'append_existing' && <p className="text-sm text-ink">
            Thêm vào bộ đề: <strong>{bankDisplayName}</strong>
          </p>}
        </div>

        {!readOnly && !editing && typeof onSave === 'function' && (
          <button
            type="button"
            data-testid="btn-edit-metadata"
            disabled={disabled || saving}
            onClick={() => setEditing(true)}
            className="s07-inline-edit-btn inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-highlight hover:bg-rail disabled:opacity-50"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Chỉnh sửa</span>
          </button>
        )}
      </div>

      {editing && !readOnly ? (
        (() => {
          const modal = (
            <div className="create-modal-backdrop s07-metadata-modal-portal" role="dialog" aria-modal="true" aria-labelledby="edit-metadata-title">
        <div ref={dialogRef} tabIndex={-1} className="create-modal-outer"><div className="create-modal-inner">
        <header className="create-modal-header"><h2 id="edit-metadata-title" className="create-modal-title">Chỉnh sửa bộ đề</h2>
          <button type="button" className="create-modal-close" aria-label="Đóng hộp thoại" disabled={saving} onClick={handleCancel}><X aria-hidden="true" /></button>
        </header>
        <form onSubmit={handleSubmit} data-testid="metadata-edit-form" className="create-modal-form s07-metadata-form">
        <div className="create-modal-body">
          <div className="create-modal-field"><label htmlFor="s07-meta-title" className="create-modal-label">Tên bộ đề</label>
            <input id="s07-meta-title" className="create-modal-input" value={draftTitle} disabled={saving}
              onChange={event => {
                setDraftTitle(event.target.value);
                setTitleTouched(true);
                setFieldErrors((prev) => {
                  if (!prev.title) return prev;
                  const next = { ...prev };
                  delete next.title;
                  return next;
                });
              }} />
            <div className="mt-1 flex items-start justify-between gap-2">
              {fieldErrors.title ? <p role="alert" className="create-modal-field-error">{fieldErrors.title}</p> : <span />}
              <span className={`ml-auto shrink-0 text-xs tabular-nums ${countExamTitleChars(draftTitle) > MAX_EXAM_TITLE_LENGTH ? 'font-semibold text-[var(--atelier-danger)]' : 'text-[var(--atelier-ink-muted)]'}`}>
                {countExamTitleChars(draftTitle)}/{MAX_EXAM_TITLE_LENGTH}
              </span>
            </div>
          </div>
          {saveError && (
            <p role="alert" className="s07-form-alert rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
              {saveError}
            </p>
          )}
          <SharedMetadataFields id="s07-meta" draft={draft} onChange={handleFieldChange}
            disabled={saving} errors={fieldErrors} preserveSubject />
        </div>
          <div className="s07-metadata-form-actions flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-testid="btn-cancel-metadata"
              disabled={saving}
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-rail disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hủy</span>
            </button>
            <button
              type="submit"
              data-testid="btn-save-metadata"
              disabled={saving || disabled}
              className="inline-flex items-center gap-1 rounded-lg bg-highlight px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Đang lưu…' : 'Lưu thông tin'}</span>
            </button>
          </div>
        </form>
        </div></div></div>
          );
          return typeof document !== 'undefined' && document.body ? createPortal(modal, document.body) : modal;
        })()
      ) : (
        (() => {
          const filledEntries = Object.entries(READ_METADATA_LABELS).filter(([key]) => {
            const val = metadata?.[key];
            return val !== null && val !== undefined && String(val).trim() !== '';
          });

          if (filledEntries.length === 0) {
            return (
              <p className="text-xs text-muted">
                Chưa bổ sung thông tin đầu đề.
                {!readOnly && typeof onSave === 'function' ? ' Bấm Chỉnh sửa để cập nhật.' : ''}
              </p>
            );
          }

          return (
            <dl className="s07-metadata-grid grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
              {filledEntries.map(([key, label]) => (
                <div key={key} className="s07-metadata-item">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-strong font-medium">{metadata[key]}</dd>
                </div>
              ))}
            </dl>
          );
        })()
      )}
    </section>
  );
}
