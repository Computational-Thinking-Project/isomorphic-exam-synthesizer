import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const EMPTY_SLIDER = Object.freeze({ ready: false, animated: false, x: 0, y: 0, w: 0, h: 0 });

export default function Stage3VariantMirrorCard({
  questionNo,
  versionIndex,
  tabs,
  actions,
  children,
  contentKey,
  readable = true,
  slideDir = null,
  slideKind = null,
}) {
  const tablistRef = useRef(null);
  const hasMeasuredRef = useRef(false);
  const [slider, setSlider] = useState(EMPTY_SLIDER);

  const measureSlider = useCallback((animate = false) => {
    const list = tablistRef.current;
    if (!list) return;
    const buttons = Array.from(list.querySelectorAll('button') || []);
    const activeBtn = buttons.find(
      (btn) => btn.getAttribute('aria-selected') === 'true' || Number(btn.getAttribute('data-review-version')) === versionIndex,
    );
    const x = activeBtn ? Number(activeBtn.offsetLeft) : 0;
    const y = activeBtn ? Number(activeBtn.offsetTop) : 0;
    const w = activeBtn ? Number(activeBtn.offsetWidth) : 0;
    const h = activeBtn ? Number(activeBtn.offsetHeight) : 0;

    if (!activeBtn || !Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) {
      setSlider((prev) => (prev.ready ? EMPTY_SLIDER : prev));
      return;
    }

    const next = {
      ready: true,
      animated: Boolean(animate && hasMeasuredRef.current),
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      w,
      h,
    };
    hasMeasuredRef.current = true;
    setSlider((prev) => (
      prev.ready === next.ready
      && prev.animated === next.animated
      && prev.x === next.x
      && prev.y === next.y
      && prev.w === next.w
      && prev.h === next.h
        ? prev
        : next
    ));
  }, [versionIndex]);

  useLayoutEffect(() => {
    measureSlider(true);
  }, [measureSlider, tabs]);

  useEffect(() => {
    const list = tablistRef.current;
    if (!list) return undefined;
    const handleResize = () => measureSlider(false);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(handleResize) : null;
    ro?.observe(list);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', handleResize);
    }
    return () => {
      ro?.disconnect();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('resize', handleResize);
      }
    };
  }, [measureSlider]);

  return <section data-review-variant data-review-pose="mirror" data-s06-panel="variant-mirror" className="stage3-mirror-pose"
    aria-label="Biến thể đang đối chiếu">
    <div className="stage3-mirror-shell">
      <div className="stage3-read-panel stage3-variant-panel">
        <div className="stage3-mirror-specular" aria-hidden="true" />
        <div className="stage3-reading-veil" aria-hidden="true" />
        <div data-review-sweep className="stage3-review-sweep" aria-hidden="true" />
        <div data-review-mirror-content className="stage3-mirror-content" inert={readable ? undefined : ''} aria-hidden={readable ? undefined : true}>
        <div
          role="tablist"
          aria-label="Chọn mã đề"
          className="stage3-version-tabs"
          ref={tablistRef}
          data-slider-ready={slider.ready ? 'true' : 'false'}
          data-slider-animated={slider.animated ? 'true' : 'false'}
        >
          <span
            className="stage3-version-slider"
            aria-hidden="true"
            style={slider.ready ? { transform: `translate3d(${slider.x}px, ${slider.y}px, 0)`, width: `${slider.w}px`, height: `${slider.h}px` } : undefined}
          />
          {tabs}
        </div>
        <div role="tabpanel" id="stage3-variant-panel" aria-labelledby={`stage3-version-${versionIndex}`}
          tabIndex={0} className="stage3-panel-body" key={`${questionNo}-${versionIndex}`}>
          <div
            className="stage3-reading-content"
            key={contentKey}
            data-slide-dir={slideDir || undefined}
            data-slide-kind={slideDir && slideKind ? slideKind : undefined}
          >
            {children}
          </div>
        </div>
        <footer className="stage3-mirror-actions">{actions}</footer>
        </div>
      </div>
    </div>
  </section>;
}
