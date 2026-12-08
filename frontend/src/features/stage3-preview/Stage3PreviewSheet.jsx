import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Check, Eye, FileText, Grid } from 'lucide-react';
import MathRenderer from '../../components/MathRenderer.jsx';

function formatLiveHeaderParts(metadata, title, currentVersion) {
  const school = typeof metadata?.school === 'string' && metadata.school.trim() ? metadata.school.trim() : null;
  const examType = typeof metadata?.exam_type === 'string' && metadata.exam_type.trim() ? metadata.exam_type.trim() : null;
  const subject = typeof metadata?.subject === 'string' && metadata.subject.trim() ? metadata.subject.trim() : null;
  const grade = Number.isInteger(metadata?.grade) ? `Khối ${metadata.grade}` : null;
  const semester = Number.isInteger(metadata?.semester) ? `Học kỳ ${metadata.semester}` : null;
  const academicYear = typeof metadata?.academic_year === 'string' && metadata.academic_year.trim()
    ? `Năm học ${metadata.academic_year.trim()}`
    : null;
  const duration = Number.isInteger(metadata?.duration_minutes) && metadata.duration_minutes > 0
    ? `${metadata.duration_minutes} phút`
    : null;
  const examDate = typeof metadata?.exam_date === 'string' && metadata.exam_date.trim() ? metadata.exam_date.trim() : null;

  const leftLine = [school?.toUpperCase(), examType, semester, academicYear].filter(Boolean);
  const rightLine = [subject ? `Môn: ${subject}` : null, grade, duration ? `Thời gian: ${duration}` : null, examDate]
    .filter(Boolean);

  if (leftLine.length === 0 && rightLine.length === 0 && !title) return null;

  return {
    leftLine,
    rightLine,
    title: title || null,
    versionCode: currentVersion?.version_code || null,
  };
}

export default function Stage3PreviewSheet({
  previewData,
  selectedTab,
  onSelectTab,
  onTabKeyDown,
  isTeacherMode,
  onToggleViewMode,
  currentVersion,
  activeQuestionNo = null,
}) {
  const liveHeader = currentVersion
    ? formatLiveHeaderParts(previewData?.metadata, previewData?.title, currentVersion)
    : null;

  const tabListRef = useRef(null);
  const tabRefs = useRef({});
  const hasMeasuredRef = useRef(false);
  const [slider, setSlider] = useState({
    ready: false,
    animated: false,
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const [hoveredCell, setHoveredCell] = useState({ rowNo: null, versionCode: null });

  const measureSlider = useCallback(() => {
    const navEl = tabListRef.current;
    const activeEl = selectedTab ? tabRefs.current[selectedTab] : null;
    if (!navEl || !activeEl || !(activeEl.offsetWidth > 0)) {
      setSlider((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const nextLeft = activeEl.offsetLeft;
    const nextTop = activeEl.offsetTop;
    const nextWidth = activeEl.offsetWidth;
    const nextHeight = activeEl.offsetHeight;
    const shouldAnimate = hasMeasuredRef.current;
    hasMeasuredRef.current = true;
    setSlider({
      ready: true,
      animated: shouldAnimate,
      left: nextLeft,
      top: nextTop,
      width: nextWidth,
      height: nextHeight,
    });
  }, [selectedTab]);

  useLayoutEffect(() => {
    measureSlider();
    if (typeof ResizeObserver !== 'function' || !tabListRef.current) return undefined;
    const observer = new ResizeObserver(() => measureSlider());
    observer.observe(tabListRef.current);
    return () => observer.disconnect();
  }, [measureSlider, isTeacherMode, previewData?.versions?.length]);

  return (
    <div className="s07-sheet-column">
      <div className="s07-sheet-toolbar">
        <nav
          ref={tabListRef}
          role="tablist"
          aria-label="Các mã đề thi và bảng đáp án"
          data-slider-ready={slider.ready ? 'true' : 'false'}
          data-slider-animated={slider.animated ? 'true' : 'false'}
          onKeyDown={onTabKeyDown}
          className="s07-version-tabs"
        >
          <span
            aria-hidden="true"
            className="s07-version-slider"
            style={{
              width: `${slider.width}px`,
              height: `${slider.height}px`,
              transform: `translate3d(${slider.left}px, ${slider.top}px, 0)`,
            }}
          />
          {previewData?.versions?.map((ver) => (
            <button
              key={ver.version_code}
              ref={(el) => {
                if (el) tabRefs.current[ver.version_code] = el;
                else delete tabRefs.current[ver.version_code];
              }}
              type="button"
              role="tab"
              id={`tab-version-${ver.version_code}`}
              aria-controls={`tabpanel-version-${ver.version_code}`}
              data-testid={`tab-version-${ver.version_code}`}
              aria-selected={selectedTab === ver.version_code}
              onClick={() => onSelectTab(ver.version_code)}
              className="s07-version-tab"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>Mã đề {ver.version_code}</span>
              <span className="s07-tab-count">
                {ver.total_questions || ver.questions?.length || 0} câu
              </span>
            </button>
          ))}

          {isTeacherMode && (
            <button
              ref={(el) => {
                if (el) tabRefs.current.matrix = el;
                else delete tabRefs.current.matrix;
              }}
              type="button"
              role="tab"
              id="tab-matrix"
              aria-controls="tabpanel-matrix"
              data-testid="tab-matrix"
              aria-selected={selectedTab === 'matrix'}
              onClick={() => onSelectTab('matrix')}
              className="s07-version-tab"
            >
              <Grid className="w-4 h-4" aria-hidden="true" />
              <span>Bảng đáp án</span>
            </button>
          )}
        </nav>

        <button
          type="button"
          data-testid="btn-toggle-view-mode"
          aria-pressed={isTeacherMode}
          onClick={onToggleViewMode}
          className="s07-mode-switch"
        >
          <span className="s07-mode-segment" data-active={!isTeacherMode ? 'true' : 'false'}>
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Đề học sinh</span>
          </span>
          <span className="s07-mode-segment" data-active={isTeacherMode ? 'true' : 'false'}>
            <span>Bản giáo viên</span>
          </span>
        </button>
      </div>

      {selectedTab !== 'matrix' && currentVersion && (
        <section
          role="tabpanel"
          id={`tabpanel-version-${currentVersion.version_code}`}
          aria-labelledby={`tab-version-${currentVersion.version_code}`}
          tabIndex={0}
          className="s07-paper-sheet focus:outline-none"
        >
          <div className="s07-sheet-masthead">
            {liveHeader && (
              <div className="s07-live-header" data-testid="s07-live-paper-header">
                <div className="space-y-0.5">
                  {liveHeader.leftLine.length > 0 && (
                    <p className="font-semibold">{liveHeader.leftLine.join(' · ')}</p>
                  )}
                  {liveHeader.title && <p>{liveHeader.title}</p>}
                </div>
                <div className="space-y-0.5 sm:text-right">
                  {liveHeader.rightLine.length > 0 && <p>{liveHeader.rightLine.join(' · ')}</p>}
                  {liveHeader.versionCode && (
                    <p>
                      <strong>Mã đề {liveHeader.versionCode}</strong>
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="s07-sheet-title-row">
              <div>
                <h2>Bản xem trước — Mã đề {currentVersion.version_code}</h2>
                <p className="text-xs text-muted mt-1">
                  {isTeacherMode
                    ? 'Chế độ giáo viên: kiểm tra nội dung, đáp án và lời giải trước khi phê duyệt.'
                    : 'Chế độ học sinh: xem cấu trúc đề thi thực tế (ẩn đáp án và lời giải).'}
                </p>
              </div>
              <div className="s07-code-stamp" aria-hidden="true">
                <span>Mã đề</span>
                <strong>{currentVersion.version_code}</strong>
              </div>
            </div>
          </div>

          <div className="s07-question-list">
            {currentVersion.questions?.map((q) => {
              const isFocused = activeQuestionNo === q.question_no;
              return (
                <article
                  key={q.id || q.question_no}
                  data-testid={`question-card-${q.question_no}`}
                  className={`s07-question-item space-y-4 ${isFocused ? 'is-focused-question' : ''}`}
                >
                  <div className="s07-question-meta">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="s07-question-badge">Câu {q.question_no}</span>
                      {isTeacherMode && (
                        <span className="text-xs text-muted">
                          [Gốc: #{q.canonical_question_no}]
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-ink text-base leading-relaxed min-w-0 overflow-x-auto">
                    <MathRenderer content={q.content} />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {q.options?.map((opt, idx) => {
                      const optionLabel = String.fromCharCode(65 + idx);
                      const isCorrect = optionLabel === q.correct_key;
                      const highlightCorrect = isCorrect && isTeacherMode;

                      return (
                        <div
                          key={optionLabel}
                          className={`s07-option-card ${highlightCorrect ? 'is-correct' : ''}`}
                        >
                          <span className="s07-option-letter">{optionLabel}</span>
                          <div className="flex-1 min-w-0 overflow-x-auto text-sm pt-0.5">
                            <MathRenderer content={String(opt)} inline />
                          </div>
                          {highlightCorrect && (
                            <span
                              data-testid="badge-correct"
                              className="s07-key-pill"
                            >
                              <Check className="w-3 h-3" aria-hidden="true" />
                              Đáp án đúng
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {isTeacherMode && q.solution_md && (
                    <div className="s07-solution-box min-w-0 overflow-x-auto">
                      <h4 className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
                        Lời giải chi tiết
                      </h4>
                      <div className="text-ink text-sm leading-relaxed">
                        <MathRenderer content={q.solution_md} />
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {isTeacherMode && selectedTab === 'matrix' && (
        <section
          role="tabpanel"
          id="tabpanel-matrix"
          aria-labelledby="tab-matrix"
          tabIndex={0}
          className="s07-paper-sheet focus:outline-none"
        >
          <div className="s07-sheet-masthead">
            <div className="s07-sheet-title-row">
              <div>
                <h2>Bảng đáp án các mã đề</h2>
                <p className="text-xs text-muted mt-1">
                  Đối chiếu đáp án đúng của từng câu hỏi giữa các mã đề.
                </p>
              </div>
            </div>
          </div>

          <div className="s07-matrix-scroll">
            <table
              data-testid="matrix-table"
              className="s07-matrix-table"
              onMouseLeave={() => setHoveredCell({ rowNo: null, versionCode: null })}
            >
              <thead>
                <tr>
                  <th className="s07-matrix-qno">Câu số</th>
                  {previewData?.versions?.map((v) => (
                    <th
                      key={v.version_code}
                      className={hoveredCell.versionCode === v.version_code ? 'is-cross-col' : ''}
                    >
                      Mã đề {v.version_code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewData?.matrix?.map((row) => {
                  const isCrossRow = hoveredCell.rowNo === row.question_no;
                  return (
                    <tr
                      key={row.question_no}
                      className={isCrossRow ? 'is-cross-row' : ''}
                    >
                      <td className="s07-matrix-qno font-semibold text-strong">Câu {row.question_no}</td>
                      {previewData?.versions?.map((v) => {
                        const ans = row.answers?.[v.version_code] || '-';
                        const isCrossCol = hoveredCell.versionCode === v.version_code;
                        const isCrossCell = isCrossRow && isCrossCol;
                        return (
                          <td
                            key={v.version_code}
                            onMouseEnter={() =>
                              setHoveredCell({ rowNo: row.question_no, versionCode: v.version_code })
                            }
                            className={[
                              isCrossCol ? 'is-cross-col' : '',
                              isCrossCell ? 'is-cross-cell' : '',
                            ].filter(Boolean).join(' ')}
                          >
                            <span className="s07-matrix-answer">{ans}</span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
