import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { bankError, examBankClient, optionEntries, reuseRejectedWithoutWrite } from '../../services/examBankService.js';
import { bankPath, exportPath, gradingPath } from '../../sessionPaths.js';
import { reuseDestination } from './reuseDestination.js';
import MathRenderer from '../../components/MathRenderer.jsx';
import { reuseAttemptStore } from './reuseAttemptStore.js';
import { reuseModeIntent } from './reuseModeIntent.js';

const fields = [
  ['q', 'Tìm tên, môn, khối hoặc ngày', 'search'], ['school', 'Trường', 'text'],
  ['exam_type', 'Loại bài thi', 'text'],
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

export default function BankPage({ client = examBankClient, makeKey = () => crypto.randomUUID(), accountScope = '', storage,
  gradingEnabled = false, exportEnabled = true }) {
  const { bankItemId } = useParams();
  const signingOut = useAuthStore((state) => state.signOutStatus === 'pending');
  const [params] = useSearchParams();
  if (bankItemId) return <BankDetailPage key={bankItemId}
    {...{ bankId: bankItemId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled }} />;
  if (signingOut && params.has('bank_item_id')) return null;
  if (params.has('bank_item_id')) return <Navigate to={bankPath(params.get('bank_item_id'))} replace />;
  return <BankList client={client} />;
}

function BankList({ client }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const filterKey = JSON.stringify({
    ...Object.fromEntries(fields.filter(([key]) => params.has(key)).map(([key]) => [key, params.get(key)])),
    generation_mode: params.get('generation_mode') || '',
    tags: params.getAll('tags'),
  });
  const applied = useMemo(() => JSON.parse(filterKey), [filterKey]);
  const page = Math.max(1, Math.min(1000000, Number.parseInt(params.get('page'), 10) || 1));
  const filters = useMemo(() => ({ ...applied, page, page_size: 20 }), [applied, page]);
  function setFilters(next) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (key === 'page_size' || !value || (key === 'page' && value === 1)) continue;
      if (Array.isArray(value)) value.forEach((part) => search.append(key, part));
      else search.set(key, value);
    }
    setParams(search);
  }
  const [list, setList] = useState(null);
  const [listError, setListError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setList(null); setListError('');
    client.list(filters, { signal: controller.signal }).then((result) => {
      if (!active) return;
      const last = Math.max(1, Math.ceil(result.total / result.page_size));
      if (filters.page > last) setParams((previous) => {
        const next = new URLSearchParams(previous);
        next.set('page', last);
        return next;
      }, { replace: true });
      else setList(result);
    }).catch((error) => { if (active) setListError(bankError(error)); });
    return () => { active = false; controller.abort(); };
  }, [client, filters, refresh, setParams]);
  return <main className="paper-ui bg-canvas px-4 py-6 text-ink sm:px-8">
    <div className="mx-auto max-w-[1160px] space-y-5 [overflow-wrap:anywhere]">
      <h1 className="text-3xl font-bold">Ngân hàng đề</h1>
      <BankFiltersForm key={filterKey} applied={applied} setFilters={setFilters} onClear={() => {
        setFilters({ page: 1 });
        setRefresh((value) => value + 1);
      }} />
      {listError && <p role="alert">{listError} <button className={buttonClass} onClick={() => setRefresh((v) => v + 1)}>Tải lại</button></p>}
      {!list && !listError && <p role="status">Đang tải Ngân hàng đề…</p>}
      {list && <section aria-label="Các bộ đề" className="rounded-xl border border-line bg-surface p-4 space-y-3">
        {list.items.length === 0 && <p role="status">{params.size ? 'Không có bộ đề phù hợp.' : 'Chưa có bộ đề đã phê duyệt.'}
          {!params.size && <> <Link to="/dashboard" className="text-highlight underline">Về Tổng quan</Link></>}</p>}
        {list.items.map((item) => <article key={item.bank_item_id} className="border-b border-line py-3 break-words">
          <button className="text-left font-bold text-highlight underline" onClick={() =>
            navigate(bankPath(item.bank_item_id), { state: { bankSearch: params.toString() } })}>{item.display_name}</button>
          <p>{new Date(item.created_at).toLocaleDateString('vi-VN')} · {item.version_count} mã đề
            {item.metadata.grade && ` · Khối ${item.metadata.grade}`}{item.tags.length > 0 && ` · ${item.tags.join(', ')}`}</p>
        </article>)}
        <nav aria-label="Phân trang Ngân hàng đề" className="flex flex-wrap items-center gap-3">
          <button className={buttonClass} disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Trang trước</button>
          <span>Trang {list.page} / {Math.max(1, Math.ceil(list.total / list.page_size))} · {list.total} bộ</span>
          <button className={buttonClass} disabled={filters.page * list.page_size >= list.total} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Trang sau</button>
        </nav>
      </section>}
    </div>
  </main>;
}

function BankFiltersForm({ applied, setFilters, onClear }) {
  const [form, setForm] = useState(applied);
  return <form className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => {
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
            setForm({}); onClear();
          }}>Xóa bộ lọc</button></div>
      </form>;
}

function BankDetailPage({ bankId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [read, setRead] = useState({});
  const [refresh, setRefresh] = useState(0);
  function reload() {
    setRead({});
    setRefresh((value) => value + 1);
  }
  useEffect(() => {
    const request = new AbortController();
    client.detail(bankId, { signal: request.signal }).then((detail) => {
      if (!request.signal.aborted) setRead({ detail });
    }).catch((cause) => {
      if (!request.signal.aborted) setRead({ error: bankError(cause) });
    });
    return () => request.abort();
  }, [bankId, client, refresh]);
  return <main className="mx-auto max-w-[1160px] space-y-5 px-4 py-6 text-ink sm:px-8">
    <Link className="text-highlight underline" to={{ pathname: bankPath(), search: state?.bankSearch }}>Về Ngân hàng đề</Link>
    <h1 className="text-3xl font-bold">Chi tiết bộ đề</h1>
    {read.error && <p role="alert">{read.error} <button className={buttonClass} onClick={reload}>Tải lại chi tiết</button></p>}
    {!read.detail && !read.error && <p role="status">Đang tải bộ đề…</p>}
    {read.detail && <BankDetail detail={read.detail}
      {...{ client, makeKey, navigate, accountScope, storage, gradingEnabled, exportEnabled, reload }}
      bankSearch={state?.bankSearch} />}
  </main>;
}

function BankDetail({ detail, client, makeKey, navigate, reload, accountScope, storage, gradingEnabled, exportEnabled, bankSearch }) {
  const [name, setName] = useState(detail.display_name);
  const [tags, setTags] = useState(detail.tags);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signingOut = useAuthStore((state) => state.signOutStatus === 'pending');
  const [reuseNeedsRead, setReuseNeedsRead] = useState(false);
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
  const [viewSource, setViewSource] = useState('original');
  const [mode, setMode] = useState(savedAttempt.attempt?.body.generation_mode ?? 'ai_generation');
  useEffect(() => {
    alive.current = true;
    heading.current?.focus();
    return () => { alive.current = false; request.current?.controller.abort(); };
  }, []);
  useEffect(() => registerBeforeSignOut(() => {
    const active = request.current;
    if (!active) return;
    active.controller.abort();
    request.current = null;
    inFlight.current = false;
    setBusy(false);
    if (active.kind === 'metadata') setUncertain(true);
    if (active.kind === 'reuse') setReuseNeedsRead(true);
  }), []);

  async function act(kind, task) {
    if (isSignOutPending() || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    const active = { controller, kind };
    request.current = active;
    const { signal } = controller;
    const canApply = () => alive.current && !signal.aborted && !isSignOutPending();
    try { await task(signal, canApply); }
    catch (cause) { if (canApply()) setError(bankError(cause)); }
    finally {
      if (request.current === active) {
        request.current = null;
        inFlight.current = false;
        if (alive.current) setBusy(false);
      }
    }
  }
  const chosen = source === 'original' ? detail.original : detail.versions.find((v) => v.version_id === source);
  const viewed = viewSource === 'original' ? detail.original : detail.versions.find((v) => v.version_id === viewSource);
  const rounds = detail.rounds ?? [];
  const numberBySession = new Map(rounds.map((round) => [round.session_id, round.round_number]));
  const versionOptions = detail.versions.map((version) => {
    const round = numberBySession.get(version.session_id);
    const label = `Mã đề ${version.public_version_code}`;
    return <option key={version.version_id} value={version.version_id}>
      {round == null ? label : `${label} · Lượt ${round}`}
    </option>;
  });
  return <>
    <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold break-words">{detail.display_name}</h2>
    <p>{new Date(detail.created_at).toLocaleString('vi-VN')}</p>
    <dl className="grid grid-cols-2 gap-2">{Object.entries(detail.metadata).map(([key, value]) =>
      <div key={key} className="break-words"><dt>{metadataLabels[key] ?? key}</dt><dd>{value ?? 'Chưa có thông tin'}</dd></div>)}</dl>
    <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); if (uncertain) return;
      act('metadata', async (signal, canApply) => {
        const patch = {};
        if (name !== detail.display_name) patch.display_name = name;
        const updatedTags = cleanTags(tags);
        if (JSON.stringify(updatedTags) !== JSON.stringify(detail.tags)) patch.tags = updatedTags;
        if (Object.keys(patch).length === 0) return;
        try { await client.patch(detail.bank_item_id, patch, { signal }); }
        catch (cause) { if (canApply()) setUncertain(true); throw cause; }
        if (canApply()) reload();
      });
    }}>
      <label className="flex-1">Tên quản lý<input className={inputClass} required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} disabled={signingOut || busy || uncertain} /></label>
      <TagFields label="Tags bộ đề" values={tags} onChange={setTags} disabled={signingOut || busy || uncertain} />
      <button className={buttonClass} disabled={signingOut || busy || uncertain}>Lưu tên/tag</button>
    </form>
    {uncertain && <p role="alert">Cần tải lại để xác minh tên/tag đã lưu trước khi sửa tiếp. <button className={buttonClass} onClick={reload}>Đọc lại bộ đề</button></p>}
    <h3 className="text-xl font-bold">Các lượt đã lưu</h3>
    {rounds.map(({ session_id: sessionId, round_number: number, created_at: created, versions }) => {
      const firstVersion = detail.versions.find((version) => version.session_id === sessionId);
      return <section key={sessionId} className="space-y-2 rounded-lg border border-line p-3">
        <h4 className="font-bold">Lượt tạo đề {number}</h4>
        <time dateTime={created}>{new Date(created).toLocaleString('vi-VN')}</time>
        <p>{versions.length} mã đề · {versions.map(({ code, question_count: count }) => `${code} (${count} câu)`).join(', ')}</p>
        <div className="flex flex-wrap gap-4">
          {firstVersion ? <a className="text-highlight underline" href="#noi-dung-bo-de"
            onClick={() => setViewSource(firstVersion.version_id)}>Xem lại</a> : <span>Chưa có mã đề để xem</span>}
          {exportEnabled && <Link className="text-highlight underline" to={exportPath(sessionId)}
            state={{ bankItemId: detail.bank_item_id, bankSearch }}>Xuất tài liệu</Link>}
          {gradingEnabled && <Link className="text-highlight underline" to={gradingPath(sessionId)}
            state={{ bankItemId: detail.bank_item_id, bankSearch }}>Chấm bài</Link>}
        </div>
      </section>;
    })}
    <h3 id="noi-dung-bo-de" className="text-xl font-bold">Nội dung bộ đề</h3>
    <label>Mã đề cần xem<select className={inputClass} value={viewSource} onChange={(e) => setViewSource(e.target.value)}>
      <option value="original">Đề gốc</option>
      {versionOptions}
    </select></label>
    <label>Nguồn tái sử dụng<select className={inputClass} disabled={busy || !!reuseAttempt.current}
      value={source} onChange={(e) => setSource(e.target.value)}>
      <option value="original">Đề gốc</option>
      {versionOptions}
      {source !== 'original' && !chosen && <option value={source}>Nguồn của yêu cầu đang kiểm tra</option>}
    </select></label>
    <div className="space-y-3 border border-line p-3 [&_.katex-display]:overflow-x-auto" aria-label="Nội dung nguồn">
      {viewed?.questions.map((q) => <article key={q.question_no} className="whitespace-pre-wrap break-words">
        <h4 className="font-bold">Câu {q.question_no}</h4><MathRenderer content={q.content} />
        {optionEntries(q.options).map(([key, value]) => <div key={key}>{key}. <MathRenderer inline content={value} /></div>)}
        <p>Đáp án: {q.correct_key ?? 'Chưa có'}</p><div>Lời giải: <MathRenderer content={q.solution_md ?? 'Chưa có lời giải'} /></div>
      </article>)}
    </div>
    <h3 className="text-xl font-bold">Tái sử dụng bộ đề</h3>
    <label>Chế độ lượt mới<select className={inputClass} value={mode} disabled={busy || !!reuseAttempt.current} onChange={(e) => setMode(e.target.value)}>
      <option value="ai_generation">Tạo đề tương đương</option><option value="shuffle_only">Chỉ xáo trộn đề</option>
    </select></label>
    {savedAttempt.error && <p role="alert">Không đọc được yêu cầu tái sử dụng đề đã lưu. Hãy kiểm tra Tổng quan trước khi tiếp tục; chưa gửi yêu cầu mới.</p>}
    <button className={buttonClass} disabled={signingOut || busy || reuseNeedsRead || (!chosen && !reuseAttempt.current) || savedAttempt.error} onClick={() => {
      if (reuseNeedsRead) return;
      void act('reuse', async (signal, canApply) => {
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
          if (canApply() && reuseRejectedWithoutWrite(cause)) {
            attemptStore.clear(); reuseAttempt.current = null;
          }
          throw cause;
        }
        if (canApply()) {
          const destination = reuseDestination(result);
          // Persist before clearing the receipt key. If storage fails, replay the same
          // request later rather than navigating with a potentially paid AI default.
          reuseModeIntent(accountScope, result.session_id, storage).write(attempt.body.generation_mode);
          attemptStore.clear();
          navigate(destination);
        }
      });
    }}>{busy ? 'Đang xử lý…' : reuseAttempt.current ? 'Kiểm tra lại cùng yêu cầu tái sử dụng đề' : 'Tạo lượt mới từ nguồn đã chọn'}</button>
    {reuseAttempt.current && <div><p>Giữ nguyên yêu cầu khi kiểm tra lại để tránh tạo lượt trùng. Nguồn: {reuseAttempt.current.body.source_type === 'original' ? 'đề gốc' : reuseAttempt.current.body.source_version_id}; chế độ: {reuseAttempt.current.body.generation_mode === 'ai_generation' ? 'sinh bằng AI' : 'chỉ hoán vị'}. Yêu cầu được giữ khi tải lại trong tab này. Nếu mở tab khác, hãy kiểm tra Tổng quan trước khi tạo lượt mới.</p>
      <button className={buttonClass} disabled={signingOut || busy} onClick={reload}>Đọc lại bộ đề để xác minh</button></div>}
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
