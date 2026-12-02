export function shouldPlaySource({ mode, from, instant, libraryReady }) {
  return mode === 'source' && from === 'library' && !instant && libraryReady;
}

export function sourceCanvasVisible({ playing, transitionKey, paintedKey, posterReady }) {
  return playing || (!posterReady && paintedKey === transitionKey);
}

export function sourcePaperPresentation({ requested, transitionKey, playback }) {
  const play = Boolean(requested && transitionKey);
  const phase = play
    ? playback.key === transitionKey
      ? playback.phase
      : 'loading'
    : 'still';
  const done = phase === 'ended' || phase === 'fallback';
  return {
    requested: play && !done,
    phase,
    start: play && !done,
    playing: play && (phase === 'playing' || phase === 'paused'),
    complete: !play || done,
  };
}
