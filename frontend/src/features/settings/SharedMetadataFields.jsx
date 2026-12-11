import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '../auth/authStore.js';
import { examBankClient } from '../../services/examBankService.js';
import CreatableCombobox from './CreatableCombobox.jsx';
import { METADATA_FIELDS } from './examMetadata.js';
import { ALL_GRADE_OPTIONS, ALL_SCHOOL_PRESETS, EXAM_TYPE_PRESETS, readCustomOptions } from './k12ProfileCatalog.js';
import { loadSchoolHierarchy } from './schoolHierarchyStore.js';

const ALL_KEYS = ['grade', 'subject', 'school', 'exam_type', 'semester', 'academic_year', 'exam_date', 'duration_minutes'];

// Both entry points use identical controls; callers retain their own submit/patch contracts.
export default function SharedMetadataFields({ draft, onChange, id, fieldKeys = ALL_KEYS,
  disabled = false, errors = {}, preserveSubject = false }) {
  const accountId = useAuthStore(state => state.user?.id);
  const sessionVersion = useAuthStore(state => state.sessionVersion);
  const [history, setHistory] = useState({ accountId: null, names: [] });
  useEffect(() => {
    if (!accountId || !fieldKeys.includes('school')) return;
    const abort = new AbortController();
    const current = () => !abort.signal.aborted && useAuthStore.getState().user?.id === accountId
      && useAuthStore.getState().sessionVersion === sessionVersion;
    // The existing bank endpoint enforces the current user's ACL. Never cache across accounts.
    void (async () => {
      const names = [];
      for (let page = 1; current(); page++) {
        const result = await examBankClient.list({ page, page_size: 100 }, { signal: abort.signal });
        names.push(...result.items.map(item => item.metadata?.school).filter(Boolean));
        if (!current()) return;
        setHistory({ accountId, names: [...names] });
        if (page * 100 >= result.total || result.items.length === 0) break;
      }
    })().catch(() => { /* Presets, account registry and free typing remain available offline. */ });
    return () => abort.abort();
  }, [accountId, sessionVersion, fieldKeys]);
  const schoolOptions = useMemo(() => [
    ...ALL_SCHOOL_PRESETS,
    ...readCustomOptions(accountId, 'school'),
    ...Object.values(loadSchoolHierarchy(accountId).schools ?? {}).map(school => school.name),
    ...(history.accountId === accountId ? history.names : []),
  ].filter(Boolean), [accountId, history]);

  return <div className="create-modal-grid-2">
    {fieldKeys.map(key => {
      const field = METADATA_FIELDS.find(item => item.key === key);
      const inputId = `${id}-${key}`;
      const error = errors[key];
      const common = { id: inputId, name: key, value: key === 'subject' && !preserveSubject ? 'Toán' : draft[key] ?? '',
        disabled: disabled || key === 'subject', 'data-testid': `metadata-input-${key}`,
        'aria-invalid': error ? 'true' : undefined, 'aria-describedby': error ? `${inputId}-error` : undefined,
        className: `create-modal-input${error ? ' is-invalid' : ''}`,
        onChange: event => onChange(key, event.target.value) };
      const options = key === 'grade' ? ALL_GRADE_OPTIONS
        : key === 'exam_type' ? [...EXAM_TYPE_PRESETS, ...(draft.exam_type && !EXAM_TYPE_PRESETS.includes(draft.exam_type) ? [draft.exam_type] : [])].map(value => ({ value, label: value }))
        : key === 'semester' ? [{ value: '1', label: 'Học kỳ 1' }, { value: '2', label: 'Học kỳ 2' }] : null;
      return <div key={key} className="create-modal-field">
        {key === 'school' ? <CreatableCombobox id={inputId} name="school" label={field.label}
          value={draft.school} onChange={value => onChange('school', value)} options={schoolOptions}
          placeholder="Ví dụ: Trường Lê Quý Đôn" disabled={disabled} error={error} ariaInvalid={Boolean(error)}
          inputAttributes={{ 'data-testid': 'metadata-input-school' }} /> : <>
          <label htmlFor={inputId} className="create-modal-label">{field.label}</label>
          {options ? <select {...common}>
            {(key !== 'grade' || !draft.grade) && <option value="">Chưa chọn</option>}
            {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select> : <input {...common} type={field.type || 'text'} min={field.min} max={field.max} placeholder={field.placeholder || ''} />}
        </>}
        {error && <p id={`${inputId}-error`} role="alert" className="create-modal-field-error">{error}</p>}
      </div>;
    })}
  </div>;
}
