import { clampFanSheetCount } from './bankShelfModel.js';

function resolveSheetTransform(index, total, compact) {
  if (total <= 1) {
    return { x: 0, rot: 0 };
  }
  const mid = (total - 1) / 2;
  const offset = index - mid;
  const stepX = compact ? 5 : 7;
  const stepRot = compact ? 5.5 : 7.5;
  return {
    x: Number((offset * stepX).toFixed(2)),
    rot: Number((offset * stepRot).toFixed(2)),
  };
}

/**
 * Pure CSS stacked mini paper sheets showing version density (1..5 sheets).
 */
export default function BankMiniPaperFan({
  count = 0,
  tone = '',
  compact = false,
  className = '',
}) {
  const sheetCount = clampFanSheetCount(count);
  const renderCount = sheetCount > 0 ? sheetCount : 1;
  const isEmpty = sheetCount === 0;

  const classes = [
    'bank-mini-fan',
    compact ? 'bank-mini-fan--compact' : '',
    tone ? `bank-mini-fan--${tone}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      aria-hidden="true"
      data-testid="bank-mini-paper-fan"
      data-sheet-count={sheetCount}
      data-binder-tone={tone || undefined}
      className={classes}
    >
      {Array.from({ length: renderCount }, (_, index) => {
        const { x, rot } = resolveSheetTransform(index, renderCount, compact);
        return (
          <span
            key={index}
            className={`bank-mini-sheet${isEmpty ? ' bank-mini-sheet--empty' : ''}`}
            style={{
              '--fan-x': `${x}px`,
              '--fan-rot': `${rot}deg`,
              zIndex: index + 1,
            }}
          />
        );
      })}
    </span>
  );
}
