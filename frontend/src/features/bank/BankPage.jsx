import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { bankError, examBankClient, optionEntries, reuseRejectedWithoutWrite } from '../../services/examBankService.js';
import { bankPath, exportPath, gradingPath } from '../../sessionPaths.js';
import { reuseDestination } from './reuseDestination.js';
import MathRenderer from '../../components/MathRenderer.jsx';
import { reuseAttemptStore } from './reuseAttemptStore.js';
import { reuseModeIntent } from './reuseModeIntent.js';

const fields = [
  ['q', 'Tìm tên, môn, khối hoặc ngày', 'search'], ['school', 'Trường', 'text'],
  ['subject', 'Môn học', 'text'], ['exam_type', 'Loại bài thi', 'text'],
  ['grade', 'Khối', 'number'], ['semester', 'Học kỳ', 'number'],
  ['academic_year', 'Năm học (YYYY-YYYY)', 'text'], ['duration_minutes', 'Thời lượng (phút)', 'number'],
  ['exam_date_from', 'Ngày thi từ', 'date'], ['exam_date_to', 'Ngày thi đến', 'date'],
  ['created_from', 'Ngày tạo từ', 'date'], ['created_to', 'Ngày tạo đến', 'date'],
];
const inputClass = 'w-full rounded-md border border-line bg-surface p-2 text-ink';
const buttonClass = 'rounded-md border border-line bg-surface px-3 py-2 text-highlight disabled:opacity-50';
const cleanTags = (values) => values.map((value) => value.trim()).filter(Boolean);
const metadataLabels = { school: 'Trường', subject: 'Môn học', exam_type: 'Loại bài thi',
  grade: 'Khối', semester: 'Học kỳ', academic_year: 'Năm học', exam_date: 'Ngày thi', duration_minutes: 'Thời lượng (phút)' };

export default function BankPage({ client = examBankClient, makeKey = () => crypto.randomUUID(), accountScope = '', storage, gradingEnabled = false }) {
  const [params] = useSearchParams();
  const bankId = params.get('bank_item_id') || '';
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ page: 1, page_size: 20 });
  const [form, setForm] = useState({});
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const pageHeading = useRef(null);
  // Do not mount a new bank's editor with the previous bank's state before effects run.
  const currentDetail = detail?.bankId === bankId && detail?.refresh === refresh ? detail.value : null;
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setList(null); setListError('');
    client.list(filters, { signal: controller.signal }).then((result) => {
      if (!active) return;
      const last = Math.max(1, Math.ceil(result.total / result.page_size));
      if (filters.page > last) setFilters((previous) => ({ ...previous, page: last }));
      else setList(result);
    }).catch((error) => { if (active) setListError(bankError(error)); });
    return () => { active = false; controller.abort(); };
  }, [client, filters, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setDetail(null); setDetailError('');
    if (bankId) client.detail(bankId, { signal: controller.signal }).then((result) => {
      if (active) setDetail({ bankId, refresh, value: result });
    }).catch((error) => { if (active) setDetailError(bankError(error)); });
    return () => { active = false; controller.abort(); };
  }, [bankId, client, refresh]);
  function select(id) {
    navigate(bankPath(id));
    if (!id) pageHeading.current?.focus();
  }
  return <main className="paper-ui bg-canvas px-4 py-6 text-ink sm:px-8">
    <div className="mx-auto max-w-[1160px] space-y-5 [overflow-wrap:anywhere]">
      <h1 ref={pageHeading} tabIndex={-1} className="text-3xl font-bold">Ngân hàng đề</h1>
      <p>Đề gốc và các mã đã lưu theo từng lượt. Tên trùng nhau được phân biệt bằng ngày, metadata và định danh.</p>
      <form className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => {
        event.preventDefault(); setFilters({ ...form, tags: cleanTags(form.tags ?? []), page: 1, page_size: 20 });
      }}>
        {fields.map(([key, label, type]) => <label key={key}>{label}<input className={inputClass}
          type={type} value={form[key] ?? ''} min={type === 'number' ? 1 : undefined}
          max={key === 'grade' ? 12 : key === 'semester' ? 2 : undefined}
          onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}
        <TagFields label="Tags lọc" values={form.tags ?? []} onChange={(tags) => setForm({ ...form, tags })} />
        <label>Chế độ sinh<select className={inputClass} value={form.generation_mode ?? ''}
          onChange={(event) => setForm({ ...form, generation_mode: event.target.value })}>
          <option value="">Tất cả</option><option value="ai_generation">Sinh bằng AI</option>
          <option value="shuffle_only">Chỉ hoán vị</option></select></label>
        <div className="flex flex-wrap items-end gap-2"><button className={buttonClass}>Áp dụng bộ lọc</button>
          <button type="button" className={buttonClass} onClick={() => {
            setForm({}); setFilters({ page: 1, page_size: 20 });
          }}>Xóa bộ lọc</button></div>
      </form>
      {listError && <p role="alert">{listError} <button className={buttonClass} onClick={() => setRefresh((v) => v + 1)}>Tải lại</button></p>}
      {!list && !listError && <p role="status">Đang tải Ngân hàng đề…</p>}
      {list && <section aria-label="Các bộ đề" className="rounded-xl border border-line bg-surface p-4 space-y-3">
        {list.items.length === 0 && <p role="status">Không có bộ đề phù hợp.</p>}
        {list.items.map((item) => <article key={item.bank_item_id} className="border-b border-line py-3 break-words">
          <button className="text-left font-bold text-highlight underline" onClick={() => select(item.bank_item_id)}>{item.display_name}</button>
          <p>{item.created_at} · {item.version_count} mã · {item.metadata.subject ?? 'Chưa có môn học'} · {item.tags.join(', ')}</p>
          <p className="text-xs">ID: {item.bank_item_id}</p>
        </article>)}
        <nav aria-label="Phân trang Ngân hàng đề" className="flex flex-wrap items-center gap-3">
          <button className={buttonClass} disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Trang trước</button>
          <span>Trang {list.page} / {Math.max(1, Math.ceil(list.total / list.page_size))} · {list.total} bộ</span>
          <button className={buttonClass} disabled={filters.page * list.page_size >= list.total} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Trang sau</button>
        </nav>
      </section>}
      {bankId && <section aria-label="Chi tiết bộ đề" className="rounded-xl border border-line bg-surface p-5 space-y-4">
        <button className={buttonClass} onClick={() => select('')}>Đóng chi tiết</button>
        {detailError && <p role="alert">{detailError} <button className={buttonClass} onClick={() => setRefresh((v) => v + 1)}>Tải lại chi tiết</button></p>}
        {!currentDetail && !detailError && <p role="status">Đang tải bộ đề…</p>}
        {currentDetail && <BankDetail key={bankId} detail={currentDetail} client={client} makeKey={makeKey} navigate={navigate}
          accountScope={accountScope} storage={storage} gradingEnabled={gradingEnabled} reload={() => setRefresh((v) => v + 1)} />}
      </section>}
    </div>
  </main>;
}

function BankDetail({ detail, client, makeKey, navigate, reload, accountScope, storage, gradingEnabled }) {
  const [name, setName] = useState(detail.display_name);
  const [tags, setTags] = useState(detail.tags);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const alive = useRef(true);
  const heading = useRef(null);
  const inFlight = useRef(false);
  const request = useRef(null);
  const [attemptStore] = useState(() => reuseAttemptStore(accountScope, detail.bank_item_id, storage));
  const [savedAttempt] = useState(() => {
    try { return { attempt: attemptStore.read(), error: false }; }
    catch { return { attempt: null, error: true }; }
  });
  const reuseAttempt = useRef(savedAttempt.attempt);
  const [source, setSource] = useState(savedAttempt.attempt?.body.source_version_id ?? 'original');
  const [mode, setMode] = useState(savedAttempt.attempt?.body.generation_mode ?? 'ai_generation');
  useEffect(() => {
    alive.current = true;
    heading.current?.focus();
    return () => { alive.current = false; request.current?.abort(); };
  }, []);
  async function act(task) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    request.current = new AbortController();
    try { await task(request.current.signal); }
    catch (cause) { if (alive.current) setError(bankError(cause)); }
    finally { inFlight.current = false; if (alive.current) setBusy(false); }
  }
  const chosen = source === 'original' ? detail.original : detail.versions.find((v) => v.version_id === source);
  const rounds = new Map();
  for (const version of detail.versions) {
    if (!rounds.has(version.session_id)) rounds.set(version.session_id, []);
    rounds.get(version.session_id).push(version.public_version_code);
  }
  return <>
    <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold break-words">{detail.display_name}</h2>
    <p className="break-words">ID: {detail.bank_item_id} · {detail.created_at}</p>
    <dl className="grid grid-cols-2 gap-2">{Object.entries(detail.metadata).map(([key, value]) =>
      <div key={key} className="break-words"><dt>{metadataLabels[key] ?? key}</dt><dd>{value ?? 'Chưa có thông tin'}</dd></div>)}</dl>
    <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); if (uncertain) return;
      act(async (signal) => {
        const patch = {};
        if (name !== detail.display_name) patch.display_name = name;
        const updatedTags = cleanTags(tags);
        if (JSON.stringify(updatedTags) !== JSON.stringify(detail.tags)) patch.tags = updatedTags;
        if (Object.keys(patch).length === 0) return;
        try { await client.patch(detail.bank_item_id, patch, { signal }); }
        catch (cause) { if (alive.current) setUncertain(true); throw cause; }
        if (alive.current) reload();
      });
    }}>
      <label className="flex-1">Tên quản lý<input className={inputClass} required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} disabled={busy || uncertain} /></label>
      <TagFields label="Tags bộ đề" values={tags} onChange={setTags} disabled={busy || uncertain} />
      <button className={buttonClass} disabled={busy || uncertain}>Lưu tên/tag</button>
    </form>
    {uncertain && <p role="alert">Cần tải lại để xác minh tên/tag đã lưu trước khi sửa tiếp. <button className={buttonClass} onClick={reload}>Đọc lại bộ đề</button></p>}
    <h3 className="text-xl font-bold">Các lượt đã lưu</h3>
    {[...rounds].map(([sessionId, codes], index) => <section key={sessionId} className="space-y-2 rounded-lg border border-line p-3">
      <h4 className="font-bold">Lượt tạo đề {index + 1}</h4>
      <p className="text-sm">Lượt {sessionId}</p>
      <p>Mã đề {codes.join(', ')}</p>
      <div className="flex flex-wrap gap-4">
        <Link className="text-highlight underline" to={exportPath(sessionId)}>Xuất đề</Link>
        {gradingEnabled && <Link className="text-highlight underline" to={gradingPath(sessionId)}>Chấm bài</Link>}
      </div>
    </section>)}
    <label>Nguồn xem và tái sử dụng<select className={inputClass} disabled={busy || !!reuseAttempt.current}
      value={source} onChange={(e) => setSource(e.target.value)}>
      <option value="original">Đề gốc</option>{detail.versions.map((v) =>
        <option key={v.version_id} value={v.version_id}>Mã {v.public_version_code} · lượt {v.session_id}</option>)}
      {source !== 'original' && !chosen && <option value={source}>Nguồn của yêu cầu đang kiểm tra · {source}</option>}
    </select></label>
    <div className="space-y-3 border border-line p-3 [&_.katex-display]:overflow-x-auto" aria-label="Nội dung nguồn">
      {chosen?.questions.map((q) => <article key={q.question_no} className="whitespace-pre-wrap break-words">
        <h4 className="font-bold">Câu {q.question_no}</h4><MathRenderer content={q.content} />
        {optionEntries(q.options).map(([key, value]) => <div key={key}>{key}. <MathRenderer inline content={value} /></div>)}
        <p>Đáp án: {q.correct_key ?? 'Chưa có'}</p><div>Lời giải: <MathRenderer content={q.solution_md ?? 'Chưa có lời giải'} /></div>
      </article>)}
    </div>
    <label>Chế độ lượt mới<select className={inputClass} value={mode} disabled={busy || !!reuseAttempt.current} onChange={(e) => setMode(e.target.value)}>
      <option value="ai_generation">Sinh bằng AI</option><option value="shuffle_only">Chỉ hoán vị</option>
    </select></label>
    {savedAttempt.error && <p role="alert">Không đọc được yêu cầu tái sử dụng đề đã lưu. Hãy kiểm tra Thư viện đề trước khi tiếp tục; chưa gửi yêu cầu mới.</p>}
    <button className={buttonClass} disabled={busy || (!chosen && !reuseAttempt.current) || savedAttempt.error} onClick={() => act(async (signal) => {
      // Keep this key and body after an uncertain outcome. Explicit retry replays the same receipt.
      reuseAttempt.current ??= { key: makeKey(), sourceSessionId: chosen.session_id, body: {
        source_type: source === 'original' ? 'original' : 'version',
        ...(source === 'original' ? {} : { source_version_id: source }), generation_mode: mode,
      } };
      const attempt = reuseAttempt.current;
      attemptStore.write(attempt);
      let result;
      try {
        result = await client.reuse(detail.bank_item_id, attempt.body, attempt.key,
          { signal, sourceSessionId: attempt.sourceSessionId });
      } catch (cause) {
        if (alive.current && reuseRejectedWithoutWrite(cause)) {
          attemptStore.clear(); reuseAttempt.current = null;
        }
        throw cause;
      }
      if (alive.current) {
        const destination = reuseDestination(result);
        // Persist before clearing the receipt key. If storage fails, replay the same
        // request later rather than navigating with a potentially paid AI default.
        reuseModeIntent(accountScope, result.session_id, storage).write(attempt.body.generation_mode);
        attemptStore.clear();
        navigate(destination);
      }
    })}>{busy ? 'Đang xử lý…' : reuseAttempt.current ? 'Kiểm tra lại cùng yêu cầu tái sử dụng đề' : 'Tạo lượt mới từ nguồn đã chọn'}</button>
    {reuseAttempt.current && <div><p>Giữ nguyên yêu cầu khi kiểm tra lại để tránh tạo lượt trùng. Nguồn: {reuseAttempt.current.body.source_type === 'original' ? 'đề gốc' : reuseAttempt.current.body.source_version_id}; chế độ: {reuseAttempt.current.body.generation_mode === 'ai_generation' ? 'sinh bằng AI' : 'chỉ hoán vị'}. Yêu cầu được giữ khi tải lại trong tab này. Nếu mở tab khác, hãy kiểm tra Dashboard trước khi tạo lượt mới.</p>
      <button className={buttonClass} disabled={busy} onClick={reload}>Đọc lại bộ đề để xác minh</button></div>}
    {error && <p role="alert">{error}</p>}
  </>;
}

function TagFields({ label, values, onChange, disabled = false }) {
  return <fieldset className="min-w-0 flex-1 space-y-2" disabled={disabled}>
    <legend>{label}</legend>
    {values.map((value, index) => <div key={index} className="flex gap-2">
      <label className="min-w-0 flex-1">Tag {index + 1}<input className={inputClass}
        aria-label={`${label} ${index + 1}`} value={value} onChange={(event) =>
          onChange(values.map((item, i) => i === index ? event.target.value : item))} /></label>
      <button type="button" className={buttonClass} aria-label={`Xóa ${label} ${index + 1}`}
        onClick={() => onChange(values.filter((_, i) => i !== index))}>Xóa</button>
    </div>)}
    <button type="button" className={buttonClass} onClick={() => onChange([...values, ''])}>Thêm {label.toLowerCase()}</button>
  </fieldset>;
}
