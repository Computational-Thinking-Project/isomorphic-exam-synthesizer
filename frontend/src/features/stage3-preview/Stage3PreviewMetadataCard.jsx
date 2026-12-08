import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { METADATA_FIELDS, changedFields, emptyDraft, toDraft } from '../settings/examMetadata.js';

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
  const baseline = useMemo(() => normalizeBaseline(metadata), [metadata]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => (metadata ? toDraft(baseline) : emptyDraft()));
  const [editedFields, setEditedFields] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing || readOnly) {
      setDraft(toDraft(baseline));
      setEditedFields([]);
      setFieldErrors({});
      setSaveError(null);
      if (readOnly) setEditing(false);
    }
  }, [baseline, editing, readOnly]);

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
    setEditedFields([]);
    setFieldErrors({});
    setSaveError(null);
    setEditing(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (readOnly || disabled || saving || typeof onSave !== 'function') return;

    const { errors, patch } = changedFields(draft, baseline, editedFields);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      await onSave(patch);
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
          <h2 className="font-semibold text-lg text-strong">{title}</h2>
          <p className="text-sm text-ink">
            {saveAction === 'append_existing' ? 'Thêm vào bộ đề: ' : 'Tạo bộ đề mới: '}
            <strong>{bankDisplayName}</strong>
          </p>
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
        <form onSubmit={handleSubmit} data-testid="metadata-edit-form" className="s07-metadata-form space-y-3 pt-1">
          {saveError && (
            <p role="alert" className="s07-form-alert rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
              {saveError}
            </p>
          )}
          <div className="s07-metadata-inputs grid grid-cols-1 sm:grid-cols-2 gap-3">
            {METADATA_FIELDS.map((field) => {
              const errorText = fieldErrors[field.key];
              const inputId = `s07-meta-${field.key}`;
              return (
                <div key={field.key} className="s07-field space-y-1">
                  <label htmlFor={inputId} className="block text-xs font-medium text-muted">
                    {field.label}
                  </label>
                  <input
                    id={inputId}
                    name={field.key}
                    type={field.type || 'text'}
                    min={field.min}
                    max={field.max}
                    placeholder={field.placeholder || ''}
                    disabled={saving}
                    value={draft[field.key] ?? ''}
                    data-testid={`metadata-input-${field.key}`}
                    aria-invalid={errorText ? 'true' : undefined}
                    onChange={(event) => handleFieldChange(field.key, event.target.value)}
                    className="s07-input w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-sm text-strong"
                  />
                  {errorText && (
                    <p role="alert" className="s07-field-error text-[11px] text-danger">
                      {errorText}
                    </p>
                  )}
                </div>
              );
            })}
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

      <p className="s07-provisional-note text-sm text-accent-ink">
        Mã đề đang xem là dự kiến. Mã chính thức chỉ được xác nhận sau khi duyệt và lưu.
      </p>
    </section>
  );
}
