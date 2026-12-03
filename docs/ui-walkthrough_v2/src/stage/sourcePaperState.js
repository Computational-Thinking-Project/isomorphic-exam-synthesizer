export function shouldPlaySource({ screen, from, instant, libraryReady }) {
  return screen === 'S03' && from === 'S02' && !instant && libraryReady;
}

export function sourceCanvasVisible({ playing, screenKey, paintedKey, posterReady }) {
  return playing || !posterReady && paintedKey === screenKey;
}

export function sourcePaperPresentation({ screen, screenKey, enabled, requested, instant, playback }) {
  const visible = enabled && (screen === 'S02' || screen === 'S03');
  const play = visible && screen === 'S03' && requested && !instant;
  const phase = play ? playback.key === screenKey ? playback.phase : 'loading' : 'still';
  const done = phase === 'ended' || phase === 'fallback';
  return { visible, requested: play && !done, phase,
    start: screen === 'S02' || play && !done,
    playing: play && (phase === 'playing' || phase === 'paused'),
    wantsFrames: visible && !instant && (screen === 'S02' || play && !done) };
}
