import BrandLogoSvg from './vector/BrandLogoSvg.jsx';

export default function BrandLogo({
  size = 'md',
  variant = 'default',
  className = '',
}) {
  // Exact aspect ratio matching viewBox 594 x 128.
  const sizeClasses =
    size === 'sm'
      ? 'w-[180px] sm:w-[210px]'
      : size === 'lg'
        ? 'w-[260px] sm:w-[320px] md:w-[360px]'
        : 'w-[210px] sm:w-[250px] md:w-[270px]';

  return (
    <div
      className={`relative inline-block select-none overflow-hidden ${sizeClasses} aspect-[594/128] shrink-0 ${className}`}
      role="img"
      aria-label="EXAM MIRROR"
    >
      <BrandLogoSvg
        className="h-full w-full block pointer-events-none select-none"
        variant={variant}
        aria-hidden="true"
      />
    </div>
  );
}
