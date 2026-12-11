import { useId } from 'react';
import { ALL_GRADE_OPTIONS } from '../settings/k12ProfileCatalog.js';

const inputClass = 'mt-2 min-h-11 w-full rounded-xl border border-[#3d291a]/20 bg-[#fffdf8] px-3.5 py-2.5 text-sm text-[#1d1813] placeholder-[#7a6d5d] focus:border-[#304c9d] focus:outline-none focus:ring-2 focus:ring-[#304c9d]/20 disabled:opacity-50';

// Both creation entry points keep the same fields and API metadata.
export default function SessionMetadataFields({ metadata, onChange, disabled = false, titleRef }) {
  const id = useId();

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-5">
      <legend className="sr-only">Thông tin bộ đề</legend>
      <div>
        <label htmlFor={`${id}-title`} className="block text-sm font-semibold text-[#1d1813]">
          Tên bộ đề <span className="text-[#a32b32]" aria-hidden="true">*</span>
        </label>
        <input
          ref={titleRef}
          id={`${id}-title`}
          type="text"
          required
          disabled={disabled}
          value={metadata.title}
          onChange={(event) => onChange('title', event.target.value)}
          placeholder="Ví dụ: Đề kiểm tra giữa kỳ I — Toán 12"
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <p className="text-sm font-semibold text-[#1d1813]">Môn học</p>
          <p className="mt-2 flex min-h-11 items-center rounded-xl border border-[rgba(140,88,40,0.22)] bg-[#efe8d9]/65 px-3.5 py-2.5 text-sm text-[#1d1813]">
            Toán
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-grade`} className="block text-sm font-semibold text-[#1d1813]">Khối lớp</label>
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
