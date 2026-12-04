export const REVIEW_SCENE = Object.freeze({ duration:10000, handoff:5000, paperFade:360,
  sweepStart:7100, sweepEnd:8900, shellFade:80 });
const clamp = value => Math.max(0,Math.min(1,value));
export function reviewSceneProgress(time) {
  const paper=clamp((time-REVIEW_SCENE.handoff)/REVIEW_SCENE.paperFade);
  const mirror=clamp((time-REVIEW_SCENE.sweepStart)/(REVIEW_SCENE.sweepEnd-REVIEW_SCENE.sweepStart));
  return { paper,mirror,paperReadable:paper===1,mirrorReadable:mirror===1,
    handoff:time>=REVIEW_SCENE.handoff,complete:time>=REVIEW_SCENE.duration };
}

// One visible-time owner after video handoff, or for the entire DOM scene.
export function createReviewSceneClock({ from=0, document:doc=globalThis.document,
  now=()=>performance.now(),requestFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame,onTick,onEnd }) {
  let disposed=false,started=false,frame,last,time=from;
  const cancel=()=>{if(frame!==undefined)cancelFrame(frame);frame=undefined;};
  const tick=()=>{
    frame=undefined;if(disposed||doc.hidden)return;
    const current=now();time=Math.min(REVIEW_SCENE.duration,time+Math.max(0,current-last));last=current;
    onTick(time);if(disposed)return;
    if(time>=REVIEW_SCENE.duration){dispose();onEnd();}else frame=requestFrame(tick);
  };
  const visibility=()=>{cancel();if(!doc.hidden){last=now();frame=requestFrame(tick);}};
  const dispose=()=>{if(disposed)return;disposed=true;cancel();doc.removeEventListener('visibilitychange',visibility);};
  return {start(){if(started||disposed)return;started=true;last=now();doc.addEventListener('visibilitychange',visibility);
    onTick(time);if(!doc.hidden&&!disposed)frame=requestFrame(tick);},dispose};
}
