import { useEffect, useRef, useState } from 'react';
import { s05Assets } from './s05Assets.js';

export default function S05ArtworkLoop({ reduced = false, paused = false }) {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const still = reduced || paused || failed;
  useEffect(() => {
    if (still) return undefined;
    const video = videoRef.current;
    // StrictMode replays setup after cleanup on the same DOM node.
    if (!video.getAttribute('src')) video.setAttribute('src', s05Assets.video);
    let disposed = false;
    const resume = () => {
      if (disposed) return;
      if (document.hidden) video.pause?.();
      else Promise.resolve(video.play?.()).catch(() => { if (!disposed) setFailed(true); });
    };
    document.addEventListener('visibilitychange', resume);
    resume();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', resume);
      video.pause?.();
      video.removeAttribute('src');
      video.load?.();
    };
  }, [still]);
  return <div className="s05-artwork" aria-hidden="true" data-artwork-kind={still ? 'static-poster' : 'native-video-loop'}>
    {still ? !posterFailed && <img className="s05-media" src={s05Assets.still} alt="" draggable="false" onError={() => setPosterFailed(true)} />
      : <video ref={videoRef} className="s05-media" src={s05Assets.video} poster={s05Assets.start}
        width="1280" height="720" autoPlay muted loop playsInline preload="auto" onError={() => setFailed(true)} />}
  </div>;
}
