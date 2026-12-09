import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';

const PROCESS_STATIONS = [
  {
    step: '01',
    tier: 'high',
    title: 'Nhập đề gốc',
    description: 'Tải lên tệp PDF, ảnh chụp hoặc nhập trực tiếp đề Toán để hệ thống tách câu hỏi và công thức chuẩn xác.',
    Sculpture: () => (
      <div className="s00-sculp s00-sculp--dogear" aria-hidden="true">
        <span className="s00-sculp-dogear-fold" />
        <span className="s00-sculp-tag s00-sculp-tag--ochre">Đề gốc PDF</span>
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
    description: 'Sinh đồng loạt nhiều mã đề đẳng cấu 101, 102, 103 với hệ số mới mà vẫn bảo toàn độ khó.',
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
    description: 'Giáo viên rà soát từng biến thể, bấm duyệt câu đạt chuẩn hoặc yêu cầu tạo lại riêng câu chưa ưng ý.',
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
            stroke="#6280d6"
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
    title: 'Xuất bản PDF',
    description: 'Xuất trọn bộ đề thi, bảng đáp án chi tiết theo từng mã đề cùng phiếu tô tròn OMR khổ A4.',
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

export default function S00ProcessShowcase({ inView = false }) {
  const [hoveredStep, setHoveredStep] = useState(null);

  return (
    <section
      id="s00-process"
      className={`s00-band s00-band--walnut s00-seam-c${inView ? ' is-in-view' : ''}`}
      aria-labelledby="s00-process-heading"
    >
      <div className="s00-container">
        <div className="s00-process-top">
          <header className="s00-section-header s00-section-header--left s00-section-header--dark">
            <p className="s00-eyebrow s00-eyebrow--gold">Quy trình 4 bước khép kín</p>
            <h2 id="s00-process-heading" className="s00-heading s00-heading--light">
              Từ một đề gốc đến trọn bộ mã đề <em>đã kiểm duyệt</em>
            </h2>
            <p className="s00-lead s00-lead--light">
              Mọi biến thể đều đi qua bước kiểm soát trực tiếp của giáo viên trước khi đóng gói in ấn và chấm OMR.
            </p>
          </header>

          <div className="s00-blueprint-caption" aria-hidden="true">
            <span className="s00-blueprint-badge">Nhánh lặp kiểm duyệt</span>
            <span>Tạo lại riêng từng câu mà không mất đề đã duyệt</span>
          </div>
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
              Đổi lại câu chưa ưng ý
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
