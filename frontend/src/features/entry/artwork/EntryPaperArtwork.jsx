import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

const ORIGINAL_ROWS = [
  { id: 'q1', tag: 'Câu 1', meta: 'Nghiệm: x₁ = 1 ; x₂ = 2', eq: 'x² - 3x + 2 = 0' },
  { id: 'q2', tag: 'Câu 2', meta: 'Điều kiện: x ≠ 2', eq: 'f(x) = (2x + 1) / (x - 2)' },
  { id: 'q3', tag: 'Câu 3', meta: 'Δ = 9 > 0', eq: '2x² - 5x + 2 = 0' },
];

const MIRROR_ROWS = [
  { id: 'q1', tag: 'Câu 1’', meta: 'Nghiệm: x₁ = 2 ; x₂ = 3', eq: 'x² - 5x + 6 = 0' },
  { id: 'q2', tag: 'Câu 2’', meta: 'Điều kiện: x ≠ -4', eq: 'f(x) = (3x - 1) / (x + 4)' },
  { id: 'q3', tag: 'Câu 3’', meta: 'Δ = 25 > 0', eq: '3x² - 7x + 2 = 0' },
];

const LENS_HEIGHT_PCT = 29;

function ExamSheetFace({ variant }) {
  const isMirror = variant === 'mirror';
  const rows = isMirror ? MIRROR_ROWS : ORIGINAL_ROWS;
  return (
    <div className={`epa-sheet epa-sheet--${variant}`}>
      <div className="epa-head">
        <span className={`epa-pill epa-pill--${variant}`}>
          {isMirror ? 'MÃ 102' : 'ĐỀ GỐC'}
        </span>
        <span className="epa-subject">
          {isMirror ? 'Biến thể đồng cấu' : 'Toán Đại số'}
        </span>
        <span className="epa-head-right">
          {isMirror ? 'Đã duyệt cấu trúc' : '3 câu mẫu'}
        </span>
      </div>
      <div className="epa-divider" />
      <div className="epa-rows">
        {rows.map((row) => (
          <div key={row.id} className="epa-row">
            <div className="epa-row-top">
              <span className="epa-row-tag">{row.tag}</span>
              <span className="epa-row-meta">{row.meta}</span>
            </div>
            <div className="epa-row-eq">{row.eq}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Mirror Lens artwork for S00 / S01 rendered in native DOM + CSS `clip-path` + GSAP.
 * Upright `0deg` foreground sheets guarantee razor-sharp ClearType typography at 100%-400% zoom,
 * while outer `shellRef` preserves `mountEntryPaper` (`780ms` FLIP) and `visibleEntryRect` (`S01 -> S02`).
 */
const EntryPaperArtwork = forwardRef(function EntryPaperArtwork(
  { mode = 'hero', reducedMotion = false, className = 'entry-paper' },
  ref,
) {
  const shellRef = useRef(null);
  const stageRef = useRef(null);
  const timelineRef = useRef(null);
  const intersectingRef = useRef(true);

  const canAnimateInBrowser = typeof window !== 'undefined'
    && typeof window.getComputedStyle === 'function';

  useImperativeHandle(ref, () => shellRef.current, []);

  const syncPlayback = useCallback(() => {
    const tl = timelineRef.current;
    if (!tl) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (reducedMotion || hidden || !intersectingRef.current) tl.pause();
    else tl.resume();
  }, [reducedMotion]);

  useEffect(() => {
    if (!canAnimateInBrowser) return undefined;
    const node = stageRef.current;
    if (!node) return undefined;

    const observer = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          intersectingRef.current = entries.some((entry) => entry.isIntersecting);
          syncPlayback();
        })
      : null;
    observer?.observe(node);

    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [canAnimateInBrowser, syncPlayback]);

  useGSAP(
    () => {
      timelineRef.current = null;
      const stage = stageRef.current;
      if (!canAnimateInBrowser || !stage) return;

      const applyLens = (topPct) => {
        const bottomPct = Math.max(0, 100 - topPct - LENS_HEIGHT_PCT);
        stage.style.setProperty('--lens-top', `${topPct.toFixed(2)}%`);
        stage.style.setProperty('--lens-bottom', `${bottomPct.toFixed(2)}%`);
      };

      if (reducedMotion) {
        applyLens(41.2);
        return;
      }

      const isLogin = mode === 'login';
      const state = { top: isLogin ? 32 : 16.5 };
      applyLens(state.top);

      const glint = stage.querySelector('.epa-lens-glint');
      const tl = gsap.timeline({
        repeat: -1,
        onUpdate: () => applyLens(state.top),
      });

      if (isLogin) {
        tl.to(state, { top: 52, duration: 2.8, ease: 'sine.inOut' })
          .to(state, { top: 32, duration: 2.8, ease: 'sine.inOut' });
      } else {
        tl.to(state, { top: 41.2, duration: 1.35, ease: 'power2.inOut' }, '+=0.9')
          .to(state, { top: 66.2, duration: 1.35, ease: 'power2.inOut' }, '+=1.0')
          .to(state, { top: 16.5, duration: 1.65, ease: 'power2.inOut' }, '+=1.0');
      }

      if (glint) {
        const glintLoop = gsap.timeline({ repeat: -1, yoyo: true });
        glintLoop.fromTo(
          glint,
          { xPercent: -24, opacity: 0.32 },
          { xPercent: 28, opacity: 0.78, duration: 3.6, ease: 'sine.inOut' },
        );
        tl.add(glintLoop, 0);
      }

      timelineRef.current = tl;
      syncPlayback();
    },
    {
      scope: canAnimateInBrowser ? stageRef : undefined,
      dependencies: [canAnimateInBrowser, mode, reducedMotion],
      revertOnUpdate: true,
    },
  );

  return (
    <div
      ref={shellRef}
      className={className}
      aria-hidden="true"
      data-paper-artwork="dom"
    >
      <div
        ref={stageRef}
        className="epa-stage"
        style={{ '--lens-top': '41.2%', '--lens-bottom': '29.8%' }}
      >
        <div className="epa-shadow" />
        <div className="epa-back epa-back--far" />
        <div className="epa-back epa-back--near" />

        <ExamSheetFace variant="original" />
        <ExamSheetFace variant="mirror" />

        <div className="epa-lens-frame">
          <div className="epa-lens-glint" />
          <div className="epa-lens-scan" />
          <span className="epa-lens-pill">Gương đồng cấu - Mã 102</span>
        </div>
      </div>
    </div>
  );
});

export default EntryPaperArtwork;
