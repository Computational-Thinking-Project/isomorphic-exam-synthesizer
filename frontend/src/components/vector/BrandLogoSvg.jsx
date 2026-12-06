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
        {/* Mirrored / angled geometric E in warm ochre */}
        <path
          d="M12 18L46 31L26 42L47 50L14 66L9 56L28 46L10 38L30 29L9 23Z"
          fill={ochre}
        />
        <path
          d="M11 21L44 31L42 35L11 25Z"
          fill={ochreHighlight}
          opacity="0.85"
        />

        {/* Crossed ruler X in ink with tick marks */}
        <g>
          <path d="M59 16L69 11L103 58L93 64Z" fill={ink} />
          <path d="M92 12L102 17L68 64L58 58Z" fill={ink} />
          <g stroke={tick} strokeWidth="1.4" strokeLinecap="round" opacity="0.85">
            <line x1="65" y1="21" x2="70" y2="18" />
            <line x1="70" y1="28" x2="74" y2="25" />
            <line x1="75" y1="35" x2="80" y2="32" />
            <line x1="87" y1="51" x2="92" y2="48" />
            <line x1="92" y1="58" x2="97" y2="55" />
            <line x1="91" y1="20" x2="96" y2="23" />
            <line x1="86" y1="27" x2="91" y2="30" />
            <line x1="69" y1="51" x2="74" y2="54" />
            <line x1="64" y1="58" x2="69" y2="61" />
          </g>
        </g>

        {/* Bold V / inverted A in warm ochre */}
        <path
          d="M104 20L117 20L128 48L142 20L155 20L132 63L122 63Z"
          fill={ochre}
        />
        <path
          d="M104 20L117 20L128 48L122 63Z"
          fill={ochreHighlight}
          opacity="0.7"
        />

        {/* Geometric M in ink */}
        <path
          d="M148 63L153 19L165 19L179 44L194 19L206 19L211 63L199 63L196 36L183 58L175 58L162 36L159 63Z"
          fill={ink}
        />
      </g>

      {/* Bottom Emblem Wordmark: M I R Я (mirror O) Я */}
      <g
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
        <circle cx="174" cy="92" r="14.5" fill={`url(#${mirrorGradId})`} stroke={ink} strokeWidth="4.2" />
        <path d="M165 86L179 81L171 102L163 97Z" fill={`url(#${glintGradId})`} />
        <g transform="translate(215, 0) scale(-1, 1)">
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
        <linearGradient id={mirrorGradId} x1="162" y1="74" x2="188" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F3F2EE" />
          <stop offset="48%" stopColor="#D1CFC8" />
          <stop offset="100%" stopColor="#EEECE6" />
        </linearGradient>
        <linearGradient id={glintGradId} x1="164" y1="76" x2="186" y2="104" gradientUnits="userSpaceOnUse">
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
          <g transform="translate(68, 4)">{emblemMarkup}</g>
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
