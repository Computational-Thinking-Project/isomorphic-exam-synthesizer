import { useEffect, useRef, useState } from 'react';
import { listExportFiles, downloadExportFile } from '../../services/exportService.js';
import { useAuthStore } from '../auth/authStore.js';
import {
  readDefaultOutputFormat,
  SYSTEM_DEFAULT_OUTPUT_FORMAT,
} from '../settings/defaultOutputFormatPreference.js';

export default function ExportFiles({
  sessionId,
  packagingKey = null,
  isCurrent,
  checkPackage,
  listFiles = listExportFiles,
  downloadFile = downloadExportFile,
}) {
  const userId = useAuthStore((state) => state.user?.id || state.session?.user?.id);
  const [format, setFormat] = useState(
    () => readDefaultOutputFormat(userId) ?? SYSTEM_DEFAULT_OUTPUT_FORMAT,
  );
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const request = useRef(null);

  useEffect(() => {
    const abort = new AbortController();
    request.current = abort;
    setBusy(null);
    setFiles([]);
    setError('');
    setLoading(true);
    listFiles(sessionId, format, { packagingKey, signal: abort.signal })
      .then((items) => { if (!abort.signal.aborted && isCurrent()) setFiles(items); })
      .catch((cause) => {
        if (abort.signal.aborted || !isCurrent()) return;
        setError('Không tải được danh sách tài liệu. Vui lòng thử lại.');
        if (packagingKey && cause?.response?.status === 404) void checkPackage?.();
      })
      .finally(() => { if (!abort.signal.aborted && isCurrent()) setLoading(false); });
    return () => abort.abort();
  }, [sessionId, packagingKey, format, isCurrent, checkPackage, listFiles, reload]);

  async function download(filename) {
    const abort = request.current;
    const current = () => abort && !abort.signal.aborted && isCurrent();
    if (!current()) return;
    setBusy(filename);
    setError('');
    try {
      const blob = await downloadFile(sessionId, format, filename, {
        packagingKey,
        signal: abort.signal,
      });
      if (!current()) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      if (current()) {
        setError('Không tải được tài liệu. Vui lòng thử lại.');
        if (packagingKey && cause?.response?.status === 404) void checkPackage?.();
      }
    } finally {
      if (current()) setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm font-semibold text-[#1d1813]">
        Định dạng tài liệu
        <select
          value={format}
          disabled={busy !== null}
          onChange={(event) => setFormat(event.target.value)}
          className="ml-3 rounded-xl border border-[#3d291a]/20 bg-[#fffdf8] px-3 py-2 text-sm text-[#1d1813] focus:border-[#304c9d] focus:outline-none focus:ring-2 focus:ring-[#304c9d]/20 disabled:opacity-50"
        >
          <option value="pdf">PDF</option>
          <option value="tex">LaTeX (.tex)</option>
          <option value="md">Markdown (.md)</option>
        </select>
      </label>
      {loading && <p role="status" className="text-sm text-[#5b5145]">Đang tải danh sách tài liệu…</p>}
      {error && (
        <div role="alert" className="text-sm text-[#a32b32]">
          {error}{' '}
          <button
            type="button"
            onClick={() => setReload((value) => value + 1)}
            className="font-semibold text-[#304c9d] underline"
          >
            Thử lại
          </button>
        </div>
      )}
      {!loading && !error && files.length === 0 && (
        <p className="text-sm text-[#5b5145]">Chưa có tài liệu ở định dạng này.</p>
      )}
      <ul className="space-y-2">
        {files.map((file) => (
          <li key={file.filename}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void download(file.filename)}
              className="min-h-[44px] rounded-full bg-[#304c9d] px-4 py-2 text-sm font-semibold text-[#fbf7ee] hover:bg-[#243a7a] disabled:opacity-50 transition-colors"
            >
              {busy === file.filename ? 'Đang tải…' : `Tải ${file.filename}`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
