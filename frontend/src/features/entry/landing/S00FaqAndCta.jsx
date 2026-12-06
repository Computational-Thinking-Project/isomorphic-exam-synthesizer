import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus } from 'lucide-react';

const FAQ_ITEMS = [
  {
    id: 'faq-latex',
    num: '01',
    question: 'Công thức Toán tải lên có bị lỗi font khi sinh đề mới không?',
    answer:
      'Đề gốc PDF hoặc ảnh chụp được bóc tách sang biểu thức LaTeX chuẩn hóa và hiển thị bằng bộ dựng công thức vector. Nhờ vậy phân số, căn thức, mũ hay logarit vẫn sắc nét khi xem trên trình duyệt và khi xuất ra PDF in ấn.',
  },
  {
    id: 'faq-difficulty',
    num: '02',
    question: 'Đề sinh ra có giữ nguyên độ khó và đảm bảo nghiệm đẹp không?',
    answer:
      'Hệ thống giữ nguyên cấu trúc lập luận và cấp độ nhận thức của câu hỏi gốc, chỉ thay đổi tham số trong vùng hợp lệ để kết quả tính toán gọn đẹp và đồng bộ với bảng đáp án của từng mã đề.',
  },
  {
    id: 'faq-review',
    num: '03',
    question: 'Nếu có câu chưa ưng ý, giáo viên có đổi riêng câu đó được không?',
    answer:
      'Có. Ở bước Kiểm duyệt, giáo viên có thể xem từng câu hỏi ở từng mã đề, bấm duyệt nhanh những câu đạt chuẩn hoặc yêu cầu tái tạo riêng câu chưa ưng ý mà không ảnh hưởng đến phần đề còn lại.',
  },
  {
    id: 'faq-export',
    num: '04',
    question: 'Sau khi hoàn tất, tôi nhận được những tệp nào để in và chấm bài?',
    answer:
      'Bạn có thể tải trọn gói gồm PDF đề thi cho từng mã đề, PDF đáp án chi tiết, mã nguồn biên soạn và phiếu trả lời trắc nghiệm OMR khổ A4 tương thích trực tiếp với tính năng quét chấm bài trên web.',
  },
  {
    id: 'faq-privacy',
    num: '05',
    question: 'Dữ liệu đề thi tôi tải lên có được giữ riêng tư không?',
    answer:
      'Toàn bộ đề gốc và các phiên tạo đề nằm trong không gian làm việc gắn với tài khoản Google của bạn. Giáo viên chủ động quản lý, lưu trữ vào thư viện cá nhân hoặc xóa bỏ bất kỳ lúc nào.',
  },
];

export default function S00FaqAndCta({ authenticated = false }) {
  const [openIndex, setOpenIndex] = useState(0);
  const target = authenticated ? '/dashboard' : '/login';

  return (
    <>
      <section
        id="s00-faq"
        className="s00-band s00-band--linen s00-seam-a"
        aria-labelledby="s00-faq-heading"
      >
        <div className="s00-seam-marks" aria-hidden="true">
          <span>+</span>
          <span>+</span>
        </div>
        <div className="s00-container s00-faq-layout">
          <div className="s00-faq-intro">
            <svg viewBox="0 0 220 220" className="s00-faq-compass" aria-hidden="true">
              <circle cx="110" cy="110" r="102" fill="none" stroke="rgba(154,91,19,0.14)" strokeWidth="1" />
              <circle cx="110" cy="110" r="76" fill="none" stroke="rgba(154,91,19,0.12)" strokeWidth="1" strokeDasharray="3 5" />
              <circle cx="110" cy="110" r="44" fill="none" stroke="rgba(48,76,157,0.12)" strokeWidth="1" />
            </svg>
            <p className="s00-eyebrow">Giải đáp nhanh</p>
            <h2 id="s00-faq-heading" className="s00-heading">
              Những câu hỏi giáo viên <em>hay đặt nhất</em>
            </h2>
            <p className="s00-lead">
              Thông tin rõ ràng về phạm vi môn Toán, cách kiểm duyệt biến thể và định dạng xuất bản trước khi bạn bắt đầu phiên làm việc đầu tiên.
            </p>
            <Link to="/help" className="s00-faq-help-link">
              Xem hướng dẫn đầy đủ tại Trung tâm trợ giúp
              <ArrowRight size={15} strokeWidth={1.9} aria-hidden="true" />
            </Link>
          </div>

          <div className="s00-faq-ledger">
            {FAQ_ITEMS.map((item, index) => {
              const isOpen = openIndex === index;
              const panelId = `${item.id}-panel`;
              const buttonId = `${item.id}-button`;
              return (
                <article key={item.id} className={`s00-faq-row${isOpen ? ' is-open' : ''}`}>
                  <h3 className="s00-faq-item-heading">
                    <button
                      id={buttonId}
                      type="button"
                      className="s00-faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenIndex((prev) => (prev === index ? -1 : index))}
                    >
                      <span className="s00-faq-num" aria-hidden="true">{item.num}</span>
                      <span className="s00-faq-qtext">{item.question}</span>
                      <span className="s00-faq-icon" aria-hidden="true">
                        {isOpen ? <Minus size={16} strokeWidth={2.2} /> : <Plus size={16} strokeWidth={2.2} />}
                      </span>
                    </button>
                  </h3>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    hidden={!isOpen}
                    className="s00-faq-panel"
                  >
                    <p>{item.answer}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section
        id="s00-final-cta"
        className="s00-band s00-band--walnut s00-band--bookend s00-seam-c"
        aria-labelledby="s00-final-heading"
      >
        <div className="s00-container">
          <div className="s00-archway">
            <svg viewBox="0 0 860 320" className="s00-archway-rays" aria-hidden="true">
              <circle cx="430" cy="240" r="210" fill="none" stroke="rgba(230,173,92,0.12)" strokeWidth="1" />
              <circle cx="430" cy="240" r="154" fill="none" stroke="rgba(230,173,92,0.1)" strokeWidth="1" strokeDasharray="4 6" />
              <line x1="180" y1="240" x2="680" y2="240" stroke="rgba(230,173,92,0.12)" strokeWidth="1" />
            </svg>
            <p className="s00-eyebrow s00-eyebrow--gold">Bắt đầu ngay</p>
            <h2 id="s00-final-heading" className="s00-heading s00-heading--light s00-final-heading">
              Biến một đề gốc thành trọn bộ mã đề <em>chuẩn xác</em>
            </h2>
            <p className="s00-lead s00-lead--light s00-final-lead">
              Trải nghiệm miễn phí quy trình nhập đề, kiểm duyệt từng câu và xuất bản gói PDF cùng phiếu OMR A4 với tài khoản Google.
            </p>
            <div className="s00-final-actions">
              <Link to={target} className="s00-final-cta-btn">
                <span>{authenticated ? 'Vào không gian làm việc' : 'Bắt đầu với đề gốc'}</span>
                <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link to="/help" className="s00-final-secondary-link">
                Xem hướng dẫn sử dụng
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
