import { useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import './s04FolioDesk.css';

const DEFAULT_DECK_WIDTH = 360;

const SOURCE_ROWS = [
  { id: 'a', tone: 'a', width: '92%' },
  { id: 'b', tone: 'b', width: '74%' },
  { id: 'c', tone: 'c', width: '84%' },
];

const FOLIO_SHEETS = [
  {
    id: '1',
    aiRows: [
      { tone: 'a', width: '86%' },
      { tone: 'b', width: '66%' },
      { tone: 'c', width: '78%' },
    ],
    shuffleOrder: [0, 1, 2],
  },
  {
    id: '2',
    aiRows: [
      { tone: 'a', width: '70%' },
      { tone: 'b', width: '90%' },
      { tone: 'c', width: '62%' },
    ],
    shuffleOrder: [1, 2, 0],
  },
  {
    id: '3',
    aiRows: [
      { tone: 'a', width: '80%' },
      { tone: 'b', width: '60%' },
      { tone: 'c', width: '88%' },
    ],
    shuffleOrder: [2, 0, 1],
  },
  {
    id: '4',
    aiRows: [
      { tone: 'a', width: '64%' },
      { tone: 'b', width: '84%' },
      { tone: 'c', width: '72%' },
    ],
    shuffleOrder: [0, 2, 1],
  },
];

function computeSheetPose(index, activeCount, hoveredIndex, deckWidth = DEFAULT_DECK_WIDTH) {
  if (index >= activeCount) {
    return {
      x: 0,
      y: 40,
      rotate: 0,
      scale: 0.94,
      opacity: 0,
    };
  }

  const grid = activeCount === 4;
  const offset = index - (activeCount - 1) / 2;
  const hovered = hoveredIndex === index;
  const fit = deckWidth < 400 ? Math.min(1, Math.max(0.68, deckWidth / 410)) : 1;
  return {
    x: (grid ? (index % 2 ? 60 : -60) : offset * (activeCount === 2 ? 115 : 94)) * fit,
    y: (grid ? (index < 2 ? -5 : 114) : Math.abs(offset) * 9) * fit - (hovered ? 8 : 0),
    rotate: grid || hovered ? 0 : offset * 6,
    scale: (grid ? 0.53 : activeCount === 3 ? 0.88 : 1) * fit * (hovered ? 1.025 : 1),
    opacity: 1,
  };
}

function canUseGsapDom(element) {
  return Boolean(
    element
      && typeof window !== 'undefined'
      && typeof window.HTMLElement === 'function'
      && element instanceof window.HTMLElement
      && typeof window.getComputedStyle === 'function',
  );
}

function isReducedMotion() {
  return typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export default function S04FolioDeskPreview({
  numVersions = 2,
  generationMode = 'ai_generation',
  totalQuestions = 0,
  shuffleQuestions = false,
  handoffStamping = false,
  onStampComplete = null,
}) {
  const safeCount = Math.min(4, Math.max(1, Number(numVersions) || 1));
  const lines = Math.min(3, totalQuestions || 3);
  const isShuffleOnly = generationMode === 'shuffle_only';
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [stampedCount, setStampedCount] = useState(0);
  const [deckWidth, setDeckWidth] = useState(DEFAULT_DECK_WIDTH);
  const deckRef = useRef(null);
  const sheetRefs = useRef([]);
  const stampRef = useRef(null);
  const onStampCompleteRef = useRef(onStampComplete);
  onStampCompleteRef.current = onStampComplete;
  const initialMountRef = useRef(true);

  useLayoutEffect(() => {
    const el = deckRef.current;
    if (!canUseGsapDom(el)) return undefined;

    const measure = () => {
      const nextWidth = Math.round(el.getBoundingClientRect().width || el.clientWidth || 0);
      if (nextWidth > 0) setDeckWidth(nextWidth);
    };
    measure();

    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const reduced = isReducedMotion();
    const isInitial = initialMountRef.current;
    initialMountRef.current = false;
    const activeHover = handoffStamping ? null : hoveredIndex;

    const cleanups = [];
    for (let index = 0; index < FOLIO_SHEETS.length; index += 1) {
      const sheet = sheetRefs.current[index];
      if (!canUseGsapDom(sheet)) continue;

      const active = index < safeCount;
      const pose = computeSheetPose(index, safeCount, activeHover, deckWidth);
      if (isInitial || reduced) {
        gsap.set(sheet, {
          x: pose.x,
          y: pose.y,
          rotation: pose.rotate,
          scale: pose.scale,
          opacity: pose.opacity,
          zIndex: active ? (activeHover === index ? 10 : index + 2) : 1,
        });
      } else {
        const tween = gsap.to(sheet, {
          x: pose.x,
          y: pose.y,
          rotation: pose.rotate,
          scale: pose.scale,
          opacity: pose.opacity,
          zIndex: active ? (activeHover === index ? 10 : index + 2) : 1,
          duration: 0.34,
          ease: 'power3.out',
          overwrite: 'auto',
        });
        cleanups.push(() => tween.kill());
      }
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [safeCount, hoveredIndex, handoffStamping, deckWidth]);

  useLayoutEffect(() => {
    if (!handoffStamping) {
      setStampedCount(0);
      return undefined;
    }

    if (isReducedMotion()) {
      setStampedCount(safeCount);
      onStampCompleteRef.current?.();
      return undefined;
    }

    const stamp = stampRef.current;
    if (!canUseGsapDom(stamp)) return undefined;

    let cancelled = false;
    const center = deckWidth / 2;
    const tl = gsap.timeline({
      onComplete: () => {
        if (!cancelled) onStampCompleteRef.current?.();
      },
    });

    for (let index = 0; index < safeCount; index += 1) {
      const sheet = sheetRefs.current[index];
      const pose = computeSheetPose(index, safeCount, null, deckWidth);
      const tx = center + pose.x + 65 * pose.scale;
      const ty = pose.y + 24 * pose.scale;

      tl.set(stamp, {
        x: tx + 44,
        y: ty - 38,
        rotation: -26,
        scale: 1.14,
        opacity: 0,
      })
        .to(stamp, {
          x: tx,
          y: ty,
          rotation: -9,
          scale: 1,
          opacity: 1,
          duration: 0.16,
          ease: 'power3.in',
        })
        .to(
          sheet,
          {
            y: pose.y + 3,
            duration: 0.07,
            ease: 'power2.in',
          },
          '<0.09',
        )
        .call(() => {
          if (!cancelled) setStampedCount(index + 1);
        })
        .to(sheet, {
          y: pose.y,
          duration: 0.14,
          ease: 'power2.out',
        })
        .to(
          stamp,
          {
            x: tx + 26,
            y: ty - 28,
            rotation: -22,
            opacity: 0,
            duration: 0.14,
            ease: 'power2.out',
          },
          '<',
        );
    }

    tl.to({}, { duration: 0.18 });

    return () => {
      cancelled = true;
      tl.kill();
    };
  }, [handoffStamping, safeCount, deckWidth]);

  return (
    <aside
      className="s04-desk-preview"
      aria-hidden="true"
      data-folio-versions={safeCount}
      data-folio-mode={generationMode}
      data-handoff-stamping={handoffStamping ? 'true' : 'false'}
    >
      <div className="s04-folio-tray" onPointerLeave={() => setHoveredIndex(null)}>
        <div ref={deckRef} className="s04-folio-deck">
          {FOLIO_SHEETS.map((sheet, index) => {
            const active = index < safeCount;
            const stamped = index < stampedCount;
            const order = isShuffleOnly || shuffleQuestions
              ? sheet.shuffleOrder.filter(i => i < lines) : [0, 1, 2];
            const rows = isShuffleOnly ? SOURCE_ROWS : sheet.aiRows;

            return (
              <div
                key={sheet.id}
                ref={(el) => {
                  sheetRefs.current[index] = el;
                }}
                className={`s04-folio-sheet${active ? ' is-active' : ''}${!handoffStamping && hoveredIndex === index ? ' is-hovered' : ''}${stamped ? ' is-stamped' : ''}`}
                data-folio-index={index + 1}
                onPointerEnter={() => {
                  if (active && !handoffStamping) setHoveredIndex(index);
                }}
              >
                <span className="s04-folio-tab" />
                <span className={`s04-sheet-approved-seal${stamped ? ' is-visible' : ''}`}>
                  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3.5 8.5 6.5 11.5 12.5 4.8" />
                  </svg>
                </span>
                <div className="s04-folio-sheet-head">
                  <strong>{active ? `Mã ${101 + index}` : ''}</strong>
                  <span className="s04-folio-mode-dot" />
                </div>
                <div className="s04-folio-rows">
                  {rows.slice(0, lines).map((row, lineIdx) => (
                    <div key={`${sheet.id}-${lineIdx}`} className="s04-desk-row"
                      style={{ transform: `translateY(${(order.indexOf(lineIdx) - lineIdx) * 100}%)` }}>
                      <span className={`s04-row-dot is-tone-${row.tone}`}>{lineIdx + 1}</span>
                      <span className={`s04-row-bar is-tone-${row.tone}`} style={{ width: row.width }} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {handoffStamping && (
            <div ref={stampRef} className="s04-handoff-stamp">
              <span className="s04-stamp-knob" />
              <span className="s04-stamp-neck" />
              <span className="s04-stamp-base" />
              <span className="s04-stamp-pad" />
            </div>
          )}
        </div>

      </div>
    </aside>
  );
}
