import {
  OPTION_KEYS, QUESTION_PARTS, STATEMENT_LABELS, questionType,
} from '../../services/questionTypes.js';

const STUDENT_BOX_WEIGHTS = {
  student_name: { label: 'Họ và tên thí sinh', weight: '2.1fr' },
  student_id: { label: 'Số báo danh', weight: '1.1fr' },
  student_class: { label: 'Lớp', weight: '0.6fr' },
};

const SHEET_COLUMNS = 10;

function nonEmptyText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * Format ISO YYYY-MM-DD date string to DD/MM/YYYY without timezone drift.
 */
export function formatExamDate(value) {
  const raw = nonEmptyText(value);
  if (!raw) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return raw;
}

function extractPrimitiveCode(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function extractPublicVersionCode(item) {
  if (!item || typeof item !== 'object') return null;
  // F116-05: Never fall back to internal version_code/code; only trust explicit public_version_code.
  return extractPrimitiveCode(item.public_version_code);
}

/**
 * Extract approved public version codes from snapshot/session detail shapes.
 * Never fabricates or falls back to internal version_code/code (F116-05).
 */
export function resolveVersionCodes(detail) {
  if (!detail || typeof detail !== 'object') return [];

  let mapped = [];
  if (Array.isArray(detail.public_version_codes)) {
    mapped = detail.public_version_codes.map(extractPrimitiveCode);
  } else if (Array.isArray(detail.versions)) {
    mapped = detail.versions.map(extractPublicVersionCode);
  } else if (Array.isArray(detail.exam_versions)) {
    mapped = detail.exam_versions.map(extractPublicVersionCode);
  }

  const seen = new Set();
  const codes = [];
  for (const text of mapped) {
    if (!text || seen.has(text)) continue;
    seen.add(text);
    codes.push(text);
  }
  return codes;
}

/**
 * Extract approved versions paired with valid versionId and explicit public_version_code
 * for target=version answer-key calls (F116-05).
 */
export function resolveVersionEntries(detail) {
  if (!detail || typeof detail !== 'object') return [];
  const rawList = Array.isArray(detail.versions)
    ? detail.versions
    : Array.isArray(detail.exam_versions)
      ? detail.exam_versions
      : [];

  const seen = new Set();
  const entries = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rawId = item.version_id ?? item.id;
    const versionId = extractPrimitiveCode(rawId) || '';
    const code = extractPublicVersionCode(item);
    if (!versionId || !code || seen.has(versionId)) continue;
    seen.add(versionId);
    entries.push({ versionId, code });
  }
  return entries;
}

/**
 * Pick representative code for Preview-First: '101' when present, otherwise first public code, or null when missing.
 */
export function selectRepresentativeCode(detail) {
  const codes = resolveVersionCodes(detail);
  if (codes.includes('101')) return '101';
  if (codes.length > 0) return codes[0];
  return null;
}

/**
 * Resolve positive integer question count from approved snapshot, or null when missing (F116-05).
 */
export function resolveQuestionCount(detail) {
  const rawCount = Number(detail?.question_count);
  if (Number.isInteger(rawCount) && rawCount > 0) return rawCount;
  if (Array.isArray(detail?.source_questions) && detail.source_questions.length > 0) {
    return detail.source_questions.length;
  }
  return null;
}

/** Questions per part of a multi-part exam, or null for a multiple-choice exam. */
export function resolvePartCounts(detail) {
  const types = (Array.isArray(detail?.source_questions) ? detail.source_questions : [])
    .map((q) => questionType(q.options, q.correct_key));
  if (!types.some((type) => type === 'true_false' || type === 'short_answer')) return null;
  return QUESTION_PARTS
    .map((part) => ({ ...part, count: types.filter((type) => (type ?? 'single_choice') === part.type).length }))
    .filter((part) => part.count > 0);
}

function PartBoxes({ parts }) {
  const hints = {
    single_choice: '(Ghi A, B, C hoặc D)', true_false: '(Mỗi ý ghi Đ hoặc S)', short_answer: '(Ghi đáp số, tối đa 4 ký tự)',
  };
  return (
    <div data-testid="written-boxes-preview" className="mb-4 space-y-2 text-[10.5px]">
      <div className="text-center text-[11px] font-bold">PHIẾU TRẢ LỜI</div>
      {parts.map(({ type, numeral, count }) => (
        <div key={type}>
          <strong>Phần {numeral}</strong> <span className="italic text-[#374151]">{hints[type]}</span>
          <div className="mt-1 flex flex-wrap">
            {type === 'true_false' && (
              <div className="w-8 text-center font-bold bg-[#f0f0f0] border border-[#374151]">
                {['Câu', ...STATEMENT_LABELS.map((label) => `${label})`)].map((text) => (
                  <div key={text} className="h-5 border-b border-[#374151] last:border-b-0">{text}</div>
                ))}
              </div>
            )}
            {Array.from({ length: count }, (_, index) => (
              <div key={index} className={`${type === 'single_choice' ? 'w-[10%]' : 'flex-1'} border border-[#374151] text-center`}>
                <div className="h-5 bg-[#f0f0f0] font-bold">{index + 1}</div>
                {(type === 'true_false' ? STATEMENT_LABELS : ['']).map((label) => (
                  <div key={label} className="h-5 border-t border-[#374151]" />
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function resolvePositiveNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function buildMetadataLines(detail, visibleFields) {
  const visible = new Set(visibleFields || []);
  const left = [];
  const right = [];

  const school = nonEmptyText(detail?.school);
  if (visible.has('school') && school) {
    left.push({ text: school.toUpperCase(), bold: true });
  }
  const examType = nonEmptyText(detail?.exam_type);
  if (visible.has('exam_type') && examType) {
    left.push({ text: examType, bold: true });
  }

  const periodParts = [];
  const semester = resolvePositiveNumber(detail?.semester);
  if (visible.has('semester') && semester) {
    periodParts.push(`Học kỳ ${semester}`);
  }
  const academicYear = nonEmptyText(detail?.academic_year);
  if (visible.has('academic_year') && academicYear) {
    periodParts.push(`Năm học ${academicYear.replace('-', ' - ')}`);
  }
  if (periodParts.length > 0) {
    left.push({ text: periodParts.join(' — '), bold: false });
  }

  const title = nonEmptyText(detail?.title);
  if (visible.has('title') && title) {
    right.push({ text: title, bold: true });
  }

  const subjectParts = [];
  const subject = nonEmptyText(detail?.subject);
  if (visible.has('subject') && subject) {
    subjectParts.push(`Môn: ${subject}`);
  }
  const grade = resolvePositiveNumber(detail?.grade);
  if (visible.has('grade') && grade) {
    subjectParts.push(`Khối ${grade}`);
  }
  if (subjectParts.length > 0) {
    right.push({ text: subjectParts.join(' — '), bold: false });
  }

  const examDate = formatExamDate(detail?.exam_date);
  if (visible.has('exam_date') && examDate) {
    right.push({ text: `Ngày thi: ${examDate}`, bold: false });
  }

  const duration = resolvePositiveNumber(detail?.duration_minutes);
  if (visible.has('duration_minutes') && duration) {
    right.push({ text: `Thời gian làm bài: ${duration} phút`, bold: false });
  }

  return { left, right };
}

function WrittenBoxesGrid({ questionCount }) {
  const tiers = Math.ceil(questionCount / SHEET_COLUMNS);

  return (
    <div data-testid="written-boxes-preview" className="mb-4 space-y-1.5">
      <div className="text-center text-[11px]">
        <strong>PHIẾU TRẢ LỜI</strong>{' '}
        <span className="italic text-[10px] text-[#374151]">
          (Ghi chữ cái in hoa A, B, C hoặc D vào ô trả lời)
        </span>
      </div>
      <div className="space-y-2">
        {Array.from({ length: tiers }, (_, tierIndex) => {
          const start = tierIndex * SHEET_COLUMNS + 1;
          const cols = Array.from({ length: SHEET_COLUMNS }, (__, colIndex) => start + colIndex);
          return (
            <div key={tierIndex} className="grid grid-cols-10">
              {cols.map((qNum, colIndex) => {
                const active = qNum <= questionCount;
                const needRightBorder = colIndex === SHEET_COLUMNS - 1 || qNum === questionCount;
                if (!active) {
                  return <div key={`h-${qNum}`} />;
                }
                return (
                  <div
                    key={`h-${qNum}`}
                    className={`bg-[#f0f0f0] font-bold text-[10.5px] py-1 text-center border-t border-l border-[#374151] ${needRightBorder ? 'border-r' : ''}`}
                  >
                    {String(qNum).padStart(2, '0')}
                  </div>
                );
              })}
              {cols.map((qNum, colIndex) => {
                const active = qNum <= questionCount;
                const needRightBorder = colIndex === SHEET_COLUMNS - 1 || qNum === questionCount;
                if (!active) {
                  return <div key={`b-${qNum}`} />;
                }
                return (
                  <div
                    key={`b-${qNum}`}
                    className={`h-7 bg-white border-t border-b border-l border-[#374151] ${needRightBorder ? 'border-r' : ''}`}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DigitBubbleGrid({ title, digits }) {
  return (
    <div className="border border-[#d1d5db] rounded p-2.5 bg-white">
      <div className="text-[10px] font-bold text-center text-[#111827] mb-1.5 tracking-wide">
        {title}
      </div>
      <div className="flex items-start justify-center gap-1.5">
        {Array.from({ length: digits }, (_, colIdx) => (
          <div key={colIdx} className="flex flex-col items-center gap-0.5">
            <div className="w-3.5 h-3.5 border border-[#374151] bg-[#f9fafb] mb-0.5" />
            {Array.from({ length: 10 }, (__, digit) => (
              <div
                key={digit}
                className="w-3.5 h-3.5 rounded-full border border-[#6b7280] text-[8px] text-[#9ca3af] flex items-center justify-center leading-none"
              >
                {digit}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function AnswerBubbleColumn({ startQ, endQ, questionCount }) {
  if (startQ > questionCount) {
    return (
      <div className="border border-dashed border-[#e5e7eb] rounded p-3 flex items-center justify-center text-[11px] text-[#9ca3af]">
        Không có câu ở cột này
      </div>
    );
  }
  const rows = [];
  for (let q = startQ; q <= Math.min(endQ, questionCount); q += 1) {
    rows.push(q);
  }
  return (
    <div className="border border-[#d1d5db] rounded px-3 py-2 space-y-1 bg-white">
      {rows.map((q) => (
        <div key={q} className="flex items-center justify-between gap-2 py-0.5">
          <span className="text-[10.5px] font-bold text-[#111827] w-6 tabular-nums">
            {String(q).padStart(2, '0')}.
          </span>
          <div className="flex items-center gap-2">
            {['A', 'B', 'C', 'D'].map((opt) => (
              <span
                key={opt}
                className="w-4 h-4 rounded-full border border-[#374151] text-[8.5px] text-[#9ca3af] flex items-center justify-center font-medium"
              >
                {opt}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Preview of the standalone sheet (omr_sheet.pdf): v2, or v3 for a multi-part exam. */
function PartBubbles({ parts }) {
  const bubble = (text) => (
    <span key={text} className="w-3.5 h-3.5 rounded-full border border-[#374151] text-[7.5px] text-[#9ca3af] flex items-center justify-center">{text}</span>
  );
  const row = 'flex items-center gap-1';
  return (
    <div data-testid="omr-parts-preview" className="mt-3.5 mx-3 space-y-3 text-[9.5px]">
      {parts.map(({ type, numeral, title, count }) => (
        <div key={type}>
          <div className="text-[10.5px] font-bold">PHẦN {numeral}. {title}</div>
          <div className={`mt-1 grid gap-2 ${type === 'single_choice' ? 'grid-cols-4' : type === 'true_false' ? 'grid-cols-4 sm:grid-cols-8' : 'grid-cols-3 sm:grid-cols-6'}`}>
            {Array.from({ length: count }, (_, index) => (
              <div key={index} className={type === 'single_choice' ? row : 'space-y-0.5'}>
                <strong>{type === 'single_choice' ? String(index + 1).padStart(2, '0') : `Câu ${index + 1}`}</strong>
                {type === 'single_choice' && OPTION_KEYS.map(bubble)}
                {type === 'true_false' && STATEMENT_LABELS.map((label) => (
                  <div key={label} className={row}><span className="w-2.5">{label})</span>{['Đ', 'S'].map(bubble)}</div>
                ))}
                {type === 'short_answer' && [...'-,0123456789'].map((value) => (
                  <div key={value} className="flex gap-0.5">
                    {[0, 1, 2, 3].map((column) => (
                      (value === '-' && column !== 0) || (value === ',' && ![1, 2].includes(column))
                        ? <span key={column} className="w-3.5 h-3.5" />
                        : <span key={column} className="w-3.5 h-3.5 rounded-full border border-[#374151] text-[7.5px] text-[#9ca3af] flex items-center justify-center">{value}</span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function OmrSheetPreview({ detail }) {
  const questionCount = resolveQuestionCount(detail);
  const parts = resolvePartCounts(detail);
  const title = nonEmptyText(detail?.title) || 'Phiếu trả lời trắc nghiệm';

  if (questionCount === null) {
    return null;
  }

  return (
    <div
      data-testid="omr-sheet-preview"
      className="mx-auto w-full max-w-[700px] rounded-sm border border-[#d1d5db] bg-white p-5 sm:p-6 text-[#111827] shadow-paper font-sans"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="w-4 h-4 bg-[#111827] shrink-0" title="Mốc định vị góc trên trái" />
        <div className="min-w-0 flex-1 text-center space-y-0.5">
          <div className="text-sm font-bold tracking-wide">PHIẾU TRẢ LỜI TRẮC NGHIỆM</div>
          <div className="text-[11px] text-[#4b5563] break-words [overflow-wrap:anywhere]">
            {title} — Số câu: {questionCount}
          </div>
        </div>
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="w-4 h-4 bg-[#111827]" title="Mốc định vị góc trên phải" />
          <div className="w-4 h-6 bg-[#111827]" title="Thanh định hướng 8x12mm (F135-02)" />
        </div>
      </div>

      <div
        className="mt-3 mx-3 border border-[#9ca3af] rounded px-3 py-2 grid gap-4 text-[11px]"
        style={{ gridTemplateColumns: '2fr 1fr' }}
      >
        <div className="flex items-end gap-1.5">
          <span className="whitespace-nowrap">Họ và tên:</span>
          <span className="flex-1 border-b border-[#9ca3af] mb-[2px]" />
        </div>
        <div className="flex items-end gap-1.5">
          <span className="whitespace-nowrap">Lớp:</span>
          <span className="flex-1 border-b border-[#9ca3af] mb-[2px]" />
        </div>
      </div>

      <div className="mt-3.5 mx-3 flex flex-wrap items-start justify-center gap-4">
        <DigitBubbleGrid title="SỐ BÁO DANH (6 SỐ)" digits={6} />
        <DigitBubbleGrid title="MÃ ĐỀ (3 SỐ)" digits={3} />
      </div>

      {parts ? <PartBubbles parts={parts} /> : <div className="mt-3.5 mx-3 space-y-2">
        <div className="text-[10.5px] font-bold text-center">
          PHẦN TRẢ LỜI (Tô kín bằng bút chì hoặc bút mực đen)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <AnswerBubbleColumn startQ={1} endQ={10} questionCount={questionCount} />
          <AnswerBubbleColumn startQ={11} endQ={20} questionCount={questionCount} />
        </div>
      </div>}

      <div className="mt-4 flex items-end justify-between">
        <div className="w-4 h-4 bg-[#111827] shrink-0" title="Mốc định vị góc dưới trái" />
        <span className="text-[10px] text-[#6b7280]">
          Mẫu phiếu OMR chuẩn A4 — Dùng chung cho mọi mã đề
        </span>
        <div className="w-4 h-4 bg-[#111827] shrink-0" title="Mốc định vị góc dưới phải" />
      </div>
    </div>
  );
}

/**
 * Typst-aligned representative exam PDF preview (code 101 or first public code).
 */
export function ExamPdfPreview({ detail, config, purpose = 'standard' }) {
  const repCode = selectRepresentativeCode(detail);
  const questionCount = resolveQuestionCount(detail);

  if (repCode === null || questionCount === null) {
    return null;
  }

  const parts = resolvePartCounts(detail);
  const visibleFields = config?.visible_fields || [];
  const { left, right } = buildMetadataLines(detail, visibleFields);

  const visibleSet = new Set(visibleFields);
  const activeStudents = purpose === 'standard'
    ? Object.entries(STUDENT_BOX_WEIGHTS).filter(([key]) => visibleSet.has(key))
    : [];

  const codeLine = (
    <div className="text-[13px] font-bold tracking-tight mt-0.5">
      MÃ ĐỀ THI: {repCode}{' '}
      <span className="font-normal text-[12px]">— Số câu: {questionCount}</span>
    </div>
  );

  return (
    <div
      data-testid="exam-pdf-sheet"
      className="mx-auto w-full max-w-[700px] rounded-sm border border-[#d1d5db] bg-white px-6 sm:px-8 py-6 text-[#111827] text-[12.5px] leading-relaxed shadow-paper font-serif"
    >
      {left.length > 0 ? (
        <div
          className="grid gap-3 items-center text-center leading-snug"
          style={{ gridTemplateColumns: '1.2fr 1fr' }}
        >
          <div className="min-w-0 space-y-0.5 break-words [overflow-wrap:anywhere]">
            {left.map((item, idx) => (
              <div key={idx} className={item.bold ? 'font-bold' : ''}>
                {item.text}
              </div>
            ))}
          </div>
          <div className="min-w-0 space-y-0.5 break-words [overflow-wrap:anywhere]">
            {right.map((item, idx) => (
              <div key={idx} className={item.bold ? 'font-bold' : ''}>
                {item.text}
              </div>
            ))}
            {codeLine}
          </div>
        </div>
      ) : (
        <div className="min-w-0 text-center space-y-0.5 leading-snug break-words [overflow-wrap:anywhere]">
          {right.map((item, idx) => (
            <div key={idx} className={item.bold ? 'font-bold' : ''}>
              {item.text}
            </div>
          ))}
          {codeLine}
        </div>
      )}

      <div className="border-t border-[#111827] mt-2 mb-3" />

      {purpose === 'omr' && (
        <p className="text-center italic text-[11.5px] text-[#374151] mb-3">
          Thí sinh tô đáp án vào phiếu trả lời trắc nghiệm phát kèm đề.
        </p>
      )}

      {activeStudents.length > 0 && (
        <div
          data-testid="student-box-preview"
          className="border border-[#9ca3af] rounded px-2.5 py-2 mb-3"
        >
          <div
            className="grid gap-3 items-end"
            style={{
              gridTemplateColumns: activeStudents.map(([, meta]) => meta.weight).join(' '),
            }}
          >
            {activeStudents.map(([key, meta]) => (
              <div key={key} className="flex items-end gap-1.5 min-w-0">
                <span className="whitespace-nowrap text-[11.5px]">{meta.label}:</span>
                <span className="flex-1 border-b border-[#9ca3af] mb-[3px]" />
              </div>
            ))}
          </div>
        </div>
      )}

      {purpose === 'standard' && config?.answer_sheet === 'written_boxes' && (
        parts ? <PartBoxes parts={parts} /> : <WrittenBoxesGrid questionCount={questionCount} />
      )}

      <div className="space-y-2.5 text-[12px] text-[#111827]">
        {(parts ?? []).map(({ type, numeral, title, count }) => (
          <div key={type}>
            <p><strong>PHẦN {numeral}. {title}</strong> — {count} câu, đánh số từ 1.</p>
            <p className="mt-1"><strong>Câu 1.</strong> Nội dung câu hỏi của mã <strong>{repCode}</strong>.</p>
            {type === 'single_choice' && (
              <div className="grid grid-cols-4 gap-2 pl-3 text-[11.5px]">
                {OPTION_KEYS.map((key) => <span key={key}><strong>{key}.</strong> Phương án {key}</span>)}
              </div>
            )}
            {type === 'true_false' && STATEMENT_LABELS.map((label) => (
              <div key={label} className="pl-3 text-[11.5px]"><strong>{label})</strong> Ý {label}</div>
            ))}
          </div>
        ))}
        {!parts && <div>
          <p>
            <strong>Câu 1.</strong> Nội dung câu hỏi trắc nghiệm trích xuất từ phiên bản mã{' '}
            <strong>{repCode}</strong> đã phê duyệt.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1 pl-3 text-[11.5px]">
            <span><strong>A.</strong> Phương án A</span>
            <span><strong>B.</strong> Phương án B</span>
            <span><strong>C.</strong> Phương án C</span>
            <span><strong>D.</strong> Phương án D</span>
          </div>
        </div>}
        <p className="text-[11px] text-[#6b7280] italic">
          … (Hiển thị đầy đủ {questionCount} câu hỏi trong tệp PDF khi xuất bản chính thức) …
        </p>
      </div>
    </div>
  );
}
