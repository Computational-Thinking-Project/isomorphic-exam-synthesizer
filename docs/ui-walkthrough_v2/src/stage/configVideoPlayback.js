import { CONFIG_DURATION_MS, configFrameAt } from './configMotionLayout.js';

export function createConfigVideoPlayback({video,startedAt,draw,onState=()=>{},onFinish=()=>{},
  now=()=>performance.now(),document:doc=globalThis.document,
  requestFrame=callback=>requestAnimationFrame(callback),cancelFrame=id=>cancelAnimationFrame(id),
  setTimer=setTimeout,clearTimer=clearTimeout}={}) {
  let stopped=false,started=false,raf,timer,lastTime=-1,phase;
  const emit=value=>{if(value!==phase){phase=value;onState(value);}};
  const clear=()=>{if(raf!==undefined)cancelFrame(raf);if(timer!==undefined)clearTimer(timer);raf=timer=undefined;};
  const events=[['ended',()=>settle()],['error',()=>settle('fallback')]];
  const settle=(reason='ended')=>{
    if(stopped)return;stopped=true;clear();video.pause();
    doc?.removeEventListener('visibilitychange',visibility);
    for(const [name,callback] of events)video.removeEventListener(name,callback);
    try{onFinish();}catch{reason='fallback';}emit(reason);
  };
  const tick=()=>{
    raf=undefined;if(stopped)return;
    const elapsed=Math.max(0,now()-startedAt);
    if(elapsed>=CONFIG_DURATION_MS){settle();return;}
    if(doc?.hidden){video.pause();emit('paused');return;}
    if(video.readyState>=2&&(video.currentTime!==lastTime||elapsed<1250)){
      try{draw(video,configFrameAt(video.currentTime*1000),elapsed);lastTime=video.currentTime;emit('playing');}
      catch{settle('fallback');return;}
    }
    raf=requestFrame(tick);
  };
  const play=()=>{
    if(stopped)return;
    const elapsed=Math.max(0,now()-startedAt);
    if(elapsed>=CONFIG_DURATION_MS){settle();return;}
    try{video.currentTime=elapsed/1000;Promise.resolve(video.play()).catch(()=>{if(!stopped&&!doc?.hidden)settle('fallback');});}
    catch{settle('fallback');return;}
    if(raf!==undefined)cancelFrame(raf);raf=requestFrame(tick);
  };
  const visibility=()=>{if(stopped)return;if(doc?.hidden){if(raf!==undefined)cancelFrame(raf);raf=undefined;video.pause();emit('paused');}else play();};
  return {
    start(){if(started||stopped)return;started=true;
      for(const [name,callback] of events)video.addEventListener(name,callback);
      doc?.addEventListener('visibilitychange',visibility);
      timer=setTimer(()=>{if(!doc?.hidden)settle();},Math.max(0,startedAt+CONFIG_DURATION_MS-now()));
      if(!doc?.hidden)play();else emit('paused');},
    settle,
    dispose(){if(stopped)return;stopped=true;clear();video.pause();
      doc?.removeEventListener('visibilitychange',visibility);
      for(const [name,callback] of events)video.removeEventListener(name,callback);},
  };
}
