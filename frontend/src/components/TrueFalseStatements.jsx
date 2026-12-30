import MathRenderer from './MathRenderer.jsx';
import { STATEMENT_LABELS } from '../services/questionTypes.js';

/** Statements a) to d) of a true/false group; pass answerKey to show Đúng/Sai. */
export default function TrueFalseStatements({ statements, answerKey = null }) {
  return (
    <ol className="m-0 list-none space-y-1.5 p-0">
      {STATEMENT_LABELS.map((label, index) => {
        const isTrue = answerKey?.[index] === 'T';
        return (
          <li key={label} className="flex items-start justify-between gap-3 rounded-[12px] bg-[rgba(243,238,227,0.55)] px-3.5 py-2">
            <div className="flex min-w-0 flex-1 items-start gap-2 text-[14.5px] text-[var(--atelier-ink)]">
              <span className="font-bold text-[var(--atelier-ink-secondary)]">{`${label})`}</span>
              <div className="min-w-0 overflow-x-auto overflow-y-hidden py-0.5">
                <MathRenderer inline content={statements[index] || 'Chưa có nội dung ý.'} />
              </div>
            </div>
            {answerKey && (
              <span className={`shrink-0 rounded-[12px] px-2 py-0.5 text-xs font-semibold ${
                isTrue ? 'bg-approved-bg text-approved-ink' : 'bg-[var(--atelier-canvas-band)] text-[var(--atelier-ink-emphasis)]'
              }`}
              >
                {isTrue ? 'Đúng' : 'Sai'}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
