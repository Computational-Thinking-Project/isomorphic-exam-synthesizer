import { useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { questionCapacity, questionPage } from './questionIndexPagination.js';

export default function Stage3QuestionIndexBar({ items, activeQuestion, disabled, onSelect }) {
  const controls = useRef(null);
  const nav = useRef(null);
  const focusTarget = useRef(null);
  const [width, setWidth] = useState(0);
  const capacity = questionCapacity(width, items.length);
  const activeIndex = items.findIndex(item => item.number === activeQuestion);
  const pageCount = Math.ceil(items.length / capacity);
  const selectedPage = questionPage(activeIndex, capacity);
  const [page, setPage] = useState(selectedPage);
  const activePage = Math.min(page, Math.max(0, pageCount - 1));

  useLayoutEffect(() => {
    const element = controls.current;
    let lastWidth = 0;
    const measure = () => {
      const nextWidth = element.clientWidth || 0;
      if (lastWidth === nextWidth) return;
      lastWidth = nextWidth;
      const focused = document.activeElement;
      if (nav.current?.contains?.(focused)) {
        focusTarget.current = focused.getAttribute('data-review-nav-q');
      }
      setWidth(nextWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Only a real selection or a change of capacity brings the active group back.
  useLayoutEffect(() => {
    if (focusTarget.current != null) focusTarget.current = activeQuestion;
    setPage(selectedPage);
  }, [activeQuestion, capacity, selectedPage]);

  useLayoutEffect(() => {
    if (focusTarget.current == null) return;
    const target = nav.current.querySelector(`[data-review-nav-q="${focusTarget.current}"]`);
    if (target?.parentElement?.hasAttribute('inert')) return;
    target?.focus({ preventScroll: true });
    focusTarget.current = null;
  });

  function pageButton(direction) {
    const previous = direction < 0;
    const Icon = previous ? ChevronLeft : ChevronRight;
    const atEdge = previous ? activePage === 0 : activePage >= pageCount - 1;
    return <button type="button" className="stage3-page-arrow" disabled={disabled}
      aria-label={previous ? 'Nhóm câu trước' : 'Nhóm câu tiếp theo'}
      aria-disabled={atEdge || disabled}
      onClick={() => {
        if (!atEdge && !disabled) {
          setPage(current => Math.max(0, Math.min(pageCount - 1, Math.min(current, pageCount - 1) + direction)));
        }
      }}>
      <Icon size={20} aria-hidden="true" />
    </button>;
  }

  function keyDown(event, index) {
    const next = event.key === 'ArrowRight' ? (index + 1) % items.length
      : event.key === 'ArrowLeft' ? (index + items.length - 1) % items.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null;
    if (next === null || disabled) return;
    event.preventDefault();
    if (next === index) return;
    focusTarget.current = items[next].number;
    setPage(questionPage(next, capacity));
    onSelect(items[next].number);
  }

  function renderQuestion(item, index, tabStop) {
    const isActive = item.number === activeQuestion;
    const statusIcon = item.busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
      : item.fullyApproved ? <span className="stage3-index-complete" aria-label="Đã duyệt đủ mã"><Check size={14} aria-hidden="true" /></span>
      : item.hasMissing ? <AlertCircle size={14} aria-hidden="true" />
      : item.hasWarning ? <AlertTriangle size={14} aria-hidden="true" /> : null;
    return <button key={item.number} type="button" data-review-nav-q={item.number}
      aria-current={isActive ? 'true' : undefined}
      aria-label={`${item.name ?? `Câu ${item.number}`}: ${item.label}`} data-review-all-approved={item.fullyApproved ? 'true' : 'false'}
      tabIndex={tabStop ? 0 : -1} disabled={disabled}
      data-review-state={item.state} onClick={() => onSelect(item.number)} onKeyDown={event => keyDown(event, index)}>
      <span className="stage3-nav-label">
        <span className="stage3-nav-prefix" aria-hidden="true"><span>Câu&nbsp;</span></span>
        <span className="stage3-nav-num">{item.short ?? item.number}</span>
      </span>
      {statusIcon && <span className="stage3-nav-status">{statusIcon}</span>}
    </button>;
  }

  return <section ref={controls} className="stage3-controls" data-review-chrome="index" aria-label="Điều hướng mã đề và câu hỏi">
    {pageCount > 1 && pageButton(-1)}
    <nav ref={nav} aria-label="Điều hướng câu hỏi" className="stage3-question-nav">
      <div className="stage3-question-track" style={{ transform: `translateX(-${activePage * 100}%)` }}>
        {Array.from({ length: pageCount }, (_, group) => {
          const start = group * capacity;
          const tabStop = group === selectedPage ? activeIndex : start;
          return <div key={group} className="stage3-question-group" inert={group !== activePage ? '' : undefined}>
            {items.slice(start, start + capacity).map((item, offset) =>
              renderQuestion(item, start + offset, group === activePage && start + offset === tabStop))}
          </div>;
        })}
      </div>
    </nav>
    {pageCount > 1 && pageButton(1)}
    {pageCount > 1 && <span className="sr-only" role="status">Nhóm câu {activePage + 1} trên {pageCount}</span>}
  </section>;
}
