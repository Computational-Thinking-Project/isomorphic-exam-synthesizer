import BrandLogoSvg from './vector/BrandLogoSvg.jsx';

export default function BrandLogo({
  size = 'md',
  variant = 'default',
  layout = 'horizontal',
  className = '',
}) {
  const isStacked = layout === 'stacked';
  // Exact aspect ratio matching viewBox (594x128 horizontal, 360x228 stacked).
  const sizeClasses = isStacked
    ? size === 'sm'
      ? 'w-[148px] sm:w-[168px]'
      : size === 'lg'
        ? 'w-[216px] sm:w-[240px]'
        : 'w-[176px] sm:w-[196px]'
    : size === 'sm'
      ? 'w-[180px] sm:w-[210px]'
      : size === 'lg'
        ? 'w-[260px] sm:w-[320px] md:w-[360px]'
        : 'w-[210px] sm:w-[250px] md:w-[270px]';
  const aspectClass = isStacked ? 'aspect-[360/228]' : 'aspect-[594/128]';

  return (
    <div
      className={`relative inline-block select-none overflow-hidden ${sizeClasses} ${aspectClass} shrink-0 ${className}`}
      role="img"
      aria-label="EXAM MIRROR"
    >
      <BrandLogoSvg
        className="h-full w-full block pointer-events-none select-none"
        variant={variant}
        layout={layout}
        aria-hidden="true"
      />
    </div>
  );
}
