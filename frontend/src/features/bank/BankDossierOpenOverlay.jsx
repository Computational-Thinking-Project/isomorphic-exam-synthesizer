import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const PAPER_LINE_WIDTHS = ['82%', '94%', '76%', '88%', '68%', '90%', '60%'];

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Portal 3D book-open transition overlay anchored to the selected Hero binder on the 3D shelf.
 * Unmounts automatically after the choreography completes.
 */
export default function BankDossierOpenOverlay({ dossier, onDone }) {
  const totalMs = dossier?.totalMs ?? 600;
  const startedAt = dossier?.startedAt;

  const [initialElapsed] = useState(() => (
    typeof startedAt === 'number'
      ? Math.max(0, Math.min(totalMs, Math.round(nowMs() - startedAt)))
      : 0
  ));
  const remainingMs = Math.max(0, totalMs - initialElapsed);

  useEffect(() => {
    if (!dossier) return undefined;
    if (remainingMs <= 0) {
      onDone?.();
      return undefined;
    }
    const timer = setTimeout(() => {
      onDone?.();
    }, remainingMs);
    return () => clearTimeout(timer);
  }, [dossier, onDone, remainingMs]);

  if (!dossier || remainingMs <= 0) return null;
  const portalTarget = typeof document !== 'undefined' && document.body ? document.body : null;
  if (!portalTarget) return null;

  const rect = dossier.originRect;
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;

  const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720;

  const folioWidth = Math.min(vw - 48, 1200);
  const folioLeft = (vw - folioWidth) / 2;
  const bookCenterX = rect.left + rect.width / 2;
  const bookCenterY = rect.top + rect.height / 2;
  const targetCenterX = folioLeft + Math.min(folioWidth * 0.34, 340);
  const targetCenterY = Math.min(vh * 0.42, 340);
  const targetScale = Math.min(2.35, Math.max(1.45, 340 / Math.max(rect.width, 120)));

  const bookStyle = {
    '--open-x': `${Math.round(rect.left)}px`,
    '--open-y': `${Math.round(rect.top)}px`,
    '--open-w': `${Math.round(rect.width)}px`,
    '--open-h': `${Math.round(rect.height)}px`,
    '--open-dx': `${Math.round(targetCenterX - bookCenterX)}px`,
    '--open-dy': `${Math.round(targetCenterY - bookCenterY)}px`,
    '--open-scale': targetScale.toFixed(3),
    '--open-total-ms': `${totalMs}ms`,
    '--open-delay': `${-initialElapsed}ms`,
  };

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="bank-dossier-open-overlay"
      data-bank-id={dossier.bankItemId}
      data-binder-tone={dossier.tone || ''}
      style={{
        '--open-total-ms': `${totalMs}ms`,
        '--open-delay': `${-initialElapsed}ms`,
      }}
      className="bank-open-overlay"
    >
      <div className="bank-open-book" style={bookStyle}>
        <div className="bank-open-page">
          <div className="bank-open-page-head">
            <span className="bank-open-page-kicker">Đã phê duyệt lưu kho</span>
            <span className="bank-open-page-count">{dossier.versionCount ?? 0} mã đề</span>
          </div>
          <p className="bank-open-page-title">{dossier.displayName}</p>
          <div className="bank-open-page-lines">
            {PAPER_LINE_WIDTHS.map((width, index) => (
              <span key={index} className="bank-open-page-line" style={{ width }} />
            ))}
          </div>
        </div>

        <div className="bank-open-cover">
          <span className="bank-open-cover-spine" />
          <div className="bank-open-cover-body">
            <span className="bank-open-cover-kicker">Bộ đề lưu kho</span>
            <span className="bank-open-cover-title">{dossier.displayName}</span>
            <span className="bank-open-cover-meta">{dossier.versionCount ?? 0} mã đề</span>
          </div>
        </div>
      </div>
    </div>,
    portalTarget,
  );
}
