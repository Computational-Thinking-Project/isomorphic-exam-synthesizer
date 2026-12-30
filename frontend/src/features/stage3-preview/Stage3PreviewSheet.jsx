import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Check, FileText, Grid } from 'lucide-react';
import MathRenderer from '../../components/MathRenderer.jsx';
import TrueFalseStatements from '../../components/TrueFalseStatements.jsx';
import { compactKey, questionNames, questionType } from '../../services/questionTypes.js';

export default function Stage3PreviewSheet({
  previewData,
  selectedTab,
  onSelectTab,
  onTabKeyDown,
  isTeacherMode,
  currentVersion,
  activeQuestionNo = null,
}) {
  // Every version keeps the same parts, so one numbering serves the matrix too.
  const names = questionNames((currentVersion ?? previewData?.versions?.[0])?.questions);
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
            <div className="s07-sheet-title-row">
              <h2>Bản xem trước — Mã đề {currentVersion.version_code}</h2>
            </div>
          </div>

          <div className="s07-question-list">
            {currentVersion.questions?.map((q) => {
              const place = names.get(q.question_no);
              const kind = questionType(q.options, q.correct_key);
              const isFocused = activeQuestionNo === q.question_no;
              return (
                <article
                  key={q.id || q.question_no}
                  data-testid={`question-card-${q.question_no}`}
                  className={`s07-question-item space-y-4 ${isFocused ? 'is-focused-question' : ''}`}
                >
                  {place?.part && (
                    <h3 className="text-base font-bold text-ink">
                      Phần {place.part.numeral}. {place.part.title}
                    </h3>
                  )}
                  <div className="s07-question-meta">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="s07-question-badge">{place?.name ?? `Câu ${q.question_no}`}</span>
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

                  {kind === 'true_false' && (
                    <TrueFalseStatements statements={q.options} answerKey={isTeacherMode ? q.correct_key : null} />
                  )}
                  {kind === 'short_answer' && isTeacherMode && (
                    <p data-testid="badge-correct" className="text-sm font-semibold text-ink">Đáp số: {q.correct_key}</p>
                  )}
                  {kind !== 'true_false' && kind !== 'short_answer' && (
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
                  )}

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
                      <td className="s07-matrix-qno font-semibold text-strong">{names.get(row.question_no)?.name ?? `Câu ${row.question_no}`}</td>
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
                            <span className="s07-matrix-answer">{compactKey(ans)}</span>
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
