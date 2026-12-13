export default function S00PainPoints() {
  return (
    <section id="s00-pain-points" className="s00-band s00-band--linen" aria-labelledby="s00-pain-heading">
      <span className="s00-depth" aria-hidden="true" />
      <div className="s00-container s00-example-layout">
        <div className="s00-example-intro">
          <h2 id="s00-pain-heading">Cùng dạng bài,<br />thay số liệu.</h2>
          <p>Đối chiếu một câu gốc và một câu tương tự để thấy phần thay đổi.</p>
        </div>
        <div className="s00-example">
          <div className="s00-example-pair">
            <article className="s00-example-paper">
              <h3>Đề gốc</h3>
              <p className="s00-example-equation" aria-label="x bình phương trừ 5 x cộng 6 bằng 0">x² − <strong>5</strong>x + <strong>6</strong> = 0</p>
              <p>Nghiệm 2 và 3</p>
            </article>
            <article className="s00-example-paper s00-example-paper--new">
              <h3>Câu tương tự</h3>
              <p className="s00-example-equation" aria-label="x bình phương trừ 7 x cộng 12 bằng 0">x² − <strong>7</strong>x + <strong>12</strong> = 0</p>
              <p>Nghiệm 3 và 4</p>
            </article>
          </div>
          <p className="s00-example-note">Ví dụ minh họa. Bạn cần kiểm tra câu hỏi, đáp án và lời giải trước khi sử dụng.</p>
        </div>
      </div>
    </section>
  );
}
