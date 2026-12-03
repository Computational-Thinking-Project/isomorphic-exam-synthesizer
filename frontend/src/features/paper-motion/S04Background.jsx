import { configFallbackIncoming, configFallbackRoller } from './configPaperAssets.js';

export default function S04Background() {
  return (
    <div className="s04-background" aria-hidden="true">
      <div className="s04-scene">
        <div className="s04-ambient s04-ambient-linen" />
        <div className="s04-ambient s04-ambient-parchment" />
        <div className="s04-ambient s04-ambient-kraft" />
        <div className="s04-ambient s04-ambient-amber" />
        <div className="s04-contour s04-contour-left" />
        <div className="s04-contour s04-contour-right" />
        <img
          src={configFallbackIncoming}
          alt=""
          draggable="false"
          decoding="async"
          className="s04-incoming-paper"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
        <img
          src={configFallbackRoller}
          alt=""
          draggable="false"
          decoding="async"
          className="s04-roller-paper"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      </div>
    </div>
  );
}
