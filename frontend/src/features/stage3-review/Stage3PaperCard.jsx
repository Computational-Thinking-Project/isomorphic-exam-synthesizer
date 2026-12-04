export default function Stage3PaperCard({ source, questionNo, children, readable = true }) {
  return <section data-review-source data-review-pose="paper" data-s06-panel="source-paper" className="stage3-read-panel stage3-paper-card"
    aria-label="Câu gốc chỉ đọc">
    <header className="stage3-panel-heading" data-review-paper-content inert={readable ? undefined : ''} aria-hidden={readable ? undefined : true}>
      <h2><span>Đề gốc</span><span>Câu {questionNo ?? '—'}</span></h2>
    </header>
    <div className="stage3-panel-body" data-review-paper-content inert={readable ? undefined : ''} aria-hidden={readable ? undefined : true} tabIndex={0} key={questionNo}>
      <div className="stage3-reading-content">
        {source ? children : <p>Chưa có câu nguồn để đối chiếu.</p>}
      </div>
    </div>
  </section>;
}
