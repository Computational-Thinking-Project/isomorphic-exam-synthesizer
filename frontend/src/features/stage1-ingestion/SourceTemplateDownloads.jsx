import { Download } from 'lucide-react';

import { questionTypesEnabled as typesEnabled } from '../../services/questionTypes.js';
import SourceStructurePicker from './SourceStructurePicker.jsx';

// Files live in public/templates; backend/tests/test_source_templates.py parses them,
// so a parser change that breaks a template fails CI before teachers see it.
export const SOURCE_TEMPLATES = [
  { label: 'Word', ext: '.docx', href: '/templates/de-mau.docx' },
  { label: 'LaTeX', ext: '.tex', href: '/templates/de-mau.tex' },
  { label: 'Markdown', ext: '.md', href: '/templates/de-mau.md' },
];

/**
 * Downloadable source templates. DOCX/TeX/MD are read by fixed rules, so the
 * teacher must follow one of these templates; the usage guide lives inside each file.
 */
export default function SourceTemplateDownloads({ compact = false, inline = false, questionTypesEnabled = typesEnabled }) {
  // The structure picker also makes a multiple-choice template (Parts II and III set to 0),
  // so the fixed templates below would only repeat it.
  if (questionTypesEnabled) {
    return (
      <section data-testid="source-template-downloads" className="flex w-full justify-center">
        <SourceStructurePicker />
      </section>
    );
  }
  if (inline) {
    return (
      <section
        aria-labelledby="source-template-title"
        data-testid="source-template-downloads"
        className="flex flex-wrap items-center justify-center gap-2.5 text-center"
      >
        <span id="source-template-title" className="text-[13px] font-semibold text-[var(--atelier-ink-secondary)]">
          Tải đề mẫu
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {SOURCE_TEMPLATES.map((template) => (
            <a
              key={template.href}
              href={template.href}
              download
              data-testid={`source-template-${template.ext.slice(1)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink-emphasis)] hover:bg-[var(--atelier-canvas-band)] focus:outline focus:outline-2 focus:outline-[var(--atelier-action-primary)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {template.label} ({template.ext})
              </span>
            </a>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="source-template-title"
      data-testid="source-template-downloads"
      className={compact ? 'space-y-2' : 'w-full max-w-md space-y-3 text-left'}
    >
      {!compact && (
        <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[1.2px] text-[var(--atelier-selection-accent)]" aria-hidden="true">
          <span className="h-px flex-1 bg-[var(--atelier-seam-medium)]" />
          Hoặc
          <span className="h-px flex-1 bg-[var(--atelier-seam-medium)]" />
        </div>
      )}
      <p id="source-template-title" className="m-0 text-sm font-semibold text-[var(--atelier-ink-strong)]">
        Soạn đề theo đề mẫu
      </p>
      <div className="flex flex-wrap gap-2">
        {SOURCE_TEMPLATES.map((template) => (
          <a
            key={template.href}
            href={template.href}
            download
            data-testid={`source-template-${template.ext.slice(1)}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--atelier-seam-strong)] bg-[var(--atelier-paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--atelier-ink-emphasis)] hover:bg-[var(--atelier-canvas-band)] focus:outline focus:outline-2 focus:outline-[var(--atelier-action-primary)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Mẫu {template.label} ({template.ext})
          </a>
        ))}
      </div>
    </section>
  );
}
