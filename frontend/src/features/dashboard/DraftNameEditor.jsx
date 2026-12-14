import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { createDraftRenameStore } from './draftRenameStore.js';
import { countExamTitleChars, MAX_EXAM_TITLE_LENGTH, validateExamTitle } from '../../utils/examTitle.js';

export default function DraftNameEditor({ session, onRefresh, controller, children, editing: externalEditing, onEditingChange }) {
  const [ownStore] = useState(() => controller ? null : createDraftRenameStore({ onSaved: onRefresh }));
  const item = controller ?? ownStore.entry(session.id);
  const { phase, submittedName, error: saveError, nameVersion = 0 } = useSyncExternalStore(item.subscribe, item.getSnapshot, item.getSnapshot);
  const [localEditing, setLocalEditing] = useState(false);
  const editing = externalEditing ?? localEditing;
  const setEditing = onEditingChange ?? setLocalEditing;
  const [nameDraft, setNameDraft] = useState({ value: session.display_name, baseline: session.display_name, nameVersion });
  const name = nameDraft.baseline === session.display_name && nameDraft.nameVersion === nameVersion
    ? nameDraft.value : session.display_name;
  const setName = (value) => setNameDraft({ value, baseline: session.display_name, nameVersion });
  const [error, setError] = useState('');
  useEffect(() => { ownStore?.activate(); return () => ownStore?.dispose(); }, [ownStore]);

  async function save(event) {
    event.preventDefault();
    if (phase !== 'idle') return;
    const titleCheck = validateExamTitle(name);
    if (!titleCheck.valid) {
      setError(titleCheck.error); return;
    }
    setError('');
    await item.save(titleCheck.value);
  }

  function cancelEdit() {
    setEditing(false);
    setName(session.display_name);
    setError('');
  }

  if (!editing && phase === 'idle') {
    if (onEditingChange) return children;
    const trigger = (
      <button
        type="button"
        className="library-rename-trigger"
        aria-label={`Đổi tên quản lý ${session.display_name}`}
        title="Đổi tên quản lý"
        onClick={() => {
          setName(session.display_name);
          setError('');
          setEditing(true);
        }}
      >
        <Pencil size={15} strokeWidth={1.9} aria-hidden="true" />
      </button>
    );
    return children ? <div className="library-title-row">{children}{trigger}</div> : trigger;
  }

  return (
    <form onSubmit={save} className="library-draft-name">
      <div className="library-draft-name-row">
        <input
          type="text"
          autoFocus
          aria-label="Tên quản lý"
          value={phase === 'idle' ? name : submittedName}
          disabled={phase !== 'idle'}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && phase === 'idle') {
              event.preventDefault();
              cancelEdit();
            }
          }}
        />
        {phase === 'reread' ? (
          <button type="button" className="library-draft-reread" onClick={onRefresh}>
            Tải lại danh sách
          </button>
        ) : (
          <>
            <button
              type="submit"
              className="library-draft-save"
              disabled={phase !== 'idle'}
              aria-label="Lưu tên quản lý"
              title="Lưu tên"
            >
              <Check size={15} strokeWidth={2.2} aria-hidden="true" />
              <span className="sr-only">{phase === 'saving' ? 'Đang lưu…' : 'Lưu tên'}</span>
            </button>
            <button
              type="button"
              className="library-draft-cancel"
              disabled={phase !== 'idle'}
              aria-label="Hủy sửa tên quản lý"
              title="Hủy"
              onClick={cancelEdit}
            >
              <X size={15} strokeWidth={2} aria-hidden="true" />
              <span className="sr-only">Hủy</span>
            </button>
          </>
        )}
      </div>
      <div className="library-draft-meta">
        {(error || saveError) ? <p role="alert" className="library-draft-error">{error || saveError}</p> : <span />}
        <span className={`library-draft-counter${countExamTitleChars(phase === 'idle' ? name : submittedName) > MAX_EXAM_TITLE_LENGTH ? ' is-over' : ''}`}>
          {countExamTitleChars(phase === 'idle' ? name : submittedName)}/{MAX_EXAM_TITLE_LENGTH}
        </span>
      </div>
    </form>
  );
}
