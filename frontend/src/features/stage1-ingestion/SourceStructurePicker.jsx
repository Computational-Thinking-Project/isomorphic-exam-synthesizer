import { useId, useState } from 'react';
import { Download } from 'lucide-react';

import { officialStructure, partCapacity, structureError } from '../../services/questionTypes.js';
import { downloadSourceTemplate } from '../../services/sourceTemplates.js';

const parts = [
  ['single_choice', 'Phần I', 'Trắc nghiệm'],
  ['true_false', 'Phần II', 'Đúng sai'],
  ['short_answer', 'Phần III', 'Trả lời ngắn'],
];
const formats = [['docx', 'Word'], ['tex', 'LaTeX'], ['md', 'Markdown']];

/** Choose how many questions each part has, then download a blank source file. */
export default function SourceStructurePicker({ download = downloadSourceTemplate }) {
  const id = useId();
  const [draft, setDraft] = useState(officialStructure);
  const [busy, setBusy] = useState('');
  const [failure, setFailure] = useState('');
  const counts = Object.fromEntries(parts.map(([type]) => [type, draft[type] === '' ? NaN : Number(draft[type])]));
  const invalid = structureError(counts);
  const official = parts.every(([type]) => counts[type] === officialStructure[type]);
  const total = counts.single_choice + counts.true_false + counts.short_answer;
  const points = counts.single_choice * 0.25 + counts.true_false + counts.short_answer * 0.5;

  async function save(format) {
    setBusy(format);
    setFailure('');
    try {
      const url = URL.createObjectURL(await download(format, counts));
      const link = document.createElement('a');
      link.href = url;
      link.download = `de-mau-${parts.map(([type]) => counts[type]).join('-')}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFailure('Không tải được đề mẫu. Vui lòng thử lại.');
    } finally {
      setBusy('');
    }
  }

  return (
    <fieldset
      data-testid="source-structure-picker"
      className="m-0 w-full max-w-md space-y-3 rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] p-4 text-left"
    >
      <legend className="px-1 text-sm font-semibold text-[var(--atelier-ink-strong)]">Tải đề mẫu: chọn số câu từng phần</legend>
      <div className="grid grid-cols-3 gap-2.5">
        {parts.map(([type, name, kind]) => (
          <label key={type} htmlFor={`${id}-${type}`} className="block text-xs font-semibold text-[var(--atelier-ink)]">
            {name}
            <span className="block font-normal text-[var(--atelier-ink-muted)]">{kind}</span>
            <input
              id={`${id}-${type}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={partCapacity[type]}
              value={draft[type]}
              onChange={(event) => setDraft({ ...draft, [type]: event.target.value })}
              aria-invalid={Boolean(invalid)}
              aria-describedby={`${id}-note`}
              className="mt-1 min-h-9 w-full rounded-[12px] border border-[var(--atelier-seam-strong)] bg-[var(--atelier-paper-raised)] px-2.5 text-sm text-[var(--atelier-ink)]"
            />
          </label>
        ))}
      </div>
      <p id={`${id}-note`} role="status" className="m-0 text-xs leading-relaxed text-[var(--atelier-ink-muted)]">
        {invalid || `${total} câu, tối đa ${points.toLocaleString('vi-VN')} điểm${official ? ' (cấu trúc đề Toán chính thức)' : ''}.`}
        {!official && (
          <button
            type="button"
            onClick={() => setDraft(officialStructure)}
            className="ml-1.5 border-0 bg-transparent p-0 text-xs font-semibold text-[var(--atelier-action-primary)] underline"
          >
            Về 12/4/6
          </button>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {formats.map(([format, label]) => (
          <button
            key={format}
            type="button"
            disabled={Boolean(invalid) || busy !== ''}
            onClick={() => save(format)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--atelier-seam-strong)] bg-[var(--atelier-paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink-emphasis)] hover:bg-[var(--atelier-canvas-band)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {busy === format ? 'Đang tạo…' : `${label} (.${format})`}
          </button>
        ))}
      </div>
      {failure && <p role="alert" className="m-0 text-xs font-semibold text-[var(--atelier-danger)]">{failure}</p>}
      <p className="m-0 text-xs text-[var(--atelier-ink-muted)]">
        Tệp tải về là đề trống để điền. Đề chỉ có trắc nghiệm thì đặt Phần II và Phần III là 0.{' '}
        <a href="/templates/de-mau-ba-phan.docx" download className="font-semibold text-[var(--atelier-action-primary)] underline">
          Xem đề ví dụ đã điền
        </a>
      </p>
    </fieldset>
  );
}
