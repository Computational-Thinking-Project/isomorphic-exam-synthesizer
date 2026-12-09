import '../styles/skeleton.css';

function normalizeSize(value) {
  return typeof value === 'number' ? `${value}px` : value;
}

export function SkeletonBlock({
  width = '100%',
  height = 16,
  radius = 8,
  className = '',
  style,
}) {
  const classes = className ? `atelier-skeleton-block ${className}` : 'atelier-skeleton-block';
  return (
    <span
      aria-hidden="true"
      className={classes}
      style={{
        width: normalizeSize(width),
        height: normalizeSize(height),
        borderRadius: normalizeSize(radius),
        ...style,
      }}
    />
  );
}

export function SkeletonText({
  lines = ['72%', '100%', '48%'],
  height = 13,
  gap = 8,
  radius = 6,
  className = '',
}) {
  const classes = className ? `atelier-skeleton-text ${className}` : 'atelier-skeleton-text';
  return (
    <div aria-hidden="true" className={classes} style={{ gap: normalizeSize(gap) }}>
      {lines.map((lineWidth, index) => (
        <SkeletonBlock
          key={`${index}-${lineWidth}`}
          width={lineWidth}
          height={height}
          radius={radius}
        />
      ))}
    </div>
  );
}

export function SkeletonRegion({
  label = 'Đang tải…',
  className = '',
  children,
}) {
  const classes = className ? `atelier-skeleton-region ${className}` : 'atelier-skeleton-region';
  return (
    <div
      className={classes}
      role="status"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="atelier-sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}
