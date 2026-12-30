import { useEffect, useId, useRef, useState } from 'react';
import {
  isTrueFalseKey, normalizeShortAnswer, optionValues, SHORT_ANSWER_HINT, STATEMENT_LABELS,
} from '../../services/questionTypes.js';
import { SOURCE_OPTION_KEYS, sourceQuestionOptions } from './sourceQuestionOptions.js';

const normalize = (text) => text.replace(/\r\n?/g, '\n').replace(/\uFEFF/g, '').normalize('NFC');
const buttonClass = 'atelier-btn atelier-btn--secondary !min-h-[38px] !rounded-[12px] !px-3 !py-2 !text-sm';
const QUICK_MATH_SNIPPETS = [
  { label: 'Phân số', snippet: '$\\frac{a}{b}$' },
  { label: 'Căn bậc 2', snippet: '$\\sqrt{x}$' },
  { label: 'Số mũ', snippet: '$x^{2}$' },
  { label: '≤', snippet: '$\\le$' },
  { label: '≥', snippet: '$\\ge$' },
  { label: '≠', snippet: '$\\neq$' },
  { label: '±', snippet: '$\\pm$' },
];
const draftFrom = (question) => ({
  raw_content: typeof question.raw_content === 'string' ? question.raw_content : '',
  options: sourceQuestionOptions(question.options),
  correct_key: question.correct_key || '',
});

/** The type is fixed while editing; changing it means loading the source again. */
const typeOf = (question) => (optionValues(question.options)?.length === 0 ? 'short_answer'
  : isTrueFalseKey(question.correct_key) ? 'true_false' : 'single_choice');

function validate(draft, type) {
  const errors = { options: {} };
  const stem = normalize(draft.raw_content);
  if (!stem.trim()) errors.raw_content = 'Nhập nội dung câu hỏi.';
  else if ([...stem].length > 12000) errors.raw_content = 'Nội dung tối đa 12.000 ký tự.';
  else if (stem.includes('\0')) errors.raw_content = 'Nội dung chứa ký tự không hợp lệ.';
  const seen = new Set();
  const noun = type === 'true_false' ? 'ý' : 'phương án';
  const name = (key) => (type === 'true_false' ? `${key.toLowerCase()})` : key);
  for (const key of type === 'short_answer' ? [] : SOURCE_OPTION_KEYS) {
    const option = normalize(draft.options[key]);
    if (!option.trim()) errors.options[key] = `Nhập ${noun} ${name(key)}.`;
    else if (option.includes('\0')) errors.options[key] = 'Phương án chứa ký tự không hợp lệ.';
    else if (seen.has(option.trim())) errors.options[key] = `Các ${noun} phải khác nhau.`;
    seen.add(option.trim());
  }
  if (type === 'short_answer') {
    if (!normalizeShortAnswer(draft.correct_key)) errors.correct_key = SHORT_ANSWER_HINT;
  } else if (type === 'true_false') {
    if (!isTrueFalseKey(draft.correct_key)) errors.correct_key = 'Chọn Đúng hoặc Sai cho cả bốn ý.';
  } else if (!SOURCE_OPTION_KEYS.includes(draft.correct_key)) errors.correct_key = 'Chọn đáp án đúng A–D.';
  return errors;
}

/** Parent mounts with key={questionId}; refreshed source never rebases an open draft. */
export default function SourceQuestionEditor({
  question, questionId = question.id, saving = false, disabled = false,
  errors = {}, conflict = false, onSave, onCancel, onDirtyChange,
}) {
  const [type] = useState(() => typeOf(question));
  const [initial] = useState(() => draftFrom(question));
  const [draft, setDraft] = useState(initial);
  const [localErrors, setLocalErrors] = useState({});
  const id = useId();
  const firstField = useRef(null);
  const fieldRefs = useRef({});
  const activeTargetRef = useRef({ field: 'raw_content', key: null });
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const locked = saving || disabled;
  useEffect(() => { firstField.current?.focus(); }, []);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const change = (field, value, key) => {
    setDraft((current) => key
      ? { ...current, options: { ...current.options, [key]: value } }
      : { ...current, [field]: value });
    setLocalErrors({});
  };
  const fieldError = (field, key) => key
    ? localErrors.options?.[key] || errors.options?.[key]
    : localErrors[field] || errors[field];
  const insertSnippet = (snippet) => {
    if (locked) return;
    const { field, key } = activeTargetRef.current;
    const refKey = key || field;
    const node = fieldRefs.current[refKey];
    const currentVal = key ? (draft.options[key] ?? '') : (draft[field] ?? '');
    const start = typeof node?.selectionStart === 'number' ? node.selectionStart : currentVal.length;
    const end = typeof node?.selectionEnd === 'number' ? node.selectionEnd : start;
    const nextVal = `${currentVal.slice(0, start)}${snippet}${currentVal.slice(end)}`;
    change(field, nextVal, key);
    if (node) {
      node.focus?.();
      if (typeof node.setSelectionRange === 'function') {
        const caret = start + snippet.length;
        setTimeout(() => node.setSelectionRange?.(caret, caret), 0);
      }
    }
  };
  const renderTextarea = (field, label, key) => {
    const fieldId = `${id}-${key || field}`;
    const error = fieldError(field, key);
    return (
      <div key={key || field} className="min-w-0 space-y-1">
        <label htmlFor={fieldId} className="block text-sm font-semibold text-[var(--atelier-ink)]">{label}</label>
        <textarea
          ref={(node) => {
            fieldRefs.current[key || field] = node;
            if (field === 'raw_content') firstField.current = node;
          }}
          id={fieldId} name={key ? `options.${key}` : field}
          rows={key ? 2 : 5} value={key ? draft.options[key] : draft[field]}
          disabled={locked} aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          onFocus={() => { activeTargetRef.current = { field, key: key || null }; }}
          onChange={(event) => change(field, event.target.value, key)}
          className="atelier-input !min-h-0 !bg-[var(--atelier-paper)] !px-3 !py-2 !text-sm disabled:opacity-60"
        />
        {error && <p id={`${fieldId}-error`} role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
    );
  };

  const submit = (event) => {
    event.preventDefault();
    if (locked || conflict) return;
    const nextErrors = validate(draft, type);
    setLocalErrors(nextErrors);
    if (nextErrors.raw_content || nextErrors.correct_key || Object.keys(nextErrors.options).length) return;
    onSave?.({ raw_content: draft.raw_content, options: type === 'short_answer' ? {} : { ...draft.options },
      correct_key: type === 'short_answer' ? normalizeShortAnswer(draft.correct_key) : draft.correct_key });
  };

  return (
    <form aria-label={`Chỉnh sửa câu ${question.question_no ?? 'nguồn'}`} aria-busy={saving} data-question-id={questionId} onSubmit={submit} className="space-y-3">
      {typeof question.solution_md === 'string' && question.solution_md.trim() && (
        <p className="text-xs text-[var(--atelier-ink-emphasis)]">Lời giải hiện có không được tự động cập nhật khi sửa câu hỏi.</p>
      )}
      {conflict && <p role="alert" className="text-sm text-red-700">{typeof conflict === 'string' ? conflict : 'Nguồn đã thay đổi. Bản chỉnh sửa được giữ lại; tải lại nguồn trước khi lưu.'}</p>}
      {errors.form && <p role="alert" className="text-sm text-red-700">{errors.form}</p>}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chèn nhanh ký hiệu toán">
        <span className="mr-1 text-xs font-semibold text-[var(--atelier-ink-muted)]">Chèn công thức:</span>
        {QUICK_MATH_SNIPPETS.map(({ label, snippet }) => (
          <button
            key={label}
            type="button"
            disabled={locked}
            onClick={() => insertSnippet(snippet)}
            className="inline-flex min-h-8 items-center rounded-[12px] border border-[var(--atelier-seam)] bg-[var(--atelier-paper)] px-2.5 py-1 text-xs font-semibold text-[var(--atelier-structural)] transition-colors hover:bg-[var(--atelier-canvas-band)] disabled:opacity-50"
          >
            {label}
          </button>
        ))}
      </div>
      {renderTextarea('raw_content', 'Nội dung câu hỏi')}
      {type !== 'short_answer' && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SOURCE_OPTION_KEYS.map((key) => renderTextarea('options',
          type === 'true_false' ? `Ý ${key.toLowerCase()})` : `Phương án ${key}`, key))}
      </div>}
      <fieldset disabled={locked} aria-describedby={fieldError('correct_key') ? `${id}-key-error` : undefined}>
        <legend className="mb-1 text-sm font-semibold text-[var(--atelier-ink)]">Đáp án đúng</legend>
        {type === 'short_answer' && (
          <input
            type="text" inputMode="decimal" name="correct_key" aria-label="Đáp số" value={draft.correct_key}
            onChange={(event) => change('correct_key', event.target.value)}
            className="atelier-input !min-h-0 !w-32 !bg-[var(--atelier-paper)] !px-3 !py-2 !text-sm"
          />
        )}
        {type === 'true_false' && (
          <div className="flex flex-col gap-2">
            {STATEMENT_LABELS.map((label, index) => (
              <div key={label} role="radiogroup" aria-label={`Ý ${label})`} className="flex items-center gap-4 text-sm">
                <span className="w-5 font-semibold">{`${label})`}</span>
                {[['T', 'Đúng'], ['F', 'Sai']].map(([value, text]) => (
                  <label key={value} className="inline-flex items-center gap-1.5">
                    <input
                      type="radio" name={`${id}-statement-${label}`} value={value}
                      checked={draft.correct_key[index] === value}
                      onChange={() => change('correct_key', STATEMENT_LABELS
                        .map((_, i) => (i === index ? value : draft.correct_key[i] ?? '?')).join(''))}
                    />
                    {text}
                  </label>
                ))}
              </div>
            ))}
          </div>
        )}
        {type === 'single_choice' && <div className="flex flex-wrap gap-4">
          {SOURCE_OPTION_KEYS.map((key) => (
            <label key={key} className="inline-flex items-center gap-1.5 text-sm">
              <input type="radio" name={`${id}-correct_key`} value={key} checked={draft.correct_key === key} disabled={locked} onChange={() => change('correct_key', key)} />
              {key}
            </label>
          ))}
        </div>}
        {fieldError('correct_key') && <p id={`${id}-key-error`} role="alert" className="text-xs text-red-700">{fieldError('correct_key')}</p>}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={locked || Boolean(conflict)} className={buttonClass}>{saving ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
        <button type="button" disabled={saving} onClick={() => onCancel?.()} className={buttonClass}>Hủy</button>
      </div>
    </form>
  );
}
