import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';

const PROCESS_STATIONS = [
  {
    step: '01',
    tier: 'high',
    title: 'Nhập đề gốc',
    description: 'Tải tệp hoặc nhập nội dung, kiểm tra bản đọc rồi xác nhận.',
    Sculpture: () => (
      <div className="s00-sculp s00-sculp--dogear" aria-hidden="true">
        <span className="s00-sculp-dogear-fold" />
        <span className="s00-sculp-tag s00-sculp-tag--ochre">Đề gốc</span>
        <div className="s00-sculp-eq">x² − 5x + 6 = 0</div>
        <div className="s00-sculp-lines">
          <span />
          <span className="is-short" />
        </div>
      </div>
    ),
  },
  {
    step: '02',
    tier: 'low',
    title: 'Tạo mã đề',
    description: 'Chọn số mã đề và cách tạo câu.',
    Sculpture: () => (
      <div className="s00-sculp s00-sculp--prism" aria-hidden="true">
        <span className="s00-prism-disc" />
        <div className="s00-prism-plate s00-prism-plate--3">
          <span>103</span>
        </div>
        <div className="s00-prism-plate s00-prism-plate--2">
          <span>102</span>
        </div>
        <div className="s00-prism-plate s00-prism-plate--1">
          <span className="s00-sculp-tag s00-sculp-tag--cobalt">Mã 101</span>
          <div className="s00-sculp-eq s00-sculp-eq--cobalt">x² − 7x + 12 = 0</div>
        </div>
      </div>
    ),
  },
  {
    step: '03',
    tier: 'high',
    title: 'Kiểm duyệt',
    description: 'Đối chiếu câu gốc, câu mới và lời giải; duyệt hoặc tạo lại từng câu.',
    Sculpture: () => (
      <div className="s00-sculp s00-sculp--ring" aria-hidden="true">
        <svg viewBox="0 0 172 172" className="s00-ring-svg">
          <circle cx="86" cy="86" r="76" fill="none" stroke="rgba(230,173,92,0.22)" strokeWidth="6" />
          <path
            d="M 86 10 A 76 76 0 1 1 28 135"
            fill="none"
            stroke="#5e9378"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M 21 124 A 76 76 0 0 1 68 12"
            fill="none"
            stroke="#e6ad5c"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />
        </svg>
        <div className="s00-ring-core">
          <span className="s00-ring-chip s00-ring-chip--sage">
            <Check size={11} strokeWidth={2.6} />
            Duyệt câu 1
          </span>
          <span className="s00-ring-chip s00-ring-chip--cobalt">
            <RefreshCw size={10} strokeWidth={2.3} />
            Đổi câu 2
          </span>
        </div>
      </div>
    ),
  },
  {
    step: '04',
    tier: 'low',
    title: 'Xuất bộ đề',
    description: 'Tải đề, đáp án và lời giải; thêm phiếu trả lời khi cần.',
    Sculpture: () => (
      <div className="s00-sculp s00-sculp--folio" aria-hidden="true">
        <div className="s00-folio-folder">
          <span className="s00-folio-tab">PDF A4</span>
          <div className="s00-folio-page">
            <span className="s00-folio-bar" />
            <span className="s00-folio-bar is-short" />
            <span className="s00-folio-bar is-tiny" />
          </div>
        </div>
        <div className="s00-folio-loupe">
          <span className="s00-folio-omr-title">OMR</span>
          <div className="s00-folio-dots">
            <span />
            <span className="on" />
            <span />
            <span />
            <span className="on" />
            <span />
            <span />
            <span className="on" />
          </div>
        </div>
      </div>
    ),
  },
];

export default function S00ProcessShowcase() {
  const [hoveredStep, setHoveredStep] = useState(null);

  return (
    <section
      id="s00-process"
      className="s00-band s00-band--walnut s00-seam-c"
      aria-labelledby="s00-process-heading"
    >
      <span className="s00-depth" aria-hidden="true" />
      <div className="s00-container">
        <div className="s00-process-top">
          <header className="s00-section-header s00-section-header--left s00-section-header--dark">
            <h2 id="s00-process-heading" className="s00-heading s00-heading--light">
              Từ đề gốc đến bộ đề<br />sẵn sàng sử dụng.
            </h2>
          </header>


        </div>

        <div className="s00-trajectory-stage">
          <svg
            viewBox="0 0 1200 320"
            className="s00-trajectory-svg"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {/* Subtle architectural compass arc in background */}
            <circle cx="600" cy="180" r="245" fill="none" stroke="rgba(230,173,92,0.08)" strokeWidth="1" />
            <circle cx="600" cy="180" r="175" fill="none" stroke="rgba(230,173,92,0.06)" strokeWidth="1" strokeDasharray="3 6" />

            {/* Base drafting wave path */}
            <path
              d="M 140 120 C 290 120, 310 210, 450 210 C 590 210, 610 110, 750 110 C 890 110, 910 205, 1060 205"
              className="s00-bp-rail"
              fill="none"
            />
            <path
              d="M 140 120 C 290 120, 310 210, 450 210 C 590 210, 610 110, 750 110 C 890 110, 910 205, 1060 205"
              className={`s00-bp-flow${hoveredStep ? ' is-lit' : ''}`}
              fill="none"
            />

            {/* Review feedback arc from 03 back to 02 */}
            <path
              d="M 744 96 C 690 24, 510 24, 456 190"
              className={`s00-bp-loop${hoveredStep === '03' || hoveredStep === '02' ? ' is-lit' : ''}`}
            />
            <polygon points="452,197 464,191 455,183" className="s00-bp-arrow" />
            <text x="600" y="34" textAnchor="middle" className="s00-bp-label">
              Tạo lại từng câu
            </text>

            {/* Staggered node rings */}
            {[
              { cx: 140, cy: 120 },
              { cx: 450, cy: 210 },
              { cx: 750, cy: 110 },
              { cx: 1060, cy: 205 },
            ].map((pt) => (
              <g key={`${pt.cx}-${pt.cy}`}>
                <circle cx={pt.cx} cy={pt.cy} r="13" className="s00-bp-node-ring" />
                <circle cx={pt.cx} cy={pt.cy} r="5" className="s00-bp-node-core" />
              </g>
            ))}
          </svg>

          <ol className="s00-process-staggered" aria-label="Chi tiết quy trình bốn bước">
            {PROCESS_STATIONS.map((station) => {
              const Sculpture = station.Sculpture;
              const isHighlighted = hoveredStep === station.step;
              return (
                <li
                  key={station.step}
                  className={`s00-stagger-node s00-stagger-node--${station.tier}${isHighlighted ? ' is-highlighted' : ''}`}
                  onMouseEnter={() => setHoveredStep(station.step)}
                  onMouseLeave={() => setHoveredStep(null)}
                  onFocus={() => setHoveredStep(station.step)}
                  onBlur={() => setHoveredStep(null)}
                >
                  <div className="s00-stagger-sculpture">
                    <span className="s00-stagger-orbit">{station.step}</span>
                    <Sculpture />
                  </div>
                  <div className="s00-stagger-copy">
                    <h3 className="s00-station-title">{station.title}</h3>
                    <p className="s00-station-desc">{station.description}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
