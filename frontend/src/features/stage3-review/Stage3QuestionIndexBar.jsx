import { useEffect, useRef } from 'react';
import { AlertCircle, AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

export default function Stage3QuestionIndexBar({ items, activeQuestion, disabled, onSelect }) {
  const nav = useRef(null);
  useEffect(() => {
    nav.current?.querySelector(`[data-review-nav-q="${activeQuestion}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeQuestion]);
  function keyDown(event, index) {
    const next = event.key === 'ArrowRight' ? (index + 1) % items.length
      : event.key === 'ArrowLeft' ? (index + items.length - 1) % items.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null;
    if (next === null || disabled) return;
    event.preventDefault();
    onSelect(items[next].number);
    nav.current?.querySelector(`[data-review-nav-q="${items[next].number}"]`)?.focus();
  }
  const activeIndex = items.findIndex(item => item.number === activeQuestion);
  return <section className="stage3-controls" data-review-chrome="index" aria-label="Điều hướng mã đề và câu hỏi">
    <nav ref={nav} aria-label="Điều hướng câu hỏi" className="stage3-question-nav">
      {items.map((item, index) => {
        const isActive = item.number === activeQuestion;
        const statusIcon = item.busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          : item.fullyApproved ? <span className="stage3-index-complete" aria-label="Đã duyệt đủ mã"><Check size={14} aria-hidden="true" /></span>
          : item.hasMissing ? <AlertCircle size={14} aria-hidden="true" />
          : item.hasWarning ? <AlertTriangle size={14} aria-hidden="true" /> : null;
        return <button key={item.number} type="button" data-review-nav-q={item.number}
          aria-current={isActive ? 'true' : undefined}
          aria-label={`Câu ${item.number}: ${item.label}`} data-review-all-approved={item.fullyApproved ? 'true' : 'false'}
          tabIndex={isActive ? 0 : -1} disabled={disabled}
          data-review-state={item.state} onClick={() => onSelect(item.number)} onKeyDown={event => keyDown(event, index)}>
          <span className="stage3-nav-label">
            <span className="stage3-nav-prefix" aria-hidden="true"><span>Câu&nbsp;</span></span>
            <span className="stage3-nav-num">{item.number}</span>
          </span>
          {statusIcon && <span className="stage3-nav-status">{statusIcon}</span>}
        </button>;
      })}
    </nav>
    <div className="stage3-nav-controls">
      <button type="button" aria-label="Câu trước" disabled={disabled || activeIndex <= 0}
        onClick={() => onSelect(items[activeIndex - 1].number)}><ChevronLeft size={20} aria-hidden="true" /></button>
      <button type="button" aria-label="Câu tiếp theo" disabled={disabled || activeIndex < 0 || activeIndex >= items.length - 1}
        onClick={() => onSelect(items[activeIndex + 1].number)}><ChevronRight size={20} aria-hidden="true" /></button>
    </div>
  </section>;
}
