import { Shuffle, Sparkles } from 'lucide-react';

/**
 * Compact visual cue showing how the selected source transforms into a new round.
 */
export default function BankReuseDiagram({ sourceLabel = 'Đề gốc', mode = 'ai_generation' }) {
  const isAiMode = mode === 'ai_generation';

  return (
    <div
      aria-hidden="true"
      data-testid="bank-reuse-diagram"
      data-reuse-mode={mode}
      className="atelier-inset atelier-inset--neutral bank-reuse-diagram"
    >
      <div className="bank-reuse-diagram-nodes">
        <div className="bank-reuse-node">
          <span className="bank-reuse-node-kicker">Nguồn</span>
          <span className="bank-reuse-node-label">{sourceLabel}</span>
        </div>

        <span className="bank-reuse-connector">
          {isAiMode ? (
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </span>

        <div className="bank-reuse-node bank-reuse-node--target">
          <span className="bank-reuse-node-kicker">Lượt mới</span>
          <span className="bank-reuse-node-label">
            {isAiMode ? 'Đề tương đương' : 'Đề xáo trộn'}
          </span>
        </div>
      </div>

      <p className="bank-reuse-diagram-caption">
        {isAiMode
          ? 'AI tạo câu hỏi tương đương mới từ nguồn đã chọn.'
          : 'Xáo trộn thứ tự câu và đáp án từ nguồn đã chọn.'}
      </p>
    </div>
  );
}
