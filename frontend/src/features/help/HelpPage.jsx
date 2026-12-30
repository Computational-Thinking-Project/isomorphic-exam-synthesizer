import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { ChevronDown, ShieldAlert } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';
import { limitations, questions, stages, troubleshooting } from './helpContent.js';

const sections = [
  { id: 'bat-dau', num: '01', label: 'Bắt đầu nhanh' },
  { id: 'faq', num: '02', label: 'Câu hỏi thường gặp' },
  { id: 'xu-ly-loi', num: '03', label: 'Xử lý lỗi' },
  { id: 'gioi-han-ai', num: '04', label: 'Giới hạn AI' },
];
const frameClass = 'mx-auto w-full max-w-[1160px] px-4 sm:px-8';

function EditorialMirrorCompass() {
  const ticks = Array.from({ length: 24 }, (_, idx) => {
    const angle = (idx * 15 * Math.PI) / 180;
    const inner = idx % 3 === 0 ? 79 : 83;
    const outer = 88;
    return {
      x1: (110 + inner * Math.cos(angle)).toFixed(1),
      y1: (110 + inner * Math.sin(angle)).toFixed(1),
      x2: (110 + outer * Math.cos(angle)).toFixed(1),
      y2: (110 + outer * Math.sin(angle)).toFixed(1),
      major: idx % 3 === 0,
    };
  });

  const nodes = [
    { num: '01', cx: 110, cy: 22 },
    { num: '02', cx: 198, cy: 110 },
    { num: '03', cx: 110, cy: 198 },
    { num: '04', cx: 22, cy: 110 },
  ];

  return (
    <div className="ws-compass-plate hidden md:block" aria-hidden="true">
      <svg viewBox="0 0 220 220" className="mx-auto h-[212px] w-[212px]">
        <defs>
          <linearGradient id="help-compass-axis" x1="42" y1="178" x2="178" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--atelier-ochre)" stopOpacity="0.3" />
            <stop offset="50%" stopColor="var(--atelier-ochre)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--atelier-action-primary)" stopOpacity="0.6" />
          </linearGradient>
        </defs>

        {/* Outer calibration ring & ruler ticks */}
        <circle cx="110" cy="110" r="88" stroke="var(--atelier-ochre)" strokeOpacity="0.28" strokeWidth="1" fill="none" />
        <circle cx="110" cy="110" r="64" stroke="var(--atelier-structural)" strokeOpacity="0.2" strokeWidth="1" strokeDasharray="3 4" fill="var(--atelier-paper)" />
        <circle cx="110" cy="110" r="36" stroke="var(--atelier-ochre)" strokeOpacity="0.32" strokeWidth="1" fill="var(--atelier-canvas-band)" fillOpacity="0.55" />

        {ticks.map((tick, idx) => (
          <line
            key={idx}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke="var(--atelier-ochre)"
            strokeOpacity={tick.major ? '0.62' : '0.26'}
            strokeWidth={tick.major ? '1.3' : '0.8'}
          />
        ))}

        {/* Diagonal Isomorphic Mirror Axis */}
        <line x1="46" y1="174" x2="174" y2="46" stroke="url(#help-compass-axis)" strokeWidth="1.6" />
        <line x1="68" y1="68" x2="152" y2="152" stroke="var(--atelier-structural)" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="2 3" />

        {/* Reflected twin geometric sheets across the mirror axis */}
        <rect
          x="73"
          y="88"
          width="24"
          height="32"
          rx="4"
          fill="var(--atelier-paper)"
          stroke="var(--atelier-structural)"
          strokeWidth="1.4"
          transform="rotate(-12 85 104)"
        />
        <rect
          x="123"
          y="100"
          width="24"
          height="32"
          rx="4"
          fill="var(--atelier-structural)"
          fillOpacity="0.92"
          stroke="var(--atelier-gold-on-dark)"
          strokeWidth="1.2"
          transform="rotate(12 135 116)"
        />
        <circle cx="110" cy="110" r="6.5" fill="var(--atelier-ochre)" stroke="var(--atelier-paper)" strokeWidth="2" />

        {/* 4 Orbital Chapter Nodes */}
        {nodes.map(({ num, cx, cy }) => (
          <g key={num}>
            <circle cx={cx} cy={cy} r="13" fill="var(--atelier-paper)" stroke="var(--atelier-ochre)" strokeOpacity="0.55" strokeWidth="1.2" />
            <text
              x={cx}
              y={cy + 3.5}
              textAnchor="middle"
              fill="var(--atelier-structural)"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {num}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function HelpPage({ insideShell = false }) {
  const { hash } = useLocation();
  const navigationType = useNavigationType();
  const headingRef = useRef(null);

  useEffect(() => {
    if (!hash) {
      if (navigationType !== 'POP') {
        window.scrollTo?.(0, 0);
        headingRef.current?.focus({ preventScroll: true });
      }
      return;
    }

    const id = hash.slice(1);
    if (id === 'help-main' || sections.some((section) => section.id === id)) {
      const target = document.getElementById(id);
      target?.scrollIntoView();
      target?.focus({ preventScroll: true });
    }
  }, [hash, navigationType]);

  return (
    <div className={`paper-ui atelier-canvas atelier-canvas--sunlit overflow-x-clip${insideShell ? ' min-h-full' : ' min-h-screen'}`}>
      <a
        href="#help-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-[12px] focus:bg-[var(--atelier-paper)] focus:p-3 focus:font-semibold focus:text-[var(--atelier-action-primary)]"
      >
        Chuyển đến nội dung chính
      </a>

      {!insideShell && (
        <header className="sticky top-0 z-40 border-b border-[var(--atelier-seam-strong)] bg-[var(--atelier-structural)] text-[var(--atelier-paper)] shadow-[0_2px_10px_rgba(29,24,19,0.16)]">
          <div className="flex min-h-[72px] w-full flex-wrap items-center justify-between gap-3 px-4 py-3 sm:min-h-[76px] sm:px-6 sm:py-3.5 lg:px-10">
            <Link to="/" aria-label="Về Trang chủ" className="rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atelier-gold-on-dark)]">
              <BrandLogo size="sm" variant="light" className="!w-28 sm:!w-44" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center rounded-[12px] border border-[rgba(230,173,92,0.6)] bg-[rgba(255,255,255,0.1)] px-4 py-2 text-sm font-semibold text-[var(--atelier-paper)] hover:bg-[var(--atelier-paper)] hover:text-[var(--atelier-ink-strong)]"
            >
              Đăng nhập
            </Link>
          </div>
        </header>
      )}

      {/* Bespoke Editorial Field Manual Hero (replaces legacy raster illustration) */}
      <div className="atelier-band atelier-band--linen border-t-0 py-9 sm:py-12">
        <div className={`${frameClass} grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_248px] lg:gap-12`}>
          <div className="space-y-3">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-4xl font-extrabold leading-[1.08] tracking-tight text-[var(--atelier-ink-strong)] focus:outline-none sm:text-[48px]"
            >
              Trợ giúp
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--atelier-ink-muted)] sm:text-lg">
              Hướng dẫn tạo bộ đề Toán qua 4 bước, xuất PDF và chấm phiếu trắc nghiệm.
            </p>
          </div>

          <EditorialMirrorCompass />
        </div>
      </div>

      <main id="help-main" tabIndex={-1} className={`${frameClass} scroll-mt-4 py-10 pb-16 focus:outline-none`}>
        <div className="grid items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">
          {/* Left Sticky Bookplate Index (strictly 4 anchor links matching #bat-dau, #faq, #xu-ly-loi, #gioi-han-ai) */}
          <nav
            aria-labelledby="help-toc"
            className="atelier-sheet overflow-hidden rounded-[18px] border-t-[4px] border-t-[var(--atelier-ochre)] p-5 lg:sticky lg:top-24"
          >
            <h2 id="help-toc" className="pb-3 text-xl font-extrabold text-[var(--atelier-ink-strong)]">
              Mục lục
            </h2>
            <ul className="divide-y divide-[var(--atelier-seam)] border-t border-[var(--atelier-seam)]">
              {sections.map(({ id, num, label }) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="group flex items-center gap-3 rounded-[12px] px-1 py-2.5 text-sm font-semibold text-[var(--atelier-ink-emphasis)] transition-colors hover:text-[var(--atelier-ink-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-action-primary)]"
                  >
                    <span aria-hidden="true" className="font-mono text-xs font-bold text-[var(--atelier-ochre)]">
                      {num}
                    </span>
                    <span className="underline-offset-4 group-hover:underline">{label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Right Editorial Flow */}
          <div className="min-w-0 space-y-14">
            {/* 01: Open Editorial Magazine Sequence with Oversized Cropped Numerals (NO card spam) */}
            <section aria-labelledby="bat-dau">
              <div className="mb-6">
                <h2 id="bat-dau" tabIndex={-1} className="scroll-mt-6 text-2xl font-extrabold tracking-tight text-[var(--atelier-ink-strong)] sm:text-[32px]">
                  Bắt đầu nhanh
                </h2>
              </div>

              <div
                aria-label="Tóm tắt quy trình 4 bước"
                className="atelier-sheet mb-8 flex flex-wrap items-center gap-2 rounded-[18px] p-3.5 text-xs font-semibold text-[var(--atelier-structural)]"
              >
                <span className="rounded-full bg-[var(--atelier-canvas-band)] px-3 py-1">01 Nhập đề gốc</span>
                <span aria-hidden="true" className="text-[var(--atelier-ochre)]">→</span>
                <span className="rounded-full bg-[var(--atelier-canvas-band)] px-3 py-1">02 Cấu hình &amp; tạo mã</span>
                <span aria-hidden="true" className="text-[var(--atelier-ochre)]">→</span>
                <span className="rounded-full bg-[var(--atelier-canvas-band)] px-3 py-1">03 Kiểm duyệt</span>
                <span aria-hidden="true" className="text-[var(--atelier-ochre)]">→</span>
                <span className="rounded-full bg-[var(--atelier-structural)] px-3 py-1 text-[var(--atelier-paper)]">04 Rà soát &amp; xuất PDF</span>
              </div>

              <ol className="relative border-l border-[var(--atelier-seam-medium)] pl-5 sm:pl-8">
                {stages.map(({ title, description }, index) => {
                  const isSteppedIn = index % 2 === 1;
                  return (
                    <li
                      key={title}
                      className={`ws-editorial-step relative grid grid-cols-1 items-end gap-5 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-8 ${
                        isSteppedIn ? 'md:pl-10 lg:pl-14' : ''
                      }`}
                    >
                      {/* Connector node along the left editorial spine */}
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-9 h-2.5 w-2.5 rounded-full border-2 border-[var(--atelier-canvas)] bg-[var(--atelier-ochre)] sm:-left-[37px]"
                      />
                      {isSteppedIn && (
                        <span
                          aria-hidden="true"
                          className="hidden md:block absolute -left-8 top-[40px] h-px w-16 bg-[var(--atelier-seam-medium)]"
                        />
                      )}

                      {/* Oversized Cropped Magazine Display Numeral + Translucent Geometric Ring */}
                      <div className="relative flex items-end" aria-hidden="true">
                        <span className="absolute -top-2 left-3 h-16 w-16 rounded-full border border-[rgba(154,91,19,0.25)] bg-[rgba(239,232,217,0.75)]" />
                        <div className="ws-numeral-crop relative z-10">
                          <span className="ws-editorial-numeral">{index + 1}</span>
                        </div>
                      </div>

                      {/* Step Editorial Copy */}
                      <div className="min-w-0 space-y-2 pb-1">
                        <h3 className="text-xl font-extrabold leading-snug text-[var(--atelier-ink-strong)] sm:text-2xl">
                          {title}
                        </h3>
                        <p className="max-w-[54ch] text-base leading-relaxed text-[var(--atelier-ink-muted)]">
                          {description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* 02: Open Hairline Editorial Ledger FAQ */}
            <section aria-labelledby="faq" className="border-t border-[var(--atelier-seam)] pt-9">
              <div className="mb-4">
                <h2 id="faq" tabIndex={-1} className="scroll-mt-6 text-2xl font-extrabold tracking-tight text-[var(--atelier-ink-strong)] sm:text-[28px]">
                  Câu hỏi thường gặp
                </h2>
              </div>

              <div className="divide-y divide-[var(--atelier-seam)] border-y border-[var(--atelier-seam)]">
                {questions.map(({ title, answer }) => (
                  <details key={title} className="group transition-colors open:bg-[var(--atelier-paper)]">
                    <summary className="flex min-h-[54px] list-none items-center justify-between gap-4 px-2 py-3.5 text-base font-bold text-[var(--atelier-ink-strong)] transition-colors hover:text-[var(--atelier-ink-emphasis)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--atelier-action-primary)] sm:px-3 [&::-webkit-details-marker]:hidden">
                      <span>{title}</span>
                      <span className="ws-medallion h-8 w-8 shrink-0">
                        <ChevronDown className="h-4 w-4 text-[var(--atelier-ochre)] transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
                      </span>
                    </summary>
                    <p className="mb-4 ml-3 border-l-2 border-[var(--atelier-ochre)] pl-4 pr-3 text-sm leading-relaxed text-[var(--atelier-ink-muted)]">
                      {answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>

            {/* 03: 2-Column Modular Diagnostic Matrix */}
            <section aria-labelledby="xu-ly-loi" className="border-t border-[var(--atelier-seam)] pt-9">
              <div className="mb-5">
                <h2 id="xu-ly-loi" tabIndex={-1} className="scroll-mt-6 text-2xl font-extrabold tracking-tight text-[var(--atelier-ink-strong)] sm:text-[28px]">
                  Xử lý lỗi
                </h2>
              </div>

              <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {troubleshooting.map(({ title, description }, index) => (
                  <li
                    key={title}
                    className={`atelier-sheet relative rounded-[18px] p-5 ${
                      index === troubleshooting.length - 1 ? 'md:col-span-2' : ''
                    }`}
                  >
                    <h3 className="text-base font-extrabold text-[var(--atelier-ink-strong)]">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--atelier-ink-muted)]">{description}</p>
                  </li>
                ))}
              </ul>
            </section>

            {/* 04: Deep Walnut Sculpted Dome Bookend for AI Limitations */}
            <section aria-labelledby="gioi-han-ai" className="ws-dome-panel overflow-hidden p-6 sm:p-9">
              <svg viewBox="0 0 180 180" className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 opacity-15" aria-hidden="true">
                <circle cx="90" cy="90" r="82" stroke="var(--atelier-gold-on-dark)" strokeWidth="1" fill="none" />
                <circle cx="90" cy="90" r="56" stroke="var(--atelier-gold-on-dark)" strokeWidth="1" strokeDasharray="4 4" fill="none" />
              </svg>

              <div className="relative z-10">
                <div className="flex items-center gap-3">
                  <span className="ws-medallion ws-medallion--walnut h-10 w-10">
                    <ShieldAlert className="h-5 w-5 text-[var(--atelier-gold-on-dark)]" aria-hidden="true" />
                  </span>
                  <h2 id="gioi-han-ai" tabIndex={-1} className="scroll-mt-6 text-2xl font-extrabold tracking-tight text-[var(--atelier-gold-on-dark)] sm:text-[28px]">
                    Giới hạn AI
                  </h2>
                </div>

                <ul className="mt-5 list-disc space-y-2.5 pl-6 text-base leading-relaxed text-[var(--atelier-paper)] opacity-90 marker:text-[var(--atelier-gold-on-dark)]">
                  {limitations.map((limit) => (
                    <li key={limit}>{limit}</li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
