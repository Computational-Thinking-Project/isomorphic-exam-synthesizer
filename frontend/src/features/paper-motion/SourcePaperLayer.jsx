import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { mountSourceTrayPlacement } from './sourcePaperLayout.js';

gsap.registerPlugin(useGSAP);

export const SOURCE_TRAY_TRANSITION_MS = 1050;

export function computeFolderDrop(depth, hoveredIndex) {
  if (hoveredIndex === null || hoveredIndex === undefined) return 0;
  const delta = depth - hoveredIndex;
  if (delta === 0) return 18;
  if (delta === 1) return 8;
  if (delta === 2) return 3;
  return 0;
}

const TRAY_FOLDERS = [
  { id: 'tray-linen', tone: 'linen', tabLeft: '4%', depth: 0 },
  { id: 'tray-sage', tone: 'sage', tabLeft: '21%', depth: 1 },
  { id: 'tray-cobalt', tone: 'cobalt', tabLeft: '39%', depth: 2, incoming: true },
  { id: 'tray-amber', tone: 'amber', tabLeft: '57%', depth: 3 },
  { id: 'tray-terracotta', tone: 'terracotta', tabLeft: '75%', depth: 4 },
];

function readReducedMotion() {
  return typeof window !== 'undefined'
    && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

/**
 * Paper Atelier S03 DOM Artwork:
 * Warm Wooden Archival Desk Intake Tray holding 5 staggered folders + manuscript sheets.
 * Mirrors S02's walnut wood, brushed brass nameplate, and dossier tones.
 */
export default function SourcePaperLayer({ hostRef, transition, onComplete, onRect }) {
  const shellRef = useRef(null);
  const stageRef = useRef(null);
  const timelineRef = useRef(null);
  const intersectingRef = useRef(true);
  const completedKeyRef = useRef(null);

  const reducedMotion = readReducedMotion();
  const canAnimateInBrowser = typeof window !== 'undefined'
    && typeof window.getComputedStyle === 'function';
  const requested = Boolean(transition && !transition.instant && !reducedMotion);
  const [transitioning, setTransitioning] = useState(requested);
  const [hoveredIndex, setHoveredIndex] = useState(null);

  useEffect(() => {
    setTransitioning(requested);
    if (requested) setHoveredIndex(null);
  }, [requested]);

  const activeHover = transitioning || reducedMotion ? null : hoveredIndex;

  const handleRect = useCallback(
    (rect) => {
      onRect?.(rect);
    },
    [onRect],
  );

  const notifyComplete = useCallback(() => {
    setTransitioning(false);
    const key = transition?.key ?? '__static__';
    if (completedKeyRef.current === key) return;
    completedKeyRef.current = key;
    onComplete?.();
  }, [transition, onComplete]);

  const syncPlayback = useCallback(() => {
    const tl = timelineRef.current;
    if (!tl) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (reducedMotion || hidden || !intersectingRef.current) tl.pause();
    else tl.resume();
  }, [reducedMotion]);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const host = hostRef?.current || shell?.parentElement;
    if (!shell || !host) return undefined;
    return mountSourceTrayPlacement({
      host,
      element: shell,
      onRect: handleRect,
    });
  }, [hostRef, handleRect]);

  useEffect(() => {
    if (!requested) return undefined;
    const remaining = Math.max(0, transition.startedAt + SOURCE_TRAY_TRANSITION_MS + 120 - performance.now());
    const timer = setTimeout(notifyComplete, remaining);
    return () => clearTimeout(timer);
  }, [requested, transition, notifyComplete]);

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
      if (!canAnimateInBrowser || reducedMotion || !stageRef.current) return;

      const root = stageRef.current;
      const tray = root.querySelector('.sit-tray');
      const staticFolders = Array.from(root.querySelectorAll('.sit-folder:not(.sit-folder--incoming)'));
      const incomingFolder = root.querySelector('.sit-folder--incoming');
      const glint = root.querySelector('.sit-nameplate-glint');

      const master = gsap.timeline();

      if (requested) {
        if (tray) {
          master.fromTo(
            tray,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.44, ease: 'power2.out' },
            0,
          );
        }
        if (staticFolders.length) {
          master.fromTo(
            staticFolders,
            { y: 16, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.42, stagger: 0.035, ease: 'power2.out' },
            0.06,
          );
        }
        if (incomingFolder) {
          master.fromTo(
            incomingFolder,
            { y: -48, scale: 1.03, opacity: 0 },
            { y: 0, scale: 1, opacity: 1, duration: 0.72, ease: 'power3.out' },
            0.18,
          );
        }

        master.call(
          () => {
            gsap.set([tray, ...staticFolders, incomingFolder].filter(Boolean), {
              clearProps: 'transform,opacity',
            });
            notifyComplete();
          },
          null,
          SOURCE_TRAY_TRANSITION_MS / 1000,
        );
      }

      if (glint) {
        const ambient = gsap.timeline({ repeat: -1, yoyo: true });
        ambient.fromTo(
          glint,
          { xPercent: -45, opacity: 0.25 },
          { xPercent: 55, opacity: 0.8, duration: 4.8, ease: 'sine.inOut' },
        );
        master.add(ambient, requested ? SOURCE_TRAY_TRANSITION_MS / 1000 : 0);
      }

      timelineRef.current = master;
      syncPlayback();
    },
    {
      scope: canAnimateInBrowser ? stageRef : undefined,
      dependencies: [canAnimateInBrowser, requested, reducedMotion, transition],
      revertOnUpdate: true,
    },
  );

  const isPlaying = requested && transitioning;

  return (
    <div
      ref={shellRef}
      className="source-paper-layer"
      aria-hidden="true"
      data-source-artwork="dom"
      data-source-paper={isPlaying ? '' : undefined}
      data-source-paper-phase={isPlaying ? 'playing' : 'still'}
      data-source-paper-still={!isPlaying ? '' : undefined}
      data-source-transitioning={transitioning ? 'true' : undefined}
      style={{ visibility: 'hidden' }}
    >
      <div ref={stageRef} className="sit-stage">
        <div className="sit-tray">
          <div className="sit-floor-shadow" />
          <div className="sit-backwall" />
          <div className="sit-side sit-side--left" />
          <div className="sit-side sit-side--right" />

          <div className="sit-folders" onPointerLeave={() => setHoveredIndex(null)}>
            {TRAY_FOLDERS.map((folder) => {
              const drop = computeFolderDrop(folder.depth, activeHover);
              const sheetDrop = activeHover === folder.depth ? 4 : 0;
              const folderClasses = [
                'sit-folder',
                `sit-folder--${folder.tone}`,
                folder.incoming ? 'sit-folder--incoming' : '',
              ]
                .filter(Boolean)
                .join(' ');

              const activateHover = () => {
                if (!transitioning && !reducedMotion) {
                  setHoveredIndex((prev) => (prev === folder.depth ? prev : folder.depth));
                }
              };

              return (
                <div
                  key={folder.id}
                  className="sit-folder-slot"
                  data-hovered={activeHover === folder.depth ? 'true' : undefined}
                  onPointerEnter={activateHover}
                  onPointerMove={activateHover}
                  style={{
                    '--folder-depth': folder.depth,
                    '--tab-left': folder.tabLeft,
                    '--sit-drop': `${drop}px`,
                    '--sit-sheet-drop': `${sheetDrop}px`,
                  }}
                >
                  <div className={folderClasses}>
                    <span className="sit-tab">
                      <span className="sit-tab-bar" />
                    </span>
                    <div className="sit-sheet">
                      <span />
                      <span />
                    </div>
                    <div className="sit-pocket">
                      <span className="sit-pocket-stripe" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="sit-front">
            <div className="sit-front-top" />
            <div className="sit-front-face">
              <div className="sit-nameplate">
                <span>TIẾP NHẬN ĐỀ</span>
                <div className="sit-nameplate-glint" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
