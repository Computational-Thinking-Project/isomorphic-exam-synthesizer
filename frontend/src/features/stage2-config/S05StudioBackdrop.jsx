import { normalizeArtworkVersions } from './s05MirrorGeometry.js';

const PERSPECTIVE_RAYS = Object.freeze([
  -980, -680, -450, -270, -135, 0, 135, 270, 450, 680, 980,
]);

const DEPTH_HORIZONTALS = Object.freeze([22, 54, 98, 156, 232, 326]);

const RULER_MAJOR_INDEXES = new Set([0, 4, 8, 12, 16]);
const RULER_MARKS = Object.freeze(
  Array.from({ length: 17 }, (_, index) => ({
    id: index,
    major: RULER_MAJOR_INDEXES.has(index),
  })),
);

const VARIANT_BAR_PRESETS = Object.freeze([
  ['88%', '64%', '78%', '52%'],
  ['74%', '92%', '56%', '84%'],
  ['90%', '58%', '82%', '68%'],
  ['66%', '84%', '92%', '54%'],
]);

const FAN_CONNECTOR_END_Y = Object.freeze({
  1: [60],
  2: [38, 82],
  3: [26, 60, 94],
  4: [20, 46, 74, 100],
});

function buildVariantFanSlots(count) {
  if (count === 1) {
    return [{ index: 0, angle: 0, x: 0, y: 0, z: 1 }];
  }
  const mid = (count - 1) * 0.5;
  return Array.from({ length: count }, (_, index) => {
    const offset = index - mid;
    return {
      index,
      angle: Number((offset * 5.2).toFixed(2)),
      x: Math.round(offset * 14),
      y: Math.round(offset * 10),
      z: index + 1,
    };
  });
}

export default function S05StudioBackdrop({
  reduced = false,
  paused = false,
  complete = false,
  generationMode = 'ai_generation',
  numVersions = null,
}) {
  const safeMode = generationMode === 'shuffle_only' ? 'shuffle_only' : 'ai_generation';
  const safeVersions = normalizeArtworkVersions(numVersions);
  const fanSlots = buildVariantFanSlots(safeVersions);
  const rightConnectorTargets = FAN_CONNECTOR_END_Y[safeVersions] || FAN_CONNECTOR_END_Y[3];

  return (
    <div
      className="s05-studio-backdrop"
      aria-hidden="true"
      data-s05-backdrop="atelier-studio"
      data-s05-mode={safeMode}
      data-s05-paused={paused ? 'true' : 'false'}
      data-s05-complete={complete ? 'true' : 'false'}
      data-s05-reduced={reduced ? 'true' : 'false'}
    >
      <div className="s05-studio-wall" />
      <div className="s05-studio-desk" />
      <div className="s05-studio-horizon" />

      <div className="s05-studio-sunbeams">
        <span className="s05-sunbeam s05-sunbeam-primary" />
        <span className="s05-sunbeam s05-sunbeam-secondary" />
        <span className="s05-sunbeam s05-sunbeam-rim" />
      </div>
      <div className="s05-studio-sheen" />

      <div className="s05-studio-flow" data-flow-versions={safeVersions}>
        <div className="s05-flow-column s05-flow-column-left">
          <div className="s05-blueprint-sheet s05-blueprint-source">
            <div className="s05-blueprint-head">
              <span className="s05-blueprint-label">ĐỀ GỐC</span>
              <span className="s05-blueprint-code">00</span>
            </div>
            <div className="s05-blueprint-bars">
              <span className="s05-blueprint-bar" style={{ width: '92%' }} />
              <span className="s05-blueprint-bar" style={{ width: '70%' }} />
              <span className="s05-blueprint-bar" style={{ width: '84%' }} />
              <span className="s05-blueprint-bar" style={{ width: '58%' }} />
            </div>
            <div className="s05-blueprint-foot">
              <span className="s05-blueprint-glyph">f(x)</span>
            </div>
          </div>

          <svg
            className="s05-flow-connector s05-flow-connector-left"
            viewBox="0 0 120 80"
            preserveAspectRatio="none"
          >
            <circle cx="8" cy="40" r="3.2" className="s05-flow-node" />
            <path d="M 11 40 C 48 40, 74 40, 111 40" className="s05-flow-dash" />
            <path d="M 105 34 L 113 40 L 105 46" className="s05-flow-chevron" />
          </svg>
        </div>

        <div className="s05-flow-column s05-flow-column-right">
          <svg
            className="s05-flow-connector s05-flow-connector-right"
            viewBox="0 0 120 120"
            preserveAspectRatio="none"
          >
            <circle cx="7" cy="60" r="2.8" className="s05-flow-node" />
            {rightConnectorTargets.map((endY, idx) => (
              <g key={`fan-ray-${idx}`}>
                <path
                  d={`M 9 60 C 48 60, 70 ${endY}, 111 ${endY}`}
                  className="s05-flow-dash"
                />
                <circle cx="112" cy={endY} r="2.8" className="s05-flow-node" />
              </g>
            ))}
          </svg>

          <div className="s05-blueprint-fan">
            {fanSlots.map((slot) => {
              const isFront = slot.index === safeVersions - 1;
              const bars = VARIANT_BAR_PRESETS[slot.index % VARIANT_BAR_PRESETS.length];
              const code = `0${slot.index + 1}`;
              return (
                <div
                  key={`variant-sheet-${code}`}
                  className="s05-blueprint-sheet s05-blueprint-variant"
                  data-front={isFront ? 'true' : 'false'}
                  style={{
                    '--fan-angle': `${slot.angle}deg`,
                    '--fan-x': `${slot.x}px`,
                    '--fan-y': `${slot.y}px`,
                    '--fan-z': slot.z,
                  }}
                >
                  <div className="s05-blueprint-head">
                    <span className="s05-blueprint-label">
                      {isFront ? `${safeVersions} MÃ ĐỀ` : 'BẢN SAO'}
                    </span>
                    <span className="s05-blueprint-code">{code}</span>
                  </div>
                  <div className="s05-blueprint-bars">
                    {bars.map((barWidth, barIdx) => (
                      <span
                        key={`var-${code}-b-${barIdx}`}
                        className="s05-blueprint-bar"
                        style={{ width: barWidth }}
                      />
                    ))}
                  </div>
                  <div className="s05-blueprint-foot">
                    <span className="s05-blueprint-glyph">Δ</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <svg
        className="s05-studio-floor-svg"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
      >
        <g className="s05-floor-rays">
          {PERSPECTIVE_RAYS.map((offsetX) => (
            <line
              key={`ray-${offsetX}`}
              x1="720"
              y1="0"
              x2={720 + offsetX}
              y2="420"
            />
          ))}
        </g>
        <g className="s05-floor-depths">
          {DEPTH_HORIZONTALS.map((y) => (
            <line key={`depth-${y}`} x1="0" y1={y} x2="1440" y2={y} />
          ))}
        </g>
        <g className="s05-floor-compass">
          <ellipse cx="720" cy="48" rx="340" ry="118" />
          <ellipse cx="720" cy="48" rx="540" ry="190" />
        </g>
      </svg>

      <div className="s05-studio-rulers">
        <div className="s05-ruler-rail s05-ruler-rail-left">
          {RULER_MARKS.map((mark) => (
            <span
              key={`l-${mark.id}`}
              className="s05-ruler-mark"
              data-major={mark.major ? 'true' : 'false'}
            />
          ))}
        </div>
        <div className="s05-ruler-rail s05-ruler-rail-right">
          {RULER_MARKS.map((mark) => (
            <span
              key={`r-${mark.id}`}
              className="s05-ruler-mark"
              data-major={mark.major ? 'true' : 'false'}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
