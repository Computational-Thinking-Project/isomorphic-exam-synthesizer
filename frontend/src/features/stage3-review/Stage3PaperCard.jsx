export default function Stage3PaperCard({ source, questionNo, children }) {
  return <section data-review-source data-s06-panel="source-paper" className="stage3-read-panel stage3-paper-card"
    aria-label="Câu gốc chỉ đọc">
    <header className="stage3-panel-heading">
      <h2><span>Đề gốc</span><span>Câu {questionNo ?? '—'}</span></h2>
    </header>
    <div className="stage3-panel-body" tabIndex={0} key={questionNo}>
      <div className="stage3-reading-content">
        {source ? children : <p>Chưa có câu nguồn để đối chiếu.</p>}
      </div>
    </div>
  </section>;
}
