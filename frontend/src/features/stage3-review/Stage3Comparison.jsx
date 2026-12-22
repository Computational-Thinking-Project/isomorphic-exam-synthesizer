import MathRenderer from '../../components/MathRenderer.jsx';
import TrueFalseStatements from '../../components/TrueFalseStatements.jsx';
import { optionValues, questionType } from '../../services/questionTypes.js';
import { normalizeOptions } from '../../services/stage3Service.js';
import Stage3PaperCard from './Stage3PaperCard.jsx';
import Stage3VariantMirrorCard from './Stage3VariantMirrorCard.jsx';

export function ReviewSolution({ question }) {
  const solution = question?.solution_md?.trim();
  return <section aria-label="Lời giải"><h3>Lời giải</h3>
    {solution && solution !== 'Không có lời giải cho câu hỏi này.'
      ? <MathRenderer content={solution} /> : <p>Chưa có lời giải</p>}
  </section>;
}

export function ReviewQuestionContent({ question }) {
  const options = normalizeOptions(question?.options);
  const key = String(question?.correct_key || question?.answer || '').trim().toUpperCase();
  const kind = questionType(question?.options, key);
  if (kind === 'true_false' || kind === 'short_answer') {
    return (
      <div className="stage3-question-content">
        <MathRenderer content={question?.content || question?.raw_content || ''} />
        <div className="mt-4">
          {kind === 'true_false'
            ? <TrueFalseStatements statements={optionValues(question.options)} answerKey={key} />
            : <p data-answer-key={key} className="text-sm font-semibold text-[var(--atelier-success)]">Đáp số: {key}</p>}
        </div>
      </div>
    );
  }
  return (
    <div className="stage3-question-content">
      <MathRenderer content={question?.content || question?.raw_content || ''} />
      <div className="stage3-question-options">
        {Object.entries(options).map(([label, value]) => {
          const keyed = label === key;
          return (
            <div key={label} data-answer-key={keyed ? label : undefined}
              className={`stage3-option${keyed ? ' stage3-option-keyed' : ''}`}>
              <span className="stage3-option-letter">{label}.</span>
              <div className="min-w-0"><MathRenderer content={String(value)} inline /></div>
              {keyed && <span className="answer-key-label">Đáp án</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Stage3Comparison({
  source,
  questionNo,
  questionName,
  versionIndex,
  tabs,
  actions,
  children,
  contentKey,
  paperReadable = true,
  mirrorReadable = true,
  questionSlideDir = null,
  versionSlideDir = null,
  versionSlideKind = null,
}) {
  return (
    <div className="stage3-comparison" data-review-scene>
      <Stage3PaperCard source={source} questionNo={questionNo} questionName={questionName} readable={paperReadable} slideDir={questionSlideDir}>
        <ReviewQuestionContent question={source} />
        <details className="stage3-source-solution"><summary>Lời giải đề gốc</summary><ReviewSolution question={source} /></details>
      </Stage3PaperCard>
      <Stage3VariantMirrorCard
        questionNo={questionNo}
        versionIndex={versionIndex}
        tabs={tabs}
        actions={actions}
        contentKey={contentKey}
        readable={mirrorReadable}
        slideDir={versionSlideDir}
        slideKind={versionSlideKind}
      >
        {children}
      </Stage3VariantMirrorCard>
    </div>
  );
}
