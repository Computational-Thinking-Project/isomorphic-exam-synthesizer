import { changedFields, emptyDraft, readMetadata, toDraft } from './examMetadata.js';

// Keep uncertain writes separate from failed reads: refetch must preserve the draft.
export function createMetadataController({ client, isCurrent = () => true }) {
  let state = { phase: 'loading', baseline: null, draft: emptyDraft(), editedFields: [], errors: {}, message: '', failed: false };
  let generation = 0, abort, uncertainPatch = null;
  const listeners = new Set();
  const publish = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };
  const current = (id) => id === generation && isCurrent();
  const begin = () => { abort?.abort(); abort = new AbortController(); return ++generation; };
  return {
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getSnapshot: () => state,
    cancel() { generation++; abort?.abort(); },
    edit(key, value) {
      if (state.phase !== 'ready' || !Object.hasOwn(state.draft, key) || !isCurrent()) return;
      publish({ draft: { ...state.draft, [key]: value }, editedFields: [...new Set([...state.editedFields, key])], errors: {}, message: '', failed: false });
    },
    async load() {
      if (!isCurrent() || state.phase === 'saving') return;
      const recovering = uncertainPatch !== null;
      const draft = state.draft;
      const id = begin();
      publish({ phase: 'loading', message: '', failed: false });
      try {
        const baseline = readMetadata(await client.load({ signal: abort.signal }));
        if (!current(id)) return;
        // Preserve only submitted field intent; untouched fields adopt fresh server data.
        const draftAfter = recovering ? {
          ...toDraft(baseline),
          ...Object.fromEntries(Object.keys(uncertainPatch).map((key) => [key, draft[key]])),
        } : toDraft(baseline);
        const editedFields = recovering ? Object.keys(uncertainPatch) : [];
        const difference = changedFields(draftAfter, baseline, editedFields);
        uncertainPatch = null;
        publish({ phase: 'ready', baseline, draft: draftAfter, editedFields, errors: {}, message: recovering
          ? (Object.keys(difference.patch).length ? 'Đã đọc lại dữ liệu server. Bản chỉnh sửa được giữ lại; kiểm tra trước khi lưu tiếp.' : 'Dữ liệu server đã khớp với bản chỉnh sửa.') : '' });
      } catch {
        if (current(id)) publish({ phase: recovering ? 'uncertain' : 'error', failed: true, message: 'Chưa đọc được thông tin đề mặc định. Hãy thử lại.' });
      }
    },
    async save() {
      if (state.phase !== 'ready' || !state.baseline || !isCurrent()) return;
      const { patch, errors } = changedFields(state.draft, state.baseline, state.editedFields);
      if (Object.keys(errors).length) { publish({ errors, failed: true, message: 'Kiểm tra các trường được đánh dấu.' }); return; }
      if (!Object.keys(patch).length) return;
      const id = begin();
      publish({ phase: 'saving', errors: {}, message: '', failed: false });
      try {
        const baseline = readMetadata(await client.save(patch, { signal: abort.signal }));
        if (current(id)) publish({ phase: 'ready', baseline, draft: toDraft(baseline), editedFields: [], message: 'Đã lưu thông tin đề mặc định trên tài khoản.' });
      } catch (error) {
        if (!current(id)) return;
        const status = error?.response?.status;
        // A 401 needs a read to refresh authentication without replaying the write.
        const rejected = [400, 403, 404, 409, 422, 429].includes(status);
        uncertainPatch = rejected ? null : patch;
        const fieldErrors = {};
        if (status === 422 && Array.isArray(error?.response?.data?.detail)) {
          for (const detail of error.response.data.detail) {
            const key = detail?.loc?.[1];
            if (detail?.loc?.[0] === 'body' && Object.hasOwn(state.draft, key)) fieldErrors[key] = 'Server không chấp nhận giá trị này. Hãy kiểm tra lại.';
          }
        }
        publish({ phase: rejected ? 'ready' : 'uncertain', errors: fieldErrors, failed: true, message: status === 422
          ? 'Server từ chối dữ liệu. Kiểm tra định dạng các trường rồi lưu lại.'
          : rejected ? 'Chưa lưu được thông tin đề mặc định. Bản chỉnh sửa được giữ lại.'
            : 'Chưa xác định được kết quả lưu. Đọc lại dữ liệu server trước khi lưu tiếp; bản chỉnh sửa vẫn được giữ.' });
      }
    },
  };
}
