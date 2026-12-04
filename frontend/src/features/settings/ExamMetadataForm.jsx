import { useEffect, useState, useSyncExternalStore } from 'react';
import { METADATA_FIELDS, changedFields, hasLegacyDuration } from './examMetadata.js';
import { createMetadataController } from './metadataController.js';
import { useAuthStore } from '../auth/authStore.js';

export default function ExamMetadataForm({ client, accountId, sessionVersion }) {
  const [controller] = useState(() => createMetadataController({ client, isCurrent: () => {
    const auth = useAuthStore.getState();
    return auth.status === 'authenticated' && auth.user?.id === accountId && auth.sessionVersion === sessionVersion;
  } }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useEffect(() => { void controller.load(); return () => controller.cancel(); }, [controller]);
  const busy = state.phase !== 'ready';
  const dirty = state.baseline && Object.keys(changedFields(state.draft, state.baseline, state.editedFields).patch).length > 0;
  const legacyDuration = hasLegacyDuration(state.baseline);
  return (
    <section aria-labelledby="settings-metadata-heading" className="mb-6 rounded-2xl border border-line bg-surface p-8 shadow-paper">
      <h2 id="settings-metadata-heading" className="text-2xl font-bold text-strong">Mặc định cho đề mới</h2>
      <p id="settings-metadata-hint" className="mt-2 text-sm text-muted">Thông tin lưu trên tài khoản, dùng khi nhập đề mới. Không thay đổi các lượt đã có; dùng lại đề sẽ giữ thông tin nguồn. Có thể để trống từng trường.</p>
      {state.phase === 'loading' && <p role="status" className="mt-4 text-sm text-muted">Đang tải thông tin đề mặc định…</p>}
      <form id="settings-exam-metadata" onSubmit={(event) => { event.preventDefault(); void controller.save(); }} aria-describedby="settings-metadata-hint" className="mt-5">
        <fieldset disabled={busy} className="grid grid-cols-2 gap-x-6 gap-y-5">
          <legend className="sr-only">Thông tin đề mặc định</legend>
          {METADATA_FIELDS.map(({ key, label, type = 'text', ...attributes }) => (
            <div key={key} className="min-w-0">
              <label htmlFor={`metadata-${key}`} className="block text-sm font-semibold text-strong">{label}</label>
              <input {...attributes} id={`metadata-${key}`} name={key} type={type} step={type === 'number' ? 1 : undefined}
                value={state.draft[key]} onChange={(event) => controller.edit(key, event.target.value)}
                aria-invalid={Boolean(state.errors[key])} aria-describedby={[
                  key === 'exam_date' ? 'metadata-exam_date-hint' : '',
                  key === 'duration_minutes' && legacyDuration ? 'metadata-duration-legacy' : '',
                  state.errors[key] ? `metadata-${key}-error` : '',
                ].filter(Boolean).join(' ') || undefined}
                className="mt-2 block w-full min-w-0 rounded-lg border border-control-border bg-surface px-3 py-2 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight disabled:bg-rail" />
              {key === 'exam_date' && <p id="metadata-exam_date-hint" className="mt-1 text-sm text-muted">{state.draft.exam_date
                ? `Ngày đã chọn: ${state.draft.exam_date.split('-').reverse().join('/')} (ngày/tháng/năm).`
                : 'Chưa chọn ngày.'}</p>}
              {state.errors[key] && <p id={`metadata-${key}-error`} className="mt-1 text-sm text-danger">{state.errors[key]}</p>}
              {key === 'duration_minutes' && legacyDuration && <div id="metadata-duration-legacy" className="mt-1 text-sm text-danger">
                <p>Thời lượng cũ vượt giới hạn an toàn. Ô trống không có nghĩa là đã xóa; giá trị trên server được giữ khi bạn chỉ sửa trường khác. Nhập lại từ 1 đến 9007199254740991 phút hoặc chọn xóa.</p>
                <button type="button" className="underline" onClick={() => controller.edit(key, '')}>Xóa thời lượng cũ khi lưu</button>
              </div>}
            </div>
          ))}
        </fieldset>
        {state.message && <p role={state.failed ? 'alert' : 'status'} className={`mt-4 text-sm ${state.failed ? 'text-danger' : 'text-ink'}`}>{state.message}</p>}
        <div className="mt-5 flex justify-end gap-3">
          {['error', 'uncertain'].includes(state.phase) && <button type="button" onClick={() => void controller.load()} className="rounded-lg border border-control-border px-4 py-2 text-sm font-semibold text-highlight">{state.phase === 'uncertain' ? 'Đọc lại dữ liệu server' : 'Thử tải lại'}</button>}
          <button type="submit" disabled={busy || !dirty} className="rounded-lg border border-accent-border bg-accent px-4 py-2 text-sm font-semibold text-ink shadow-soft disabled:cursor-not-allowed disabled:opacity-50">{state.phase === 'saving' ? 'Đang lưu…' : 'Lưu thông tin đề mặc định'}</button>
        </div>
      </form>
    </section>
  );
}
