import { useId } from 'react';
import { ALL_GRADE_OPTIONS } from '../settings/k12ProfileCatalog.js';
import { countExamTitleChars, MAX_EXAM_TITLE_LENGTH } from '../../utils/examTitle.js';

const inputClass = 'atelier-input mt-2';

// Both creation entry points keep the same fields and API metadata.
export default function SessionMetadataFields({ metadata, onChange, disabled = false, titleRef, titleError = '' }) {
  const id = useId();
  const titleCount = countExamTitleChars(metadata.title);

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-5">
      <legend className="sr-only">Thông tin bộ đề</legend>
      <div>
        <label htmlFor={`${id}-title`} className="block text-sm font-semibold text-[var(--atelier-ink-strong)]">
          Tên bộ đề <span className="text-[var(--atelier-danger)]" aria-hidden="true">*</span>
        </label>
        <input
          ref={titleRef}
          id={`${id}-title`}
          type="text"
          required
          disabled={disabled}
          value={metadata.title}
          aria-invalid={titleError ? true : undefined}
          onChange={(event) => onChange('title', event.target.value)}
          placeholder="Ví dụ: Đề kiểm tra giữa kỳ I — Toán 12"
          className={inputClass}
        />
        <div className="mt-1 flex items-start justify-between gap-2">
          {titleError ? (
            <p role="alert" className="text-xs font-medium text-[var(--atelier-danger)]">{titleError}</p>
          ) : <span />}
          <span className={`ml-auto shrink-0 text-xs tabular-nums ${titleCount > MAX_EXAM_TITLE_LENGTH ? 'font-semibold text-[var(--atelier-danger)]' : 'text-[var(--atelier-ink-muted)]'}`}>
            {titleCount}/{MAX_EXAM_TITLE_LENGTH}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <p className="text-sm font-semibold text-[var(--atelier-ink-strong)]">Môn học</p>
          <p className="mt-2 flex min-h-11 items-center rounded-[12px] border border-[var(--atelier-seam)] bg-[var(--atelier-canvas-band)] px-3.5 py-2.5 text-sm text-[var(--atelier-ink-strong)]">
            Toán
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-grade`} className="block text-sm font-semibold text-[var(--atelier-ink-strong)]">Khối lớp</label>
          <select
            id={`${id}-grade`}
            required
            disabled={disabled}
            value={metadata.grade}
            onChange={(event) => onChange('grade', Number(event.target.value))}
            className={inputClass}
          >
            {ALL_GRADE_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}
