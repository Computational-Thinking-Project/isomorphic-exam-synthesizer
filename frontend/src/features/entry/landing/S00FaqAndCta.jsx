import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus } from 'lucide-react';

const FAQ_ITEMS = [
  { id: 'faq-scope', num: '01', question: 'Exam Mirror hỗ trợ loại đề nào?',
    answer: 'Exam Mirror tập trung vào câu hỏi Toán Đại số không cần hình vẽ. Bạn cần kiểm tra nội dung đề phù hợp trước khi tạo mã đề.' },
  { id: 'faq-input', num: '02', question: 'Tôi có thể nhập đề bằng cách nào?',
    answer: 'Bạn có thể nhập trực tiếp hoặc tải tệp DOCX, TeX, Markdown và PDF. Hãy kiểm tra bản đọc đề nguồn trước khi xác nhận; xem Trợ giúp để chuẩn bị tệp đúng định dạng.' },
  { id: 'faq-review', num: '03', question: 'Tôi có cần kiểm tra câu do AI tạo không?',
    answer: 'Có. Bạn cần đối chiếu câu hỏi, đáp án và lời giải, rồi duyệt kết quả trước khi chốt bộ đề.' },
  { id: 'faq-retry', num: '04', question: 'Tôi có thể tạo lại một câu không?',
    answer: 'Có. Bạn có thể yêu cầu tạo lại riêng câu ở mã đề đang chọn, rồi kiểm tra và duyệt kết quả mới.' },
];

export default function S00FaqAndCta({ authenticated = false, onLogin }) {
  const [openIndex, setOpenIndex] = useState(0);
  const target = authenticated ? '/dashboard' : '/login';

  return (
    <>
      <section
        id="s00-faq"
        className="s00-band s00-band--linen"
        aria-labelledby="s00-faq-heading"
      >
        <span className="s00-depth" aria-hidden="true" />
        <div className="s00-seam-marks" aria-hidden="true">
          <span>+</span>
          <span>+</span>
        </div>
        <div className="s00-container s00-faq-layout">
          <div className="s00-faq-intro">
            <h2 id="s00-faq-heading" className="s00-heading">
              Trước khi bắt đầu
            </h2>
            <Link to="/help" className="s00-faq-help-link">
              Xem hướng dẫn sử dụng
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
                    aria-hidden={!isOpen}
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
        <span className="s00-depth" aria-hidden="true" />
        <div className="s00-container">
          <div className="s00-finished-paper" aria-hidden="true">Mã đề 101</div>
          <div className="s00-finished-paper s00-finished-paper--right" aria-hidden="true">Mã đề 102</div>
          <div className="s00-archway">
            <h2 id="s00-final-heading" className="s00-heading s00-heading--light s00-final-heading">
              Bắt đầu với đề của bạn.
            </h2>
            <div className="s00-final-actions">
              <Link to={target} onClick={authenticated ? undefined : onLogin} className="s00-final-cta-btn">
                <span>{authenticated ? 'Vào Thư viện đề' : 'Bắt đầu tạo đề'}</span>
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
