import { useState } from 'react';

const PAIN_POINTS = [
  {
    index: '01',
    tag: 'Lộ đáp án',
    title: 'Đảo thứ tự câu vẫn dễ nhìn chéo đề nhau',
    description:
      'Trộn thứ tự câu hoặc đảo A, B, C, D vẫn giữ nguyên toàn bộ số liệu và đáp số, chỉ cần liếc số là có thể chép kết quả.',
  },
  {
    index: '02',
    tag: 'Sai nháp tay',
    title: 'Tự sửa số liệu mất hàng giờ, dễ sót đáp án',
    description:
      'Chỉ cần đổi một hệ số theo cảm tính là phương trình ra nghiệm lẻ hoặc lệch bảng đáp án, buộc giáo viên phải giải nháp lại từng câu.',
  },
  {
    index: '03',
    tag: 'Lệch ca thi',
    title: 'Độ khó giữa các lớp dễ bị chênh lệch',
    description:
      'Khi viết đề mới hoàn toàn cho ca thi bù hoặc lớp khác, mức độ vận dụng thường bị nặng hoặc nhẹ hơn đề gốc ngoài ý muốn.',
  },
];

export default function S00PainPoints() {
  const [activeIndex, setActiveIndex] = useState(0);

  return (
    <section
      id="s00-pain-points"
      className="s00-band s00-band--linen s00-seam-a"
      aria-labelledby="s00-pain-heading"
    >
      <div className="s00-seam-marks" aria-hidden="true">
        <span>+</span>
        <span>+</span>
      </div>

      <div className="s00-container s00-pain-layout">
        <div className="s00-pain-manifesto">
          <header className="s00-section-header s00-section-header--left">
            <p className="s00-eyebrow">Bài toán thực tế</p>
            <h2 id="s00-pain-heading" className="s00-heading">
              Trộn câu cũ thì dễ nhìn bài, <em>đổi số tay</em> lại dễ lệch đề
            </h2>
            <p className="s00-lead">
              Giáo viên cần nhiều mã đề thực sự khác số liệu cho từng dãy bàn hoặc ca thi, nhưng vẫn giữ nguyên bản chất dạng bài và bảng đáp án chuẩn xác.
            </p>
          </header>

          <ol className="s00-pain-spine" aria-label="Ba vấn đề khi làm đề thủ công">
            {PAIN_POINTS.map((item, idx) => {
              const isActive = activeIndex === idx;
              return (
                <li key={item.index} className={`s00-pain-spine-item${isActive ? ' is-active' : ''}`}>
                  <button
                    type="button"
                    aria-pressed={isActive}
                    className="s00-pain-trigger"
                    onClick={() => setActiveIndex(idx)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                  >
                    <span className="s00-pain-stamp" aria-hidden="true">{item.index}</span>
                    <span className="s00-pain-item-body">
                      <span className="s00-pain-item-head">
                        <h3 className="s00-pain-item-title">{item.title}</h3>
                        <span className="s00-pain-pill">{item.tag}</span>
                      </span>
                      <span className="s00-pain-item-desc">{item.description}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="s00-pain-collage" aria-hidden="true">
          <div className="s00-collage-aura" />

          {/* Artifact 01: Overlapping rotated exam slips + brass rivet */}
          <div
            className={`s00-artifact s00-artifact--slips${activeIndex === 0 ? ' is-active' : ''}`}
            onClick={() => setActiveIndex(0)}
          >
            <span className="s00-brass-rivet" />
            <div className="s00-slip s00-slip--left">
              <span className="s00-slip-code">Đề A (Gốc)</span>
              <strong className="s00-slip-eq">x² − 5x + 6 = 0</strong>
              <span className="s00-slip-ans">B. &#123;2; 3&#125;</span>
            </div>
            <div className="s00-slip s00-slip--right">
              <span className="s00-slip-code">Đề B (Đảo câu)</span>
              <strong className="s00-slip-eq">x² − 5x + 6 = 0</strong>
              <span className="s00-slip-ans">D. &#123;2; 3&#125;</span>
            </div>
            <svg viewBox="0 0 280 76" className="s00-slip-arc">
              <circle cx="64" cy="14" r="3.5" fill="#9a5b13" />
              <path
                d="M 64 14 C 96 62, 184 62, 214 18"
                fill="none"
                stroke="#9a5b13"
                strokeWidth="1.9"
                strokeDasharray="4 3"
              />
              <polygon points="219,12 208,17 216,23" fill="#9a5b13" />
              <rect x="92" y="42" width="96" height="22" rx="11" fill="#fbf7ee" stroke="#9a5b13" strokeWidth="1.25" />
              <text x="140" y="56.5" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#8c5828">
                Đảo B → D
              </text>
            </svg>
          </div>

          {/* Artifact 02: Circular 3D brass-beveled magnifying loupe */}
          <div
            className={`s00-artifact s00-artifact--loupe${activeIndex === 1 ? ' is-active' : ''}`}
            onClick={() => setActiveIndex(1)}
          >
            <div className="s00-loupe-ring">
              <div className="s00-loupe-glass">
                <span className="s00-loupe-tag">Nháp tay</span>
                <svg viewBox="0 0 180 68" className="s00-loupe-svg">
                  <text x="16" y="34" fontSize="16" fontWeight="700" fill="#48443b">2x² −</text>
                  <text x="64" y="34" fontSize="16" fontWeight="700" fill="#9a5b13">7</text>
                  <text x="74" y="34" fontSize="16" fontWeight="700" fill="#48443b">x + 4 = 0</text>
                  <line x1="61" y1="29" x2="75" y2="29" stroke="#9a5b13" strokeWidth="2.2" />
                  <text x="68" y="16" textAnchor="middle" fontSize="12" fontWeight="800" fill="#9a5b13">5?</text>
                  <rect x="40" y="45" width="100" height="20" rx="10" fill="rgba(154,91,19,0.14)" />
                  <text x="90" y="59" textAnchor="middle" fontSize="11" fontWeight="700" fill="#8c5828">
                    Nghiệm lẻ 17/13
                  </text>
                </svg>
              </div>
            </div>
          </div>

          {/* Artifact 03: Isometric 3D Balance Beam with 3D Cylindrical Stacks */}
          <div
            className={`s00-artifact s00-artifact--cylinders${activeIndex === 2 ? ' is-active' : ''}`}
            onClick={() => setActiveIndex(2)}
          >
            <svg viewBox="0 0 300 186" className="s00-cylinders-svg">
              <defs>
                <linearGradient id="s00-cyl-sage" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0%" stopColor="#4c7d65" />
                  <stop offset="48%" stopColor="#2f5d46" />
                  <stop offset="100%" stopColor="#1e3d2e" />
                </linearGradient>
                <linearGradient id="s00-cyl-ochre" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0%" stopColor="#c78336" />
                  <stop offset="48%" stopColor="#9a5b13" />
                  <stop offset="100%" stopColor="#6c3c09" />
                </linearGradient>
              </defs>

              {/* Soft shadow plane */}
              <ellipse cx="150" cy="172" rx="112" ry="10" fill="rgba(61,41,26,0.12)" />

              {/* Brass fulcrum base */}
              <polygon points="150,126 124,168 176,168" fill="#8c5828" />
              <circle cx="150" cy="126" r="6" fill="#fbf7ee" stroke="#8c5828" strokeWidth="2.5" />

              {/* Tilted balance beam */}
              <g transform="rotate(8 150 126)">
                <rect x="40" y="121" width="220" height="8" rx="4" fill="#3d291a" />

                {/* Left 3D Cylinder: Ca 1 (balanced weight) */}
                <g transform="translate(56, 70)">
                  <path d="M 0 12 L 0 42 A 28 9 0 0 0 56 42 L 56 12 Z" fill="url(#s00-cyl-sage)" />
                  <ellipse cx="28" cy="12" rx="28" ry="9" fill="#5e9378" />
                  <text x="28" y="-2" textAnchor="middle" fontSize="11" fontWeight="700" fill="#2f5d46">
                    Ca 1
                  </text>
                </g>

                {/* Right 3D Cylinder: Ca 2 (heavier / taller cylinder tipping beam) */}
                <g transform="translate(188, 32)">
                  <path d="M 0 12 L 0 80 A 28 9 0 0 0 56 80 L 56 12 Z" fill="url(#s00-cyl-ochre)" />
                  <ellipse cx="28" cy="12" rx="28" ry="9" fill="#d99a4e" />
                  <text x="28" y="-2" textAnchor="middle" fontSize="11" fontWeight="700" fill="#8c5828">
                    Ca 2
                  </text>
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
