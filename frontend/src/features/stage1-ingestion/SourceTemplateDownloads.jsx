import { Download } from 'lucide-react';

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
export default function SourceTemplateDownloads({ compact = false, inline = false }) {
  if (inline) {
    return (
      <section
        aria-labelledby="source-template-title"
        data-testid="source-template-downloads"
        className="flex flex-wrap items-center justify-center gap-2.5 text-center"
      >
        <span id="source-template-title" className="text-[13px] font-semibold text-[#74695c]">
          Tải đề mẫu
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {SOURCE_TEMPLATES.map((template) => (
            <a
              key={template.ext}
              href={template.href}
              download
              data-testid={`source-template-${template.ext.slice(1)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#a66b32]/30 bg-[#fffcf5] px-3.5 py-1.5 text-xs font-semibold text-[#8c5828] hover:bg-[#efe8d9] focus:outline focus:outline-2 focus:outline-[#304c9d]"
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
        <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[1.2px] text-[#aa6627]" aria-hidden="true">
          <span className="h-px flex-1 bg-[#aa6627]/40" />
          Hoặc
          <span className="h-px flex-1 bg-[#aa6627]/40" />
        </div>
      )}
      <p id="source-template-title" className="m-0 text-sm font-semibold text-[#1d1813]">
        Soạn đề theo đề mẫu
      </p>
      <div className="flex flex-wrap gap-2">
        {SOURCE_TEMPLATES.map((template) => (
          <a
            key={template.ext}
            href={template.href}
            download
            data-testid={`source-template-${template.ext.slice(1)}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#aa6627]/35 bg-[#fbf7ee] px-3.5 py-1.5 text-xs font-semibold text-[#8c5828] hover:bg-[#efe8d9] focus:outline focus:outline-2 focus:outline-[#aa6627]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Mẫu {template.label} ({template.ext})
          </a>
        ))}
      </div>
    </section>
  );
}
