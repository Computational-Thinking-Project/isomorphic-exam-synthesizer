import { isSignOutPending } from '../auth/authStore.js';
import { renameDraft } from '../../services/sessions.js';

// Owned by the account-scoped Dashboard, not by a searchable/paginated card.
// A read begun before a write settled cannot reconcile that write's outcome.
export function createDraftRenameStore({ write = renameDraft, onSaved = () => {} } = {}) {
  const entries = new Map();
  let revision = 0;
  let disposed = false;
  let generation = 0;
  function entry(id) {
    if (entries.has(id)) return entries.get(id);
    let state = { phase: 'idle', submittedName: '', error: '' };
    let nameVersion = 0;
    let settledAt = Infinity;
    let controller = null;
    const listeners = new Set();
    const update = (next) => { state = next; listeners.forEach((listener) => listener()); };
    const item = {
      getSnapshot: () => state,
      subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
      async save(name) {
        if (disposed || isSignOutPending() || state.phase !== 'idle') return;
        controller = new AbortController();
        const operationGeneration = generation;
        revision += 1;
        update({ phase: 'saving', submittedName: name, error: '' });
        try {
          await write(id, name, { signal: controller.signal });
          if (disposed || operationGeneration !== generation) return;
          settledAt = ++revision;
          update({ ...state, phase: 'reread' });
          onSaved();
        } catch {
          if (disposed || operationGeneration !== generation) return;
          settledAt = ++revision;
          update({ ...state, phase: 'reread', error: 'Chưa xác nhận được kết quả đổi tên. Hãy tải lại danh sách trước khi sửa tiếp.' });
        }
      },
      reconcile(readRevision) {
        if (state.phase === 'reread' && readRevision >= settledAt) {
          update({ phase: 'idle', submittedName: '', error: '', nameVersion: ++nameVersion });
        }
      },
      cancel() {
        controller?.abort();
        if (state.phase === 'saving') {
          settledAt = ++revision;
          update({ ...state, phase: 'reread', error: 'Chưa xác nhận được kết quả đổi tên. Hãy tải lại danh sách trước khi sửa tiếp.' });
        }
      },
      dispose() {
        item.cancel();
        listeners.clear();
      },
    };
    entries.set(id, item);
    return item;
  }
  return {
    entry,
    activate() { disposed = false; },
    beginRead: () => revision,
    reconcile(items, readRevision) {
      if (!disposed) items.forEach((item) => entries.get(item.id)?.reconcile(readRevision));
    },
    cancel() { generation += 1; entries.forEach((item) => item.cancel()); },
    dispose() { disposed = true; generation += 1; entries.forEach((item) => item.dispose()); },
  };
}
