import { reviewSceneProgress, REVIEW_SCENE } from './reviewArrivalTimeline.js';

// Both the light band and reveal frontier use this single local-plane coordinate.
export function sweepPaint(progress,width,height) {
  const angle=Math.atan2(1/width,-1/height)*180/Math.PI;
  const p=Math.round((-.08+1.16*progress)*1000000)/10000;
  return { mask:progress>=1?'none':`linear-gradient(${angle}deg, #000 ${p-1}%, transparent ${p+1}%)`,
    light:`linear-gradient(${angle}deg, transparent ${p-4}%, rgba(255,255,255,.5) ${p}%, transparent ${p+4}%)` };
}
export function createReviewReveal(root) {
  const paper=[...root.querySelectorAll('[data-review-paper-content]')];
  const mirror=root.querySelector('[data-review-mirror-content]');
  const sweep=root.querySelector('[data-review-sweep]');
  const media=root.querySelector('[data-review-arrival-media]');
  if(!paper.length||!mirror||!sweep)throw Error('missing-reveal-target');
  let disposed=false;
  return {
    update(time){
      if(disposed)return;
      const p=reviewSceneProgress(time);
      paper.forEach(element=>{element.style.opacity=String(p.paper);});
      const paint=sweepPaint(p.mirror,mirror.offsetWidth||596,mirror.offsetHeight||534);
      mirror.style.opacity=time<REVIEW_SCENE.sweepStart?'0':'1';
      mirror.style.maskImage=paint.mask;mirror.style.webkitMaskImage=paint.mask;
      sweep.style.background=paint.light;sweep.style.opacity=p.mirror>0&&p.mirror<1?'1':'0';
      if(media)media.style.opacity=String(1-Math.max(0,Math.min(1,(time-REVIEW_SCENE.handoff)/REVIEW_SCENE.shellFade)));
      root.dataset.reviewSceneTime=String(Math.round(time));
      return p;
    },
    dispose(){if(disposed)return;disposed=true;
      paper.forEach(element=>element.style.removeProperty('opacity'));
      for(const property of ['opacity','mask-image','-webkit-mask-image'])mirror.style.removeProperty(property);
      sweep.style.removeProperty('background');sweep.style.removeProperty('opacity');media?.style.removeProperty('opacity');
    },
  };
}
