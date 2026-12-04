// Fallback for geometry without a registered clip: native shells rotate at the source cadence.
// It is a CSS approximation, not a claim of pixel-identical Flow motion.
export const ROTATION_KEYS=Object.freeze([
  {time:0,x:.60,paper:110,mirror:-100,opacity:0},
  {time:250,x:.32,paper:105,mirror:-90,opacity:.8},
  {time:500,x:.12,paper:95,mirror:-70,opacity:1},
  {time:1000,x:.04,paper:55,mirror:-35,opacity:1},
  {time:1500,x:.015,paper:25,mirror:-18,opacity:1},
  {time:2500,x:0,paper:10,mirror:-9,opacity:1},
  {time:3000,x:0,paper:8,mirror:-8,opacity:1},
]);
export function reviewRotationAt(time) {
  const end=ROTATION_KEYS.at(-1);if(time>=end.time)return {...end};
  const next=ROTATION_KEYS.findIndex(k=>k.time>time),b=ROTATION_KEYS[Math.max(1,next)],a=ROTATION_KEYS[Math.max(0,next-1)];
  const t=Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time)));
  return Object.fromEntries(['x','paper','mirror','opacity'].map(name=>[name,a[name]+(b[name]-a[name])*t]));
}
export function createReviewRotation({ root,viewportWidth,readStyle=globalThis.getComputedStyle }) {
  const poses=['paper','mirror'].map(side=>root.querySelector(`[data-review-pose="${side}"]`));
  if(poses.some(p=>!p))throw Error('missing-shell');
  const endpoints=poses.map(p=>readStyle(p).transform);
  let disposed=false;
  return { update(time){if(disposed)return;const p=reviewRotationAt(time);
    poses.forEach((pose,index)=>{
      const yaw=(index?p.mirror+8:p.paper-8),dx=p.x*viewportWidth*(index?1:-1);
      pose.style.transform=time>=3000?endpoints[index]:`translateX(${dx}px) rotateY(${yaw}deg) ${endpoints[index]==='none'?'':endpoints[index]}`;
      pose.style.opacity=String(p.opacity);
      if(!index)pose.style.setProperty('--review-back-opacity',String(Math.max(0,Math.min(1,(p.paper-85)/10))));
    });
  },dispose(){if(disposed)return;disposed=true;poses.forEach(p=>{for(const name of ['transform','opacity','--review-back-opacity'])p.style.removeProperty(name);});} };
}
