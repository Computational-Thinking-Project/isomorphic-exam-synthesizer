import { useEffect, useRef } from 'react';

export default function S05ProgressDetails({ summary, config, onClose }) {
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current, opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    document.body.style.overflow = 'hidden';
    titleRef.current?.focus();
    return () => {
      dialog.close?.();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected !== false) opener?.focus?.();
    };
  }, []);
  const keyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    if (event.key !== 'Tab') return;
    const elements = [...dialogRef.current.querySelectorAll('button, [tabindex="0"]')];
    const first = elements[0], last = elements[elements.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) {
      event.preventDefault(); last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  const count = value => value == null ? '—' : value;
  return <dialog ref={dialogRef} className="s05-details" aria-labelledby="s05-details-title" aria-modal="true"
    onKeyDown={keyDown} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header><h2 id="s05-details-title" ref={titleRef} tabIndex={-1}>Chi tiết tiến độ</h2>
      <button type="button" aria-label="Đóng chi tiết tiến độ" onClick={onClose}>×</button></header>
    <div className="s05-details-reader" tabIndex={0}>
      {!summary.hasData && <p>Chưa có dữ liệu tiến độ.</p>}
      <p><strong>{count(summary.completed)} / {count(summary.total)}</strong> câu đã nhận
        {summary.percent != null && <span> ({summary.percent}%)</span>}</p>
      {summary.percent != null && <progress aria-label="Tiến độ tổng thể" value={summary.percent} max="100" />}
      {summary.rows.length > 0 ? <table><caption>Tiến độ từng mã đề</caption>
        <thead><tr><th>Mã đề</th><th>Đã hoàn tất</th><th>Trạng thái</th></tr></thead>
        <tbody>{summary.rows.map(row => <tr key={row.code}><th scope="row">Mã {row.code}</th>
          <td>{row.doneIsLowerBound && 'Ít nhất '}{count(row.done)}/{count(row.target)}</td><td>{row.missing ? 'Cần thử lại' : row.done == null ? 'Chưa có dữ liệu' : row.doneIsLowerBound ? 'Chưa đủ dữ liệu từng mã' : row.target && row.done === row.target ? 'Đã hoàn tất' : row.done ? 'Đang xử lý' : 'Chờ lượt'}</td></tr>)}</tbody>
      </table> : <p>Chưa có dữ liệu tiến độ từng mã</p>}
      {config && <section aria-label="Thông tin lần sinh"><h3>Thông tin lần sinh</h3><p>Cấu hình đã dùng cho bộ đề hiện tại / Chỉ đọc</p>
        <dl><div><dt>Số mã đề</dt><dd>{count(config.n_versions ?? config.num_versions)}</dd></div>
          <div><dt>Cách tạo</dt><dd>{config.generation_mode === 'shuffle_only' ? 'Chỉ xáo trộn' : 'Sinh đề tương tự'}</dd></div>
          <div><dt>Xáo trộn câu hỏi</dt><dd>{config.ordering_preferences?.shuffle_questions ? 'Bật' : 'Tắt'}</dd></div>
          <div><dt>Xáo trộn đáp án</dt><dd>{config.ordering_preferences?.shuffle_options ? 'Bật' : 'Tắt'}</dd></div></dl>
      </section>}
    </div>
    <footer><button type="button" onClick={onClose}>Đóng chi tiết</button></footer>
  </dialog>;
}
