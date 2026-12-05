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

const LENS_HEIGHT_PCT = 27.5;

function ExamSheetFace({ variant }) {
  const isMirror = variant === 'mirror';
  const rows = isMirror ? MIRROR_ROWS : ORIGINAL_ROWS;
  return (
    <div className={`epa-sheet epa-sheet--${variant}`}>
      <div className="epa-head">
        <div className="epa-dots">
          <span className="epa-dot epa-dot--1" />
          <span className="epa-dot epa-dot--2" />
          <span className="epa-dot epa-dot--3" />
        </div>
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

function PaperClipSvg({ layer }) {
  const isFront = layer === 'front';
  return (
    <svg
      className={`epa-clip epa-clip--${layer}`}
      viewBox="0 0 36 72"
      fill="none"
      aria-hidden="true"
    >
      {isFront ? (
        <>
          <path
            d="M12.5 23 L12.5 46 A5.5 5.5 0 0 0 23.5 46 L23.5 23"
            stroke="rgba(29, 24, 19, 0.18)"
            strokeWidth="4"
            strokeLinecap="round"
            transform="translate(1.1, 2)"
          />
          <path
            d="M12.5 18 A5.5 5.5 0 0 1 23.5 18 L23.5 46 A5.5 5.5 0 0 1 12.5 46 L12.5 18"
            stroke="#6C665E"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <path
            d="M12.5 18 A5.5 5.5 0 0 1 23.5 18 L23.5 46 A5.5 5.5 0 0 1 12.5 46 L12.5 18"
            stroke="#E2DED5"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path
            d="M5.5 32 L5.5 17 A12.5 12.5 0 0 1 30.5 17 L30.5 32"
            stroke="#5C564E"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <path
            d="M5.5 32 L5.5 17 A12.5 12.5 0 0 1 30.5 17 L30.5 32"
            stroke="#D2CCC1"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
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
        applyLens(40.2);
        return;
      }

      const isLogin = mode === 'login';
      const state = { top: isLogin ? 28 : 11.5 };
      applyLens(state.top);

      const master = gsap.timeline();
      const glint = stage.querySelector('.epa-lens-glint');
      const tl = gsap.timeline({
        repeat: -1,
        onUpdate: () => applyLens(state.top),
      });

      if (isLogin) {
        tl.to(state, { top: 54, duration: 2.8, ease: 'sine.inOut' })
          .to(state, { top: 28, duration: 2.8, ease: 'sine.inOut' });
      } else {
        tl.to(state, { top: 40.2, duration: 1.35, ease: 'power2.inOut' }, '+=0.9')
          .to(state, { top: 68.8, duration: 1.35, ease: 'power2.inOut' }, '+=1.0')
          .to(state, { top: 11.5, duration: 1.65, ease: 'power2.inOut' }, '+=1.0');
      }
      master.add(tl, 0);

      if (glint) {
        const glintLoop = gsap.timeline({ repeat: -1, yoyo: true });
        glintLoop.fromTo(
          glint,
          { xPercent: -24, opacity: 0.32 },
          { xPercent: 28, opacity: 0.78, duration: 3.6, ease: 'sine.inOut' },
        );
        master.add(glintLoop, 0);
      }

      timelineRef.current = master;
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
        style={{ '--lens-top': '40.2%', '--lens-bottom': '32.3%' }}
      >
        <div className="epa-shadow" />
        <div className="epa-back epa-back--far" />
        <div className="epa-back epa-back--near" />

        <PaperClipSvg layer="back" />
        <ExamSheetFace variant="original" />
        <ExamSheetFace variant="mirror" />
        <div className="epa-lens-glass">
          <div className="epa-lens-glint" />
        </div>
        <PaperClipSvg layer="front" />
      </div>
    </div>
  );
});

export default EntryPaperArtwork;
