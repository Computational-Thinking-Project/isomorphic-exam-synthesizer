import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { S03_WORKSPACE_MODES } from './s03WorkspaceState.js';

function isReducedMotion() {
  return typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function canAnimateDom() {
  return typeof window !== 'undefined'
    && typeof window.getComputedStyle === 'function'
    && !isReducedMotion();
}

function readBox(element) {
  if (!element || typeof element.getBoundingClientRect !== 'function') return null;
  const rect = element.getBoundingClientRect();
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * Coordinates S03 Adaptive Workspace transitions:
 * - Upload -> Review: FLIP paper reveal (450ms) + reader reveal (280ms)
 *   + navigator slide (260ms) + first-viewport question stagger (35ms/item)
 * - Review -> Preparation: Sidebar Paper Swap (280ms) keeping reader & scroll steady
 */
export function useS03PaperMotion({
  workspaceMode,
  uploadPaperRef,
  readerCardRef,
  sidebarRef,
}) {
  const prevModeRef = useRef(workspaceMode);
  const capturedUploadBoxRef = useRef(null);

  if (prevModeRef.current === S03_WORKSPACE_MODES.UPLOAD && workspaceMode !== S03_WORKSPACE_MODES.UPLOAD) {
    // Upload form unmounts on mode change; keep the last box captured during upload.
  } else if (workspaceMode === S03_WORKSPACE_MODES.UPLOAD) {
    const liveBox = readBox(uploadPaperRef?.current);
    if (liveBox) capturedUploadBoxRef.current = liveBox;
  }

  useLayoutEffect(() => {
    const previousMode = prevModeRef.current;
    prevModeRef.current = workspaceMode;

    if (!canAnimateDom()) {
      if (workspaceMode !== S03_WORKSPACE_MODES.UPLOAD) {
        capturedUploadBoxRef.current = null;
      }
      return undefined;
    }

    const fromBox = capturedUploadBoxRef.current;
    if (previousMode === S03_WORKSPACE_MODES.UPLOAD && workspaceMode === S03_WORKSPACE_MODES.REVIEW) {
      capturedUploadBoxRef.current = null;
      const readerCard = readerCardRef?.current;
      const sidebar = sidebarRef?.current;
      if (!readerCard) return undefined;

      const ctx = gsap.context(() => {
        const toBox = readBox(readerCard);
        if (fromBox && toBox) {
          const dx = fromBox.left - toBox.left;
          const dy = fromBox.top - toBox.top;
          const sx = Math.max(0.65, Math.min(1.2, fromBox.width / toBox.width));
          const sy = Math.max(0.55, Math.min(1.2, fromBox.height / toBox.height));
          gsap.fromTo(
            readerCard,
            {
              x: dx,
              y: dy,
              scaleX: sx,
              scaleY: sy,
              opacity: 0.72,
              transformOrigin: 'top left',
            },
            {
              x: 0,
              y: 0,
              scaleX: 1,
              scaleY: 1,
              opacity: 1,
              duration: 0.45,
              ease: 'power3.out',
              clearProps: 'transform,opacity,transformOrigin',
            },
          );
        } else {
          gsap.fromTo(
            readerCard,
            { y: 14, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.28,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
            },
          );
        }

        const readerBody = readerCard.querySelector('[data-s03-reader-body]');
        if (readerBody) {
          gsap.fromTo(
            readerBody,
            { opacity: 0, y: 8 },
            {
              opacity: 1,
              y: 0,
              duration: 0.28,
              delay: 0.08,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
            },
          );
        }

        const nav = sidebar?.querySelector('[data-s03-navigator]');
        if (nav) {
          gsap.fromTo(
            nav,
            { opacity: 0, x: -12 },
            {
              opacity: 1,
              x: 0,
              duration: 0.26,
              delay: 0.1,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
            },
          );
        }

        // Stagger only the first viewport questions (max 6) at 35ms/item
        const visibleQuestions = Array.from(
          readerCard.querySelectorAll('[data-question-id]'),
        ).slice(0, 6);
        if (visibleQuestions.length > 0) {
          gsap.fromTo(
            visibleQuestions,
            { opacity: 0, y: 10 },
            {
              opacity: 1,
              y: 0,
              duration: 0.24,
              stagger: 0.035,
              delay: 0.12,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
            },
          );
        }
      });

      return () => ctx.revert();
    }

    if (previousMode === S03_WORKSPACE_MODES.REVIEW && workspaceMode === S03_WORKSPACE_MODES.PREPARATION) {
      const swapTarget = sidebarRef?.current?.querySelector('[data-s03-paper-swap]');
      if (!swapTarget) return undefined;
      const ctx = gsap.context(() => {
        gsap.fromTo(
          swapTarget,
          { opacity: 0, y: 10, scale: 0.985 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.3,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
        );
      });
      return () => ctx.revert();
    }

    return undefined;
  }, [workspaceMode, readerCardRef, sidebarRef]);

  return {
    captureUploadRect() {
      const box = readBox(uploadPaperRef?.current);
      if (box) capturedUploadBoxRef.current = box;
    },
  };
}
