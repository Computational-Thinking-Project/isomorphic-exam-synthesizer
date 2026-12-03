import { useEffect, useRef, useState } from 'react';
import { renameDraft } from '../../services/sessions.js';

export default function DraftNameEditor({ session, onRefresh }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(session.display_name);
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function save(event) {
    event.preventDefault();
    if (pending.current || phase !== 'idle') return;
    const value = name.trim().normalize('NFC');
    if (!value || [...value].length > 255) {
      setError('Tên quản lý phải có từ 1 đến 255 ký tự.'); return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setPhase('saving'); setError('');
    try {
      await renameDraft(session.id, value, { signal: controller.signal });
      if (!controller.signal.aborted) onRefresh();
    } catch {
      if (controller.signal.aborted) return;
      setPhase('reread');
      setError('Chưa xác nhận được kết quả đổi tên. Hãy tải lại danh sách trước khi sửa tiếp.');
    }
  }
  if (!editing) return <button type="button" className="library-secondary"
    aria-label={`Đổi tên quản lý ${session.display_name}`} onClick={() => setEditing(true)}>Đổi tên</button>;
  return <form onSubmit={save} className="library-draft-name">
    <label>Tên quản lý
      <input autoFocus value={name} disabled={phase !== 'idle'} onChange={(event) => setName(event.target.value)} />
    </label>
    <p>Chỉ đổi tên trong thư viện. Tiêu đề in giữ nguyên.</p>
    {error && <p role="alert">{error}</p>}
    {phase === 'reread' ? <button type="button" onClick={onRefresh}>Tải lại danh sách</button> : <>
      <button type="submit" disabled={phase !== 'idle'}>{phase === 'saving' ? 'Đang lưu…' : 'Lưu tên'}</button>
      <button type="button" disabled={phase !== 'idle'} onClick={() => { setEditing(false); setName(session.display_name); setError(''); }}>Hủy</button>
    </>}
  </form>;
}
