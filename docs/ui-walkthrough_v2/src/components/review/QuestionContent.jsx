import React from 'react';

export default function QuestionContent({ question, showSolution = false }) {
  if (!question) return null;

  return (
    <>
      <p className="s06-prompt-lead">{question.lead}</p>
      <p className="s06-prompt-formula">{question.formula}</p>

      <div className="s06-options-grid">
        {question.options.map((opt) => (
          <div
            key={opt.id}
            className={`s06-option${opt.isKey ? ' is-keyed' : ''}`}
            data-answer-key={opt.isKey ? opt.id : undefined}
          >
            <span className="s06-option-text">
              <span>{opt.id}.</span>
              <span>{opt.text}</span>
            </span>
            {opt.isKey && <span className="s06-option-key-tag">Đáp án</span>}
          </div>
        ))}
      </div>

      {showSolution && Array.isArray(question.solutionLines) && question.solutionLines.length > 0 && (
        <div className="s06-solution-block">
          <div className="s06-rule" />
          <h3 className="s06-solution-title">Lời giải</h3>
          <div className="s06-solution-lines">
            {question.solutionLines.map((line, idx) => (
              <p key={idx}>{line}</p>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
