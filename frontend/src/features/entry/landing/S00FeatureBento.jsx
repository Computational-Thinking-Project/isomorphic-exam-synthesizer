import { Check, RefreshCw, FileCheck2, Braces } from 'lucide-react';

export default function S00FeatureBento() {
  return (
    <section id="s00-features" className="s00-band s00-band--cream s00-seam-c-out" aria-labelledby="s00-bento-heading">
      <span className="s00-depth" aria-hidden="true" />
      <div className="s00-container">
        <div className="s00-review-layout">
          <div className="s00-review-copy" data-feature-item="">
            <h2 id="s00-bento-heading">Bạn quyết định<br />câu nào được dùng.</h2>
            <p>Xem câu gốc, câu mới và lời giải cạnh nhau. Duyệt câu phù hợp hoặc tạo lại riêng câu cần chỉnh.</p>
          </div>
          <figure className="s00-review-sample">
            <div className="s00-review-sample-head"><span>Câu 1</span><span>Mã đề 101</span></div>
            <div className="s00-review-sample-columns">
              <div>
                <h3>Câu gốc</h3>
                <p>Giải phương trình</p>
                <p className="s00-example-equation">x² − 5x + 6 = 0</p>
                <p className="s00-review-solution">Lời giải<br />(x − 2)(x − 3) = 0<br />x = 2 hoặc x = 3</p>
              </div>
              <div>
                <h3>Câu mới</h3>
                <p>Giải phương trình</p>
                <p className="s00-example-equation">x² − 7x + 12 = 0</p>
                <p className="s00-review-solution">Lời giải<br />(x − 3)(x − 4) = 0<br />x = 3 hoặc x = 4</p>
              </div>
            </div>
            <div className="s00-review-sample-actions" aria-hidden="true">
              <span><Check size={16} /> Duyệt câu</span>
              <span><RefreshCw size={15} /> Tạo lại</span>
            </div>
            <figcaption>Minh họa bước kiểm duyệt. Các thao tác được thực hiện trong bộ đề của bạn.</figcaption>
          </figure>
        </div>
        <div className="s00-review-benefits">
          <article data-feature-item=""><Braces size={24} aria-hidden="true" /><div><h3>Công thức dễ đọc</h3><p>Xem rõ biểu thức, đáp án và lời giải khi đối chiếu.</p></div></article>
          <article data-feature-item=""><FileCheck2 size={24} aria-hidden="true" /><div><h3>Bộ đề để sử dụng</h3><p>Xuất đề, đáp án và lời giải; thêm phiếu trả lời khi cần.</p></div></article>
        </div>
      </div>
    </section>
  );
}
