import { Check, FileCheck2, RefreshCw } from 'lucide-react';

const TRUST_GUARANTEES = [
  {
    tone: 'sage',
    title: '100% qua tay giáo viên',
    detail: 'Không tự động phát hành câu chưa kiểm duyệt',
  },
  {
    tone: 'cobalt',
    title: 'Nghiệm kiểm chứng rõ ràng',
    detail: 'Đáp án đồng bộ chính xác theo từng mã đề',
  },
  {
    tone: 'ochre',
    title: 'Trọn gói PDF và OMR A4',
    detail: 'In ấn và chấm phiếu trả lời ngay trên hệ thống',
  },
];

export default function S00FeatureBento() {
  return (
    <section
      id="s00-features"
      className="s00-band s00-band--cream s00-seam-c-out"
      aria-labelledby="s00-bento-heading"
    >
      <div className="s00-container">
        <header className="s00-section-header s00-section-header--left">
          <p className="s00-eyebrow">Giá trị cốt lõi</p>
          <h2 id="s00-bento-heading" className="s00-heading">
            Thiết kế riêng cho <em>độ chuẩn xác</em> của đề thi Toán
          </h2>
          <p className="s00-lead">
            Mỗi công đoạn từ phân tích đề gốc, đổi tham số đẳng cấu đến kiểm duyệt và đóng gói in ấn đều được tối ưu cho giáo viên Toán.
          </p>
        </header>

        <div className="s00-sculptural-features">
          {/* 1. Asymmetric Spread: Organic Linen Shape + 3D Sphere Nucleus + Open Typography */}
          <article className="s00-feat-spread" data-feature-item="">
            <div className="s00-organic-stage" aria-hidden="true">
              <div className="s00-organic-blob">
                <div className="s00-orbit-ring" />
                <div className="s00-angle-plane s00-angle-plane--orig">
                  <span className="s00-art-label">Tham số gốc</span>
                  <div className="s00-art-pills">
                    <span>a = 2</span>
                    <span>b = −7</span>
                    <span>c = 3</span>
                  </div>
                  <div className="s00-art-eq">2x² − 7x + 3 = 0</div>
                </div>

                <div className="s00-sphere-nucleus">
                  <span className="s00-sphere-gloss" />
                  <span className="s00-sphere-label">Đẳng cấu</span>
                </div>

                <div className="s00-angle-plane s00-angle-plane--var">
                  <span className="s00-art-label s00-art-label--cobalt">Mã 102</span>
                  <div className="s00-art-pills s00-art-pills--cobalt">
                    <span>a&apos; = 3</span>
                    <span>b&apos; = −10</span>
                    <span>c&apos; = 3</span>
                  </div>
                  <div className="s00-art-eq s00-art-eq--cobalt">3x² − 10x + 3 = 0</div>
                </div>
              </div>
            </div>

            <div className="s00-feat-editorial">
              <span className="s00-bento-kicker s00-bento-kicker--cobalt">Đẳng cấu toán học</span>
              <h3 className="s00-feat-title">Giữ chuẩn độ khó &amp; nghiệm đẹp</h3>
              <p className="s00-feat-desc">
                Biến đổi hệ số a, b, c có ràng buộc để bảo toàn dạng bài, số bước biến đổi và ra nghiệm nguyên hoặc phân số gọn đẹp như đề gốc.
              </p>
            </div>
          </article>

          {/* 2 + 3. Asymmetric Mid-Spread: Circular Medallion (LaTeX) + Z-Slips & Progress Ring (Review) */}
          <div className="s00-feat-mid-row">
            <article className="s00-feat-medallion-col" data-feature-item="">
              <div className="s00-medallion" aria-hidden="true">
                <svg viewBox="0 0 280 280" className="s00-medallion-ticks">
                  <circle cx="140" cy="140" r="134" fill="none" stroke="rgba(175,142,104,0.34)" strokeWidth="1" />
                  <circle
                    cx="140"
                    cy="140"
                    r="126"
                    fill="none"
                    stroke="rgba(48,76,157,0.32)"
                    strokeWidth="1.2"
                    strokeDasharray="2 7"
                  />
                </svg>
                <div className="s00-medallion-core">
                  <div className="s00-medallion-expr">
                    <code>\frac&#123;3x - 1&#125;&#123;x - 1&#125;</code>
                    <div className="s00-art-frac-row">
                      <span className="s00-art-prefix">y =</span>
                      <span className="s00-art-frac">
                        <b>3x − 1</b>
                        <i />
                        <b>x − 1</b>
                      </span>
                    </div>
                  </div>
                  <div className="s00-medallion-divider" />
                  <div className="s00-medallion-expr">
                    <code>\log_2(x - 1) = 3</code>
                    <div className="s00-art-rendered">
                      log<sub className="s00-art-sub">2</sub>(x − 1) = 3
                    </div>
                  </div>
                </div>
              </div>

              <div className="s00-feat-editorial">
                <span className="s00-bento-kicker">Hiển thị vector</span>
                <h3 className="s00-feat-title">Công thức LaTeX sắc nét</h3>
                <p className="s00-feat-desc">
                  Phân thức, lũy thừa, logarit và căn thức được biên dịch rõ nét trên web lẫn tệp PDF ở mọi mức phóng to.
                </p>
              </div>
            </article>

            <article className="s00-feat-zstack-col" data-feature-item="">
              <div className="s00-zstack-stage" aria-hidden="true">
                <div className="s00-zstrip s00-zstrip--back">
                  <span>Câu 3 — Mã 101</span>
                  <span className="s00-zbadge s00-zbadge--sage">Đã duyệt</span>
                </div>

                <div className="s00-zstrip s00-zstrip--front">
                  <div className="s00-art-review-head">
                    <span>Câu 4 — Mã 101</span>
                    <span className="s00-art-review-badge">Chờ duyệt</span>
                  </div>
                  <div className="s00-zstrip-eq">log₂(x − 3) = 4</div>
                  <div className="s00-art-review-actions">
                    <span className="s00-art-btn s00-art-btn--sage">
                      <Check size={12} strokeWidth={2.5} />
                      Duyệt câu
                    </span>
                    <span className="s00-art-btn s00-art-btn--cobalt">
                      <RefreshCw size={12} strokeWidth={2.2} />
                      Tái tạo biến thể
                    </span>
                  </div>
                </div>

                <div className="s00-zstrip-ring">
                  <svg viewBox="0 0 88 88" className="s00-radial-svg">
                    <circle cx="44" cy="44" r="35" fill="#fbf7ee" stroke="#efe8d9" strokeWidth="7" />
                    <circle
                      cx="44"
                      cy="44"
                      r="35"
                      fill="none"
                      stroke="#2f5d46"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray="172 220"
                      transform="rotate(-90 44 44)"
                    />
                  </svg>
                  <span className="s00-radial-pct">78%</span>
                </div>
              </div>

              <div className="s00-feat-editorial">
                <span className="s00-bento-kicker s00-bento-kicker--sage">Quyền kiểm soát chủ động</span>
                <h3 className="s00-feat-title">Kiểm duyệt &amp; đổi từng câu</h3>
                <p className="s00-feat-desc">
                  Duyệt nhanh từng câu khi đề đang sinh song song. Nếu một biến thể chưa hợp ý, tạo lại ngay câu đó mà không làm lại cả bộ đề.
                </p>
              </div>
            </article>
          </div>

          {/* 4. Sculpted Pill-Arch Folio with Protruding 3D A4 + OMR Sheets */}
          <article className="s00-feat-folio" data-feature-item="">
            <div className="s00-feat-editorial s00-folio-copy">
              <span className="s00-bento-kicker s00-bento-kicker--sage">Xuất bản &amp; Chấm tự động</span>
              <h3 className="s00-feat-title">Xuất PDF chuẩn in &amp; Phiếu OMR A4</h3>
              <p className="s00-feat-desc">
                Tải về trọn bộ PDF đề thi, đáp án chi tiết theo từng mã đề và phiếu tô trắc nghiệm OMR A4 có mốc định vị để quét chấm trực tiếp trên web.
              </p>
            </div>

            <div className="s00-folio-protrude" aria-hidden="true">
              <div className="s00-art-a4 s00-protrude-a4">
                <div className="s00-art-a4-head">
                  <FileCheck2 size={14} strokeWidth={2} />
                  <span>Đề thi 101.pdf</span>
                </div>
                <div className="s00-art-a4-lines">
                  <span />
                  <span />
                  <span className="is-short" />
                  <span />
                </div>
              </div>

              <div className="s00-art-omr-sheet s00-protrude-omr">
                <i className="s00-fiducial s00-fiducial--tl" />
                <i className="s00-fiducial s00-fiducial--tr" />
                <i className="s00-fiducial s00-fiducial--bl" />
                <i className="s00-fiducial s00-fiducial--br" />
                <span className="s00-omr-title">Phiếu OMR A4</span>
                <div className="s00-omr-grid">
                  <span><em>01</em><b /><b className="on" /><b /><b /></span>
                  <span><em>02</em><b className="on" /><b /><b /><b /></span>
                  <span><em>03</em><b /><b /><b className="on" /><b /></span>
                  <span><em>04</em><b /><b /><b /><b className="on" /></span>
                </div>
              </div>
            </div>
          </article>
        </div>

        <ul className="s00-trust-strip" aria-label="Cam kết vận hành hệ thống">
          {TRUST_GUARANTEES.map((item) => (
            <li key={item.title} className="s00-trust-item">
              <span className={`s00-trust-dot s00-trust-dot--${item.tone}`} aria-hidden="true" />
              <div className="s00-trust-copy">
                <strong className="s00-trust-title">{item.title}</strong>
                <span className="s00-trust-detail">{item.detail}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
