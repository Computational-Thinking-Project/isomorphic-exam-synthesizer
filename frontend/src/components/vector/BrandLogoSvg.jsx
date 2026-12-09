import { useId } from 'react';

export default function BrandLogoSvg({ className = '', variant = 'default', layout = 'horizontal', ...props }) {
  const uid = useId().replace(/:/g, '');
  const mirrorGradId = `em-mirror-${uid}`;
  const glintGradId = `em-glint-${uid}`;
  const reflectGradId = `em-reflect-${uid}`;
  const isLight = variant === 'light';
  const isWarm = variant === 'warm';
  const isStacked = layout === 'stacked';

  const ink = isLight ? '#FBF7EE' : isWarm ? '#332418' : '#332E29';
  const wordmark = isLight ? '#FBF7EE' : isWarm ? '#2A1E15' : '#1D1813';
  const tick = isLight ? '#3D291A' : isWarm ? '#F7F3E8' : '#FBF7EE';
  const ochre = isLight ? '#E6AD5C' : '#9A5B13';
  const ochreHighlight = isLight ? '#F0BF78' : isWarm ? '#B46F22' : '#AA6627';
  const reflectStops = isLight
    ? [
        { offset: '0%', color: '#FFFFFF', opacity: '0.62' },
        { offset: '55%', color: '#FFFFFF', opacity: '0.32' },
        { offset: '100%', color: '#FFFFFF', opacity: '0.16' },
      ]
    : isWarm
      ? [
          { offset: '0%', color: '#6F5A45', opacity: '0.48' },
          { offset: '55%', color: '#8A735C', opacity: '0.22' },
          { offset: '100%', color: '#B5A089', opacity: '0.04' },
        ]
      : [
          { offset: '0%', color: '#ACA394', opacity: '0.55' },
          { offset: '100%', color: '#DDD6C8', opacity: '0.15' },
        ];

  const emblemMarkup = (
    <>
      {/* Geometric Emblem (E X V M) */}
      <g id="emblem-top">
        {/* Scaled E and X group: slightly smaller while staying larger than V and M */}
        <g transform="translate(9.2, 4.5) scale(0.91)">
          {/* Mirrored / angled geometric E in warm ochre */}
          <g transform="translate(6.5, 0)">
            <path
              d="M12.5 14.5L48 29L48 35.5L32 41L48 48.5L48 55.5L13 66.5L8.5 57L27 49.5L11.5 46.5L8.5 39L29 30.5L8.5 23.5Z"
              fill={ochre}
            />
          </g>

          {/* Crossed ruler X in ink with tick marks (top / ruler passes over \ ruler) */}
          <g>
            <path d="M58.5 16L68.5 11L102.5 59L92.5 64Z" fill={ink} />
            <g stroke={tick} strokeWidth="1.5" strokeLinecap="round" opacity="0.85">
              <line x1="62.1" y1="20.6" x2="65.9" y2="17.9" />
              <line x1="65.5" y1="25.4" x2="69.3" y2="22.7" />
              <line x1="68.9" y1="30.2" x2="72.7" y2="27.5" />
              <line x1="72.3" y1="35.0" x2="76.1" y2="32.3" />
              <line x1="82.5" y1="49.4" x2="86.3" y2="46.7" />
              <line x1="85.9" y1="54.2" x2="89.7" y2="51.5" />
              <line x1="89.3" y1="59.0" x2="93.1" y2="56.3" />
            </g>
            <path d="M102.5 16L92.5 11L58.5 59L68.5 64Z" fill={ink} />
            <g stroke={tick} strokeWidth="1.5" strokeLinecap="round" opacity="0.85">
              <line x1="98.9" y1="20.6" x2="95.1" y2="17.9" />
              <line x1="95.5" y1="25.4" x2="91.7" y2="22.7" />
              <line x1="92.1" y1="30.2" x2="88.3" y2="27.5" />
              <line x1="88.7" y1="35.0" x2="84.9" y2="32.3" />
              <line x1="85.3" y1="39.8" x2="81.5" y2="37.1" />
              <line x1="81.9" y1="44.6" x2="78.1" y2="41.9" />
              <line x1="78.5" y1="49.4" x2="74.7" y2="46.7" />
              <line x1="75.1" y1="54.2" x2="71.3" y2="51.5" />
              <line x1="71.7" y1="59.0" x2="67.9" y2="56.3" />
            </g>
          </g>
        </g>

        {/* Bold V / inverted A in warm ochre with top-left head cut parallel to X */}
        <path
          d="M101.8 31.6L110 20L121 48L135 20L148 20L125 63L115 63Z"
          fill={ochre}
        />
        <path
          d="M101.8 31.6L110 20L121 48L115 63Z"
          fill={ochreHighlight}
          opacity="0.7"
        />

        {/* Geometric M in ink: slanted first stroke parallel to V, symmetric inner strokes, vertical final stroke */}
        <path
          d="M132.5 63L156 19L162.5 19L174.4 41.2L186.2 19L200 19L200 63L189 63L189 36L177.3 58L171.4 58L159.6 35.8L145 63Z"
          fill={ink}
        />
      </g>

      {/* Bottom Emblem Wordmark: M I R Я (mirror O) Я */}
      <g
        id="emblem-bottom"
        transform="translate(2, 0)"
        fill={ink}
        fontFamily="Georgia, 'Times New Roman', serif"
        fontSize="27"
        fontWeight="600"
      >
        <text x="16" y="102" fontStyle="normal">M</text>
        <text x="53" y="102">I</text>
        <text x="76" y="102">R</text>
        <g transform="translate(132, 0) scale(-1, 1)">
          <text x="0" y="102">R</text>
        </g>
        {/* Warm silver circular mirror O */}
        <g transform="translate(-16, 0)">
          <circle cx="174" cy="92.5" r="11" fill={`url(#${mirrorGradId})`} stroke={ink} strokeWidth="3.6" />
          <path d="M167.0 87.7L177.6 83.9L171.8 100.0L165.7 96.2Z" fill={`url(#${glintGradId})`} />
        </g>
        <g transform="translate(203, 0) scale(-1, 1)">
          <text x="0" y="102">R</text>
        </g>
      </g>
    </>
  );

  return (
    <svg
      viewBox={isStacked ? '0 0 360 228' : '0 0 594 128'}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      data-brand-variant={variant}
      data-brand-layout={layout}
      {...props}
    >
      <defs>
        <linearGradient id={mirrorGradId} x1="163" y1="81" x2="185" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F3F2EE" />
          <stop offset="48%" stopColor="#D1CFC8" />
          <stop offset="100%" stopColor="#EEECE6" />
        </linearGradient>
        <linearGradient id={glintGradId} x1="164" y1="82" x2="183" y2="102" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient
          id={reflectGradId}
          x1="0"
          y1={isStacked ? '170' : '0'}
          x2="0"
          y2={isStacked ? '144' : '34'}
          gradientUnits="userSpaceOnUse"
        >
          {reflectStops.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
          ))}
        </linearGradient>
      </defs>

      {isStacked ? (
        <>
          <g transform="translate(68.5, 4)">{emblemMarkup}</g>
          <line x1="56" y1="126" x2="304" y2="126" stroke={ink} strokeWidth="1.4" opacity="0.38" />
          <g fontFamily="Georgia, 'Times New Roman', serif" fontSize="34" letterSpacing="2" textAnchor="middle">
            <text x="180" y="168" fill={wordmark} fontWeight="500">
              EXAM MIRROR
            </text>
            <g transform="translate(0, 344) scale(1, -1)">
              <text x="180" y="170" fill={`url(#${reflectGradId})`} fontWeight="500">
                EXAM MIRROR
              </text>
            </g>
          </g>
        </>
      ) : (
        <>
          {emblemMarkup}

          {/* Center vertical hairline divider */}
          <line x1="238" y1="12" x2="238" y2="116" stroke={ink} strokeWidth="1.8" />

          {/* Right Wordmark + Mirror Reflection */}
          <g fontFamily="Georgia, 'Times New Roman', serif" fontSize="42" letterSpacing="1.5">
            <text x="260" y="65" fill={wordmark} fontWeight="500">
              EXAM MIRROR
            </text>
            <g transform="translate(0, 140) scale(1, -1)">
              <text x="260" y="68" fill={`url(#${reflectGradId})`} fontWeight="500">
                EXAM MIRROR
              </text>
            </g>
          </g>
        </>
      )}
    </svg>
  );
}
