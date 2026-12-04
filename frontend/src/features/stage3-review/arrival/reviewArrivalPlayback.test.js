import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewArrivalPlayback } from './reviewArrivalPlayback.js';
function harness({ frames=false }={}) {
  let now=0,id=0,frame;
  const jobs=new Map(),doc=new EventTarget(),video=new EventTarget(),outcomes=[];
  doc.hidden=false;
  Object.assign(video,{currentTime:0,readyState:2,plays:0,pause(){},play(){this.plays++;return Promise.resolve();}});
  if(frames){video.requestVideoFrameCallback=fn=>{frame=fn;return 1;};video.cancelVideoFrameCallback=()=>{frame=null;};}
  const player=createReviewArrivalPlayback({video,document:doc,now:()=>now,
    requestFrame:fn=>{jobs.set(++id,fn);return id;},cancelFrame:key=>jobs.delete(key),
    onEnd:()=>outcomes.push('ended'),onFallback:reason=>outcomes.push(reason)});
  return {video,doc,player,jobs,outcomes,frame(time){video.currentTime=time;frame(0,{mediaTime:time});},
    step(ms,time=video.currentTime){now+=ms;video.currentTime=time;const callbacks=[...jobs.values()];jobs.clear();callbacks.forEach(fn=>fn());},
    hidden(value){doc.hidden=value;doc.dispatchEvent(new Event('visibilitychange'));}};
}
test('hidden video pauses without seeking, endpoint requires media end and cleanup rejects stale events', () => {
  const h=harness({frames:true}); h.player.start(); h.step(300,.3);
  h.hidden(true);h.step(60000);assert.equal(h.jobs.size,0);
  h.hidden(false);assert.equal(h.video.currentTime,.3);
  h.frame(119/24);assert.deepEqual(h.outcomes,[]);
  h.video.dispatchEvent(new Event('ended'));assert.deepEqual(h.outcomes,['ended']);
  h.video.dispatchEvent(new Event('error'));assert.equal(h.jobs.size,0);
});
test('cold media, stalled decode and play rejection recover exactly once', async () => {
  const cold=harness();cold.video.readyState=1;cold.player.start();assert.deepEqual(cold.outcomes,['media-not-ready']);
  const stall=harness();stall.player.start();stall.step(750);assert.deepEqual(stall.outcomes,['media-stalled']);
  const rejected=harness();rejected.video.play=()=>Promise.reject(Error('blocked'));rejected.player.start();
  await Promise.resolve();assert.deepEqual(rejected.outcomes,['play-rejected']);rejected.player.dispose();
});
