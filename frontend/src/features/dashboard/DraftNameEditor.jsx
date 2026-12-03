import { useEffect, useState, useSyncExternalStore } from 'react';
import { createDraftRenameStore } from './draftRenameStore.js';

export default function DraftNameEditor({ session, onRefresh, controller }) {
  const [ownStore] = useState(() => controller ? null : createDraftRenameStore({ onSaved: onRefresh }));
  const item = controller ?? ownStore.entry(session.id);
  const { phase, submittedName, error: saveError } = useSyncExternalStore(item.subscribe, item.getSnapshot, item.getSnapshot);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(session.display_name);
  const [error, setError] = useState('');
  useEffect(() => { ownStore?.activate(); return () => ownStore?.dispose(); }, [ownStore]);

  async function save(event) {
    event.preventDefault();
    if (phase !== 'idle') return;
    const value = name.trim().normalize('NFC');
    if (!value || [...value].length > 255) {
      setError('Tên quản lý phải có từ 1 đến 255 ký tự.'); return;
    }
    setError('');
    await item.save(value);
  }
  if (!editing && phase === 'idle') return <button type="button" className="library-secondary"
    aria-label={`Đổi tên quản lý ${session.display_name}`} onClick={() => setEditing(true)}>Đổi tên</button>;
  return <form onSubmit={save} className="library-draft-name">
    <label>Tên quản lý
      <input autoFocus value={phase === 'idle' ? name : submittedName} disabled={phase !== 'idle'} onChange={(event) => setName(event.target.value)} />
    </label>
    <p>Chỉ đổi tên trong thư viện. Tiêu đề in giữ nguyên.</p>
    {(error || saveError) && <p role="alert">{error || saveError}</p>}
    {phase === 'reread' ? <button type="button" onClick={onRefresh}>Tải lại danh sách</button> : <>
      <button type="submit" disabled={phase !== 'idle'}>{phase === 'saving' ? 'Đang lưu…' : 'Lưu tên'}</button>
      <button type="button" disabled={phase !== 'idle'} onClick={() => { setEditing(false); setName(session.display_name); setError(''); }}>Hủy</button>
    </>}
  </form>;
}
